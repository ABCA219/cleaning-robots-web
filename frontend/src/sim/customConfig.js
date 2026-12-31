import { parse } from "yaml";
import { randomLayout, seededRandom, validateLayout } from "./localSimulation.js";
import { createCustomRun } from "./customRun.js";

export const SAMPLE_CONFIG = `# Coordinates are [row, column], starting at 1.
scenario: dynamic
grid_size: [7, 7]
docks: [[1, 1]]
obstacles: [[2, 4], [3, 6], [4, 2], [5, 5], [6, 3]]
max_steps: 500
capacity: 100
charge_gain: 5
movement_success_probability: 0.8
# Probabilities for clean and dirt levels 1, 2, 3
initial_dirt_probs: [0.45, 0.25, 0.20, 0.10]
# Chance per cleanable cell per step. Set to 0 for no new dirt.
dirt_event_probability: 0.004
`;

export const STATIC_CONFIG = SAMPLE_CONFIG.replace("scenario: dynamic", "scenario: static")
  .replace("movement_success_probability: 0.8", "movement_success_probability: 1")
  .replace("dirt_event_probability: 0.004", "dirt_event_probability: 0")
  .replace(/# Probabilities.*\ninitial_dirt_probs:.*\n/, `# Fixed training map. Unlisted cells start clean.
initial_dirt_levels:
  - [1, 3, 1]
  - [1, 4, 1]
  - [1, 7, 2]
  - [2, 1, 3]
  - [2, 3, 1]
  - [2, 6, 3]
  - [2, 7, 3]
  - [3, 1, 1]
  - [3, 2, 2]
  - [3, 3, 1]
  - [3, 4, 2]
  - [4, 4, 1]
  - [4, 6, 1]
  - [5, 4, 1]
  - [6, 2, 2]
  - [6, 4, 2]
  - [6, 5, 1]
  - [6, 7, 3]
  - [7, 1, 1]
  - [7, 3, 3]
  - [7, 5, 1]
`)
  .concat("initial_battery: 100\nrelocation_cost: 60\nremaining_exponent: 1\n");

const defaults = { ...parse(SAMPLE_CONFIG), seed: 2026, initial_battery: undefined,
  relocation_cost: undefined, remaining_exponent: 0.5, obstacle_placement: "uniform", initial_dirt_levels: undefined };

export function customSimulation(source) {
  if (source.length > 100000) throw new Error("YAML must be at most 100,000 characters.");
  const input = parse(source, { schema: "core", maxAliasCount: 0 });
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Enter a YAML mapping.");
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(defaults, key)) throw new Error(`Unsupported setting: ${key}`);
  }
  const config = { ...defaults, ...input };
  if (!["static", "dynamic"].includes(config.scenario)) throw new Error("scenario must be static or dynamic.");
  const isStatic = config.scenario === "static";
  if (!Object.hasOwn(input, "movement_success_probability")) config.movement_success_probability = isStatic ? 1 : 0.8;
  if (!Object.hasOwn(input, "dirt_event_probability")) config.dirt_event_probability = isStatic ? 0 : 0.004;
  if (config.obstacle_placement !== "uniform") throw new Error("Use obstacle_placement: uniform.");
  if (!Number.isInteger(config.seed) || config.seed < 0 || config.seed > 4294967295) throw new Error("Invalid reset seed.");
  const size = Number.isInteger(config.grid_size) ? [config.grid_size, config.grid_size] : config.grid_size;
  if (!Array.isArray(size) || size.length !== 2) throw new Error("grid_size needs a number or [rows, columns].");
  if (!Array.isArray(config.docks) || config.docks.length !== 1) throw new Error("docks must contain one [row, column] pair.");
  const [rows, cols] = size;
  const [dock] = config.docks;
  let obstacles = Object.hasOwn(input, "obstacles") ? input.obstacles : [];
  if (typeof obstacles === "number") {
    validateLayout(rows, cols, dock, []);
    obstacles = randomLayout(rows, cols, dock, obstacles, seededRandom(config.seed));
  }
  validateLayout(rows, cols, dock, obstacles);
  if (obstacles.length >= rows * cols - 1) throw new Error("Leave at least one cell to clean.");
  if (config.initial_dirt_levels !== undefined) {
    if (Object.hasOwn(input, "initial_dirt_probs") || typeof input.obstacles === "number") {
      throw new Error("Fixed dirt requires a fixed layout and replaces initial_dirt_probs.");
    }
    const levels = config.initial_dirt_levels;
    if (!Array.isArray(levels)) throw new Error("Use [row, column, level] entries for initial_dirt_levels.");
    const occupied = new Set([dock, ...obstacles].map((cell) => cell.join()));
    for (const entry of levels) {
      if (!Array.isArray(entry) || entry.length !== 3) throw new Error("Expected [row, column, level].");
      const [row, col, level] = entry;
      if (!Number.isInteger(row) || !Number.isInteger(col) || row < 1 || col < 1 || row > rows || col > cols
          || !Number.isFinite(level) || level < 0 || level > 3 || occupied.has(`${row},${col}`)) {
        throw new Error("Dirt levels must be 0–3 on unique, cleanable cells.");
      }
      occupied.add(`${row},${col}`);
    }
  }
  const probs = config.initial_dirt_probs;
  if (!Array.isArray(probs) || probs.length !== 4) throw new Error("initial_dirt_probs needs four probabilities.");
  const probability = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
  if (!probs.every(probability) || Math.abs(probs.reduce((a, b) => a + b, 0) - 1) > 1e-8) {
    throw new Error("initial_dirt_probs must sum to 1.");
  }
  if (!probability(config.dirt_event_probability) || !probability(config.movement_success_probability)) {
    throw new Error("Movement and dirt probabilities must be between 0 and 1.");
  }
  if (!Number.isInteger(config.max_steps) || config.max_steps < 1 || config.max_steps > 1000000) {
    throw new Error("max_steps must be an integer from 1 to 1,000,000.");
  }
  for (const key of ["capacity", "charge_gain", "remaining_exponent"]) {
    if (!Number.isFinite(config[key]) || config[key] <= 0 || config[key] > 100000) throw new Error(`Invalid ${key}.`);
  }
  if (config.initial_battery !== undefined && (!Number.isFinite(config.initial_battery) ||
      config.initial_battery < 0 || config.initial_battery > config.capacity)) {
    throw new Error("initial_battery must be between 0 and capacity.");
  }
  if (config.relocation_cost !== undefined && (!Number.isFinite(config.relocation_cost) || config.relocation_cost < 0)) {
    throw new Error("relocation_cost must be nonnegative.");
  }
  return createCustomRun({ ...config, grid_size: size, obstacles, dock });
}
