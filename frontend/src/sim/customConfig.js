import { parse } from "yaml";
import { createSimulation, validateLayout } from "./localSimulation.js";

export const SAMPLE_CONFIG = `# Coordinates are [row, column], starting at 1.
grid_size: [7, 7]
docks: [[1, 1]]
obstacles: [[2, 4], [3, 6], [4, 2], [5, 5], [6, 3]]
seed: 2026
max_steps: 500
capacity: 100
charge_gain: 5
movement_success_probability: 0.8
# Probabilities for clean and dirt levels 1, 2, 3
initial_dirt_probs: [0.45, 0.25, 0.20, 0.10]
# Chance per cell per step to increase dirt by one level
dirt_event_probability: 0.004
`;

const defaults = parse(SAMPLE_CONFIG);

export function customSimulation(source) {
  if (source.length > 100000) throw new Error("YAML must be at most 100,000 characters.");
  const input = parse(source, { schema: "core", maxAliasCount: 0 });
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Enter a YAML mapping.");
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(defaults, key)) throw new Error(`Unsupported setting: ${key}`);
  }
  const config = { ...defaults, ...input };
  const size = Number.isInteger(config.grid_size) ? [config.grid_size, config.grid_size] : config.grid_size;
  if (!Array.isArray(size) || size.length !== 2) throw new Error("grid_size needs a number or [rows, columns].");
  if (!Array.isArray(config.docks) || config.docks.length !== 1) throw new Error("docks must contain one [row, column] pair.");
  const [rows, cols] = size;
  const [dock] = config.docks;
  const obstacles = Object.hasOwn(input, "obstacles") ? input.obstacles : [];
  if (typeof obstacles !== "number") validateLayout(rows, cols, dock, obstacles);
  const probs = config.initial_dirt_probs;
  if (!Array.isArray(probs) || probs.length !== 4) throw new Error("initial_dirt_probs needs four probabilities.");
  const rate = config.dirt_event_probability;
  return createSimulation({
    grid_rows: rows,
    grid_cols: cols,
    dock_position: dock,
    obstacle: typeof obstacles === "number" ? { mode: "random", count: obstacles } : { mode: "fixed", positions: obstacles },
    max_steps: config.max_steps,
    battery_capacity: config.capacity,
    charge_amount: config.charge_gain,
    p_move: config.movement_success_probability,
    initial_dirt_probs: { q0: probs[0], q1: probs[1], q2: probs[2], q3: probs[3] },
    dirt_dynamics: { rho0: rate, rho1: rate, rho2: rate, rho3: 0 },
  }, config.seed);
}
