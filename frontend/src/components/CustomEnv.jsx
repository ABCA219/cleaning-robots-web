import React, { useEffect, useState } from "react";
import { customSimulation, SAMPLE_CONFIG } from "../sim/customConfig.js";
import { ACTIONS } from "../sim/localSimulation.js";
import { boardSize } from "../sim/gymRenderer.js";
import SimBoard, { BoardLegend } from "./SimBoard.jsx";
import { StatusCards } from "./RunPanel.jsx";

export default function CustomEnv({ source, setSource, applied, setApplied }) {
  const [simulation, setSimulation] = useState(() => customSimulation(applied));
  const [state, setState] = useState(simulation.state);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [action, setAction] = useState("E");
  const { width, height } = boardSize(state);
  const dirty = source !== applied;

  useEffect(() => {
    if (!playing || state.truncated) return;
    const timer = setInterval(() => setState(simulation.step()), 250);
    return () => clearInterval(timer);
  }, [playing, simulation, state.truncated]);

  function edit(value) {
    setPlaying(false);
    setSource(value);
    setError("");
  }

  function apply(yaml) {
    setPlaying(false);
    try {
      const next = customSimulation(yaml);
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

  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([source], { type: "application/yaml" }));
    link.download = "environment.yaml";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const cards = [
    ["Step", `${state.step_count}/${simulation.config.max_steps}`, ""],
    ["Battery", `${state.battery}/${state.battery_capacity}`, "green"],
    ["Last Action", ACTIONS[state.action] ?? "Ready", "blue"],
    ["Position (row, col)", state.robot_pos.join(", "), ""],
    ["Dirty cells", state.grid.flat().filter((value) => value > 0).length, "orange"],
    ["Total dirt level", state.grid.flat().reduce((sum, value) => sum + value, 0), "orange"],
  ];
  return <section className="custom-env" aria-label="Custom environment">
    <div className="custom-editor">
      <h1>Custom Env</h1>
      <p>Edit the YAML and apply it to start a new local simulation. Use one dock and list obstacle coordinates or enter a random obstacle count.</p>
      <label htmlFor="env-yaml">environment.yaml</label>
      <textarea id="env-yaml" spellCheck={false} value={source} onChange={(event) => edit(event.target.value)} />
      <div className="toolbar-row">
        <button className="primary" onClick={() => apply(source)}>Apply &amp; reset</button>
        <label className="yaml-import">Open YAML<input type="file" accept=".yaml,.yml" onChange={loadFile} /></label>
        <button onClick={download}>Save YAML</button>
        <button onClick={() => edit(SAMPLE_CONFIG)}>Example</button>
      </div>
      {error ? <p role="alert" className="viewer-error">{error}</p> :
        <p role="status">{dirty ? "Pending edits. Apply to update the grid." : "Configuration applied."}</p>}
    </div>
    <div className="custom-preview">
      <h2>{state.grid.length} × {state.grid[0].length} · Seed {simulation.seed}</h2>
      <div className="toolbar-row">
        <select aria-label="Manual action" value={action} disabled={playing} onChange={(event) => setAction(event.target.value)}>
          {Object.entries(ACTIONS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <button disabled={playing || state.truncated} onClick={() => setState(simulation.step(action))}>Step</button>
        <button disabled={state.truncated} onClick={() => setPlaying(!playing)}>{playing && !state.truncated ? "Pause" : "Play random"}</button>
        <button onClick={() => apply(applied)}>Reset</button>
      </div>
      <SimBoard state={state} className="tk-board" canvasClassName="tk-canvas" style={{ aspectRatio: width / height }} ariaLabel="Custom map" showLegend={false} />
      <StatusCards cards={cards} />
      <BoardLegend dirtScale />
    </div>
  </section>;
}
