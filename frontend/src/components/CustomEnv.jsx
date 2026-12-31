import React, { useEffect, useState } from "react";
import { customSimulation, SAMPLE_CONFIG, STATIC_CONFIG } from "../sim/customConfig.js";
import { ACTIONS } from "../sim/customRun.js";
import { BUILT_INS, compatible, loadBuiltIn, predict, validateModel } from "../sim/customPolicy.js";
import { stringify } from "yaml";
import { boardSize } from "../sim/gymRenderer.js";
import SimBoard, { BoardLegend } from "./SimBoard.jsx";
import { StatusCards } from "./RunPanel.jsx";

export default function CustomEnv({ source, setSource, applied, setApplied }) {
  const [simulation, setSimulation] = useState(() => customSimulation(applied));
  const [state, setState] = useState(simulation.state);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [action, setAction] = useState(2);
  const [controller, setController] = useState("Manual");
  const [model, setModel] = useState(null);
  const [imported, setImported] = useState(null);
  const [loading, setLoading] = useState(false);
  const [modelError, setModelError] = useState("");
  const builtInReady = simulation.config.grid_size.join() === "7,7" && simulation.config.capacity === 100;
  const manual = controller === "Manual";
  const finished = state.truncated;
  const { width, height } = boardSize(state);
  const dirty = source !== applied;

  useEffect(() => {
    if (!playing || finished) return;
    const timer = setInterval(() => {
      const next = simulation.step(model ? predict(model, simulation.state) : simulation.randomAction());
      setState(next);
      if (next.truncated) setPlaying(false);
    }, 250);
    return () => clearInterval(timer);
  }, [playing, simulation, finished, model]);

  function edit(value) {
    setPlaying(false);
    setSource(value);
    setError("");
  }

  function apply(yaml) {
    setPlaying(false);
    try {
      const next = customSimulation(yaml);
      if (model && !compatible(model, next.config)) {
        setModel(null);
        setController("Manual");
      }
      setSimulation(next);
      setState(next.state);
      setApplied(yaml);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    setPlaying(false);
    try {
      if (file.size > 100000) throw new Error("Choose a YAML file up to 100 KB.");
      edit(await file.text());
    } catch (err) {
      setError(err.message);
    }
  }

  async function chooseController(name, file) {
    setPlaying(false);
    setLoading(true);
    setModelError("");
    try {
      let next = null;
      if (file) {
        if (file.size > 2000000) throw new Error("Choose a model JSON up to 2 MB.");
        next = validateModel(JSON.parse(await file.text()));
      } else if (name === "Imported") next = imported;
      else if (BUILT_INS.includes(name)) next = await loadBuiltIn(name);
      if (next && !compatible(next, simulation.config)) {
        throw new Error(`This model requires a ${next.grid_size.join(" × ")} grid and capacity ${next.capacity}.`);
      }
      if (file) setImported(next);
      setModel(next);
      setController(name);
      apply(applied);
    } catch (err) {
      setModelError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function download(content, filename) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type: "application/yaml" }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const total = state.grid.flat().reduce((sum, value) => sum + value, 0);
  const cards = [
    ["Step", `${state.step_count}/${simulation.config.max_steps}`, ""],
    ["Battery", `${state.battery.toFixed(1)}/${state.battery_capacity}`, state.battery <= state.battery_capacity / 4 ? "red" : "green"],
    ["Last Action", ACTIONS[state.action] ?? "Ready", "blue"],
    ["Position (row, col)", state.robot_pos.join(", "), ""],
    ["Dirty cells", state.grid.flat().filter((value) => value > 0).length, "orange"],
    ["Dirt left", `${(100 * total / (3 * simulation.gymConfig.initial_dirt_levels.length)).toFixed(1)}%`, "orange"],
    ["Battery ran out", `${state.depletions}×`, state.depletions ? "red" : "green"],
    ["Episode Return", state.episode_return.toFixed(1), "blue"],
  ];
  return <section className="custom-env" aria-label="Custom environment">
    <div className="custom-editor">
      <h1>Custom Env</h1>
      <p>Edit the YAML and select Apply &amp; reset. Choose a controller, then Step or Play. Switching controllers restarts the same map and battery.</p>
      <label htmlFor="env-yaml">environment.yaml</label>
      <textarea id="env-yaml" spellCheck={false} value={source} onChange={(event) => edit(event.target.value)} />
      <div className="toolbar-row">
        <button className="primary" disabled={loading} onClick={() => apply(source)}>Apply &amp; reset</button>
        <label className="yaml-import">Open YAML<input type="file" accept=".yaml,.yml" onChange={loadFile} /></label>
        <button onClick={() => download(source, "environment.yaml")}>Save YAML</button>
        <button onClick={() => edit(SAMPLE_CONFIG)}>Dynamic example</button>
        <button onClick={() => edit(STATIC_CONFIG)}>Static example</button>
      </div>
      {error ? <p role="alert" className="viewer-error">{error}</p> :
        <p role="status">{dirty ? "Pending edits. Apply to update the grid." : "Configuration applied."}</p>}
      <details className="custom-guide">
        <summary>What can I change?</summary>
        <p>Use one dock and a connected grid of 2–50 cells per side. Coordinates start at [1, 1]. Set obstacles to a list of cells or a count such as 5. The robot starts at the dock.</p>
        <p>Try changing one variable at a time. Set dirt_event_probability to 0 for no new dirt, or 0.01 for a 1% chance per cleanable cell per step. The four initial_dirt_probs must sum to 1. For a fixed map, replace them with initial_dirt_levels entries [row, column, level]. Movement success ranges from 0 to 1.</p>
        <p>Static uses fixed energy costs. Dynamic adds consumption noise and slows charging near full capacity. Explicit probabilities override scenario defaults. Set initial_battery between 0 and capacity, or leave it out for a random start.</p>
        <p>Compare controllers on the same map. Track Dirt left (percentage of maximum dirt), battery failures and total return at the same step. Repeat on other layouts before judging performance.</p>
      </details>
      <details className="custom-guide">
        <summary>Train in Gym &amp; import your best model</summary>
        <ol>
          <li>Apply your YAML. Download the exact starting map and battery for Gym, plus the Python script. Keep both files in the root of your <a href="https://github.com/ABCA219/cleaning-robots-gym">Cleaning Robots Gym</a> checkout.</li>
          <li>With Python 3.10+ in a virtual environment, run these commands from that folder.</li>
          <li>Import best_model.json with Open model. The browser checks grid size, capacity and layer dimensions. Model files stay on your device.</li>
        </ol>
        <div className="toolbar-row">
          <button disabled={dirty} onClick={() => download(stringify(simulation.gymConfig), "gym.yaml")}>Download Gym YAML</button>
          <a href={`${import.meta.env.BASE_URL}train_policy.py`} download>Download train_policy.py</a>
        </div>
        <pre>python -m pip install ".[research]"{"\n"}python train_policy.py gym.yaml --algo PPO --steps 100000</pre>
        <p>Try PPO, TRPO, A2C or DQN. The script keeps the checkpoint with the highest mean return across five evaluation episodes on this map. This is a starter run. Test on separate maps before drawing conclusions.</p>
        <p>Already trained? Use the original training config and a compatible 14 → 128 → 128 → 7 Tanh policy with the Gym action order. For the project's discrete SAC, use --algo SAC and its .pt actor checkpoint.</p>
        <pre>python train_policy.py gym.yaml --algo PPO --checkpoint best_model.zip</pre>
        <p>For the desktop viewer, use your trusted PPO checkpoint directly.</p>
        <pre>cleaning-robots-viewer --config gym.yaml --algorithm ppo --model checkpoints/PPO/best_model.zip</pre>
      </details>
    </div>
    <div className="custom-preview">
      <h2>{state.grid.length} × {state.grid[0].length} · {simulation.config.scenario === "static" ? "Static" : "Dynamic"}</h2>
      <div className="toolbar-row">
        <label className="inline-label">Controller
          <select aria-label="Controller" value={controller} disabled={loading} onChange={(event) => chooseController(event.target.value)}>
            <option>Manual</option><option>Random</option>
            {BUILT_INS.map((name) => <option key={name} disabled={!builtInReady}>{name}</option>)}
            {imported && <option value="Imported" disabled={!compatible(imported, simulation.config)}>{imported.algorithm} · Imported</option>}
          </select>
        </label>
        <label className="yaml-import">Open model<input type="file" accept=".json" disabled={loading} onChange={(event) => {
          const file = event.target.files[0];
          event.target.value = "";
          if (file) chooseController("Imported", file);
        }} /></label>
      </div>
      <p className="settings-hint">PPO, TRPO, A2C and DQN were trained on a static 7×7 grid with capacity 100. Start with Static example, then vary obstacles, dirt or movement. Performance on new maps is uncertain. Other sizes and capacities require a matching model. For SAC, import a discrete SAC model.</p>
      {!builtInReady && <p role="status">Built-in models are disabled for this grid or capacity. Choose Manual, Random or import a matching model.</p>}
      {modelError && <p role="alert" className="viewer-error">{modelError}</p>}
      <div className="toolbar-row">
        {manual && <select aria-label="Manual action" value={action} onChange={(event) => setAction(Number(event.target.value))}>
          {Object.entries(ACTIONS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>}
        <button disabled={loading || playing || finished} onClick={() => setState(simulation.step(manual ? action : model ? predict(model, state) : simulation.randomAction()))}>Step</button>
        {!manual && <button disabled={loading || finished} onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>}
        <button disabled={loading} onClick={() => apply(applied)}>Reset</button>
        {model && <span className="settings-hint">Greedy actions</span>}
      </div>
      <SimBoard state={state} className="tk-board" canvasClassName="tk-canvas" style={{ aspectRatio: width / height }} ariaLabel="Custom map" showLegend={false} />
      <StatusCards cards={cards} />
      <BoardLegend dirtScale />
    </div>
  </section>;
}
