# Cleaning Robots Web

![PPO replay on the 14×14 grid with the recent-move trace](frontend/public/previews/ppo-14-trace.gif)

*PPO at the 20M checkpoint, training seed 8. Trace shows recent moves during the accelerated episode.*

A browser viewer for recorded episodes from the `CleaningRobots-v0`
Gymnasium benchmark. View one controller at a time or compare PPO, TRPO,
A2C, DQN, SAC, and a movement-only random walk on the same grid.

## Use the viewer

- Choose a grid size from 7×7 to 50×50.
- Choose an algorithm, or select **Multi-grid** to compare six controllers
  at the selected size. Reorder the boards with a drag handle or arrow keys.
- Use **Play**, **Reset**, **Final state**, or the timeline to inspect a
  recorded episode. **Trace** shows recent moves.

Each learned controller shows one recorded episode from a selected training
seed. Grid size, checkpoint, and seed are shown in the viewer. Use the Gym
repository's benchmark appendix for aggregate results and evaluation details.

## Develop locally

Use Node.js 22.13 or newer in the Node.js 22 series.

```bash
cd frontend
npm ci
npm run dev
```

Run `npm run lint`, `npm test`, and `npm run build` from `frontend/`.
With Microsoft Edge installed, run `node tests/viewer.browser.mjs` to test the
toolbar, replay timeline, reordering, and responsive layout.

`src/sim/replay.js` reconstructs frames from the data in
`frontend/public/replays/`. The React components adapt those frames to the
shared board renderer. The viewer needs only static files. See [deployment](DEPLOY.md) for the published files.
