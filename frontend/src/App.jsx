import React from "react";
import ReplayView from "./components/ReplayView.jsx";
import "./viewer.css";

const gymRepository = import.meta.env.VITE_GYM_REPOSITORY_URL;

export default function App() {
  return <main className="tk-viewer is-benchmark">
    <ReplayView />
    <details className="replay-preview">
      <summary>PPO 14×14 replay GIF with Trace</summary>
      <img
        src={`${import.meta.env.BASE_URL}previews/ppo-14-trace.gif`}
        alt="PPO at the 40M checkpoint, seed 6, showing its recent moves on the 14×14 grid"
        width="1024"
        height="955"
        loading="lazy"
      />
    </details>
    {gymRepository && <footer className="viewer-footer"><a href={gymRepository}>Gymnasium environment source</a></footer>}
  </main>;
}
