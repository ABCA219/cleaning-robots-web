import { LOCAL_OFFSETS } from "./gymRenderer.js";

export const BUILT_INS = ["PPO", "TRPO", "A2C", "DQN"];
const loaders = import.meta.glob("./customPolicies/*.json", { import: "default" });

export function validateModel(model) {
  if (model?.format !== "cleaning-robots-v0-tanh" || ![...BUILT_INS, "SAC"].includes(model.algorithm)
      || !Array.isArray(model.grid_size) || model.grid_size.length !== 2
      || !model.grid_size.every((n) => Number.isInteger(n) && n >= 2 && n <= 50)
      || !Number.isFinite(model.capacity) || model.capacity <= 0
      || !Array.isArray(model.layers) || model.layers.length !== 3) {
    throw new Error("Expected a compatible best_model.json from train_policy.py.");
  }
  const valid = (array, size) => Array.isArray(array) && array.length === size
    && array.every((value) => Number.isFinite(value) && Math.abs(value) < 1e6);
  for (const [index, layer] of model.layers.entries()) {
    const input = index === 0 ? 14 : 128;
    const output = index === 2 ? 7 : 128;
    if (!valid(layer?.bias, output) || !Array.isArray(layer.weight) || layer.weight.length !== output
        || !layer.weight.every((row) => valid(row, input))) throw new Error("Invalid model weights or layer dimensions.");
  }
  return model;
}

export async function loadBuiltIn(name) {
  const load = loaders[`./customPolicies/${name.toLowerCase()}.json`];
  return validateModel(await load());
}

export function compatible(model, config) {
  return model.grid_size.join() === config.grid_size.join() && model.capacity === config.capacity;
}

export function observation(state) {
  const { grid, robot_pos: [row, col], dock, obstacles, battery, battery_capacity } = state;
  const rows = grid.length;
  const cols = grid[0].length;
  const blocked = new Set(obstacles.map((cell) => cell.join()));
  const local = LOCAL_OFFSETS.map(([dr, dc]) => {
    const r = row + dr;
    const c = col + dc;
    const level = grid[r - 1]?.[c - 1];
    if (level === undefined || blocked.has(`${r},${c}`)) return -1;
    if (r === dock[0] && c === dock[1]) return -0.6;
    return 2 * (2 + level) / 5 - 1;
  });
  const steps = Math.min(3, Math.max(rows, cols) - 1);
  const offset = (delta, span) => Math.sign(delta) * Math.ceil(steps * Math.abs(delta) / span) / steps;
  return [2 * (row - 1) / (rows - 1) - 1, 2 * (col - 1) / (cols - 1) - 1, 2 * battery / battery_capacity - 1,
    ...local, offset(dock[1] - col, cols - 1), offset(row - dock[0], rows - 1)].map(Math.fround);
}

export function predict(model, state) {
  let values = observation(state);
  for (const [index, { weight, bias }] of model.layers.entries()) {
    values = weight.map((row, i) => {
      const sum = row.reduce((total, value, j) => total + value * values[j], bias[i]);
      return Math.fround(index === 2 ? sum : Math.tanh(sum));
    });
  }
  return values.indexOf(Math.max(...values));
}
