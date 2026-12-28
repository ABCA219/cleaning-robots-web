// Recorded episodes: a replay file holds the initial dirt and, per run, the robot path and every dirt change.
const KEY_EVERY = 500;

function gridCell(index, columns) {
  return [Math.floor(index / columns) + 1, (index % columns) + 1];
}

export function buildReplay(data, run) {
  const dirt = Uint8Array.from(data.dirt);
  const keys = [dirt.slice()];
  const offsets = [0];
  let i = 0;
  for (let step = 1; step <= data.steps; step++) {
    for (; i < run.changes.length && run.changes[i] === step; i += 3) dirt[run.changes[i + 1]] = run.changes[i + 2];
    if (step % KEY_EVERY === 0) {
      keys.push(dirt.slice());
      offsets.push(i);
    }
  }
  return { data, run, keys, offsets };
}

export function frameAt({ data, run, keys, offsets }, step) {
  const n = Math.max(0, Math.min(data.steps, Math.round(step)));
  const key = Math.floor(n / KEY_EVERY);
  const dirt = keys[key].slice();
  for (let i = offsets[key]; i < run.changes.length && run.changes[i] <= n; i += 3) dirt[run.changes[i + 1]] = run.changes[i + 2];
  let total = 0;
  let dirtyCells = 0;
  for (const value of dirt) {
    total += value;
    if (value > 0) dirtyCells++;
  }
  let depletions = 0;
  for (const at of run.depletions) if (at <= n) depletions++;
  return {
    step: n,
    dirt,
    position: run.pos[n],
    battery: run.battery[n],
    episodeReturn: run.returns[n],
    depletions,
    totalDirt: total / data.scale,
    dirtyCells,
    // Share of the largest dirt the grid can hold (level 3 on every cleanable cell), as in the paper figures.
    dirtPct: (100 * total) / (data.scale * 3 * data.cleanable),
  };
}

// Recorded action order: N, S, E, W, Clean, Charge, Stay.
const ACTION_LABELS = ["North", "South", "East", "West", "Clean", "Charge", "Stay"];

/** Steps the trace reaches back: about 3 s of playback, from 8 steps up to three grid widths. */
export function trailSteps(grid, rate) {
  return Math.min(3 * grid, Math.max(8, 3 * rate));
}

/** The moves of the last `length` steps, oldest first, as [from, to] cells. */
export function trailAt({ data, run }, step, length) {
  const cell = (index) => gridCell(index, data.cols);
  const moves = [];
  for (let n = Math.max(1, step - length + 1); n <= step; n++) {
    // No line for a stay, nor for being carried to the dock on an empty battery.
    if (run.pos[n] !== run.pos[n - 1] && !run.depletions.includes(n)) moves.push([cell(run.pos[n - 1]), cell(run.pos[n])]);
  }
  return moves;
}

/** Adapt a recorded frame to the board renderer's state. */
export function boardState(replay, step) {
  const { data, run } = replay;
  const frame = frameAt(replay, step);
  const n = frame.step;
  const cell = (index) => gridCell(index, data.cols);
  const position = cell(frame.position);
  const previous = n ? cell(run.pos[n - 1]) : null;
  // A relocation to the dock after an empty battery is a jump, not a move.
  const depletedNow = run.depletions.includes(n);
  const moved = previous && !depletedNow
    && Math.abs(previous[0] - position[0]) + Math.abs(previous[1] - position[1]) === 1;
  return {
    grid: Array.from({ length: data.rows }, (_, row) => Array.from(frame.dirt.subarray(row * data.cols, (row + 1) * data.cols), (value) => value / data.scale)),
    robot_pos: position,
    dock: cell(data.dock),
    obstacles: data.obstacles.map(cell),
    battery: frame.battery,
    battery_capacity: data.capacity,
    step_count: n,
    action_label: n ? ACTION_LABELS[Number(run.actions[n - 1])] : "Reset",
    reward: n ? run.returns[n] - run.returns[n - 1] : 0,
    episode_return: frame.episodeReturn,
    depletions: frame.depletions,
    depleted_now: depletedNow,
    total_dirt: frame.totalDirt,
    dirty_cells: frame.dirtyCells,
    dirt_pct: frame.dirtPct,
    render: { previous_robot_pos: moved ? previous : null, max_steps: data.steps, dynamic_dirt: true },
  };
}
