import React, { useEffect, useState } from "react";
import CustomEnv from "./components/CustomEnv.jsx";
import { SAMPLE_CONFIG } from "./sim/customConfig.js";
import ReplayView from "./components/ReplayView.jsx";
import "./viewer.css";

const gymRepository = import.meta.env.VITE_GYM_REPOSITORY_URL;

export default function App() {
  const [custom, setCustom] = useState(location.hash === "#custom-env");
  const [draft, setDraft] = useState(SAMPLE_CONFIG);
  const [applied, setApplied] = useState(SAMPLE_CONFIG);
  useEffect(() => {
    const navigate = () => setCustom(location.hash === "#custom-env");
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  return <main className="tk-viewer is-benchmark">
    <nav className="viewer-modes" aria-label="Viewer page">
      <a href="#replays" aria-current={!custom ? "page" : undefined}>Replays</a>
      <a href="#custom-env" aria-current={custom ? "page" : undefined}>Custom Env</a>
    </nav>
    {custom ? <CustomEnv source={draft} setSource={setDraft} applied={applied} setApplied={setApplied} /> : <ReplayView />}
    {gymRepository && <footer className="viewer-footer"><a href={gymRepository}>Gymnasium environment source</a></footer>}
  </main>;
}
