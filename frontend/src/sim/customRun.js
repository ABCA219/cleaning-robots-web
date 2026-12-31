import { seededRandom } from "./localSimulation.js";

export const ACTIONS = ["North", "South", "East", "West", "Clean", "Charge", "Stay"];
const directions = [[-1, 0], [1, 0], [0, 1], [0, -1]];
const energy = { 7: 1, 14: 0.25, 20: 0.1225, 25: 0.0784, 40: 0.03, 50: 0.02 };

export function createCustomRun(config) {
  const { grid_size: [rows, cols], dock, obstacles, capacity, max_steps, seed } = config;
  const dynamic = config.scenario === "dynamic";
  const blocked = new Set(obstacles.map((cell) => cell.join()));
  const cells = [];
  const random = seededRandom(seed);
  const actionRandom = seededRandom(seed ^ 0x9e3779b9);
  const fixedDirt = new Map(config.initial_dirt_levels?.map(([r, c, level]) => [`${r},${c}`, level]));
  const grid = Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => {
    const cell = [row + 1, col + 1];
    if (blocked.has(cell.join()) || cell.join() === dock.join()) return 0;
    cells.push(cell);
    if (config.initial_dirt_levels) return fixedDirt.get(cell.join()) ?? 0;
    let draw = random();
    for (let level = 0; level < 3; level++) {
      draw -= config.initial_dirt_probs[level];
      if (draw < 0) return level;
    }
    return 3;
  }));
  const base = (rows === cols && energy[rows]) || Math.round(45.25 / cells.length * 1e8) / 1e8;
  const divisor = dynamic ? 1.116 : 1;
  const moveEnergy = Math.round(base / divisor * 1e8) / 1e8;
  const cleanEnergy = Math.round(2 * base / divisor * 1e8) / 1e8;
  const stayEnergy = Math.round(0.1 * base / divisor * 1e8) / 1e8;
  const initialBattery = config.initial_battery ?? random() * capacity;
  const relocationCost = config.relocation_cost ?? (dynamic ? 1000 : 300);
  const initial = {
    grid, robot_pos: dock, dock, obstacles, battery: initialBattery, battery_capacity: capacity,
    step_count: 0, episode_return: 0, reward: 0, action: null, depletions: 0, truncated: false,
    render: { max_steps, dynamic_dirt: config.dirt_event_probability > 0 },
  };
  let state = initial;

  // Export the actual map, since Python and the browser use different random generators.
  const gymConfig = {
    scenario: config.scenario, grid_size: [rows, cols], docks: [dock], obstacles, capacity, max_steps,
    charge_gain: config.charge_gain, movement_success_probability: config.movement_success_probability,
    dirt_event_probability: config.dirt_event_probability, remaining_exponent: config.remaining_exponent,
    relocation_cost: relocationCost, initial_battery: initialBattery,
    initial_dirt_levels: cells.map(([r, c]) => [r, c, grid[r - 1][c - 1]]),
  };

  return {
    config, gymConfig,
    get state() { return state; },
    randomAction() { return Math.floor(actionRandom() * ACTIONS.length); },
    step(action) {
      if (state.truncated) return state;
      if (!Number.isInteger(action) || !ACTIONS[action]) throw new Error("Unknown action.");
      const previous = state.robot_pos;
      let position = previous;
      let battery = state.battery;
      let reward = 0;
      let collision = null;
      const nextGrid = state.grid.map((row) => [...row]);
      const atDock = previous.join() === dock.join();
      const factor = dynamic ? (1 + 0.25 * (1 - battery / capacity)) * (0.95 + 0.1 * random()) : 1;
      if (action < 4) {
        const [dr, dc] = directions[action];
        const target = [previous[0] + dr, previous[1] + dc];
        if (nextGrid[target[0] - 1]?.[target[1] - 1] === undefined || blocked.has(target.join())) {
          collision = target;
        } else if (random() < config.movement_success_probability) position = target;
        battery -= moveEnergy * factor;
        reward -= 0.005;
      } else if (action === 4) {
        const [r, c] = previous;
        const removed = Math.min(1, nextGrid[r - 1][c - 1]);
        nextGrid[r - 1][c - 1] -= removed;
        battery -= cleanEnergy * factor;
        reward += removed ? 5 * removed - 0.1 : -2.1;
      } else if (action === 5) {
        reward -= 0.05;
        if (!atDock) reward -= 5;
        else if (battery >= capacity) reward -= 2;
        else {
          const taper = dynamic ? Math.max(0, (battery / capacity - 0.8) / 0.2) : 0;
          battery = Math.min(capacity, battery + config.charge_gain * (1 - 0.7 * taper));
        }
      } else battery -= stayEnergy * factor;

      const depleted = action !== 5 && battery <= 0;
      const boom = depleted ? position : null;
      if (depleted) {
        position = dock;
        battery = Math.min(5, capacity);
        reward -= relocationCost;
      }
      let total = 0;
      for (const [r, c] of cells) {
        const level = nextGrid[r - 1][c - 1];
        if (config.dirt_event_probability && random() < config.dirt_event_probability) {
          const weight = level === 0 ? 1 : level < 1.2 ? 0.6 : level < 2.4 ? 0.3 : 0;
          nextGrid[r - 1][c - 1] = Math.min(3, level + random() * weight);
        }
        total += nextGrid[r - 1][c - 1];
      }
      reward -= 20 * (total / (3 * cells.length)) ** config.remaining_exponent;
      const step = state.step_count + 1;
      state = {
        ...state, grid: nextGrid, robot_pos: position, battery, reward, action, step_count: step,
        episode_return: state.episode_return + reward, depletions: state.depletions + Number(depleted),
        truncated: step >= max_steps,
        render: { ...state.render, previous_robot_pos: previous, manual_reset: depleted,
          boom_pos: boom, move_case: collision ? "bump" : "none", collision_pos: collision },
      };
      return state;
    },
  };
}
