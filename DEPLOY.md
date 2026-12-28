# Deploy the replay viewer

The Pages workflow publishes the compiled frontend, the episodes in
`frontend/public/replays/`, and the GIF in `frontend/public/previews/`.
The final benchmark URL is assigned by the
deployment. A Python backend and external API are unnecessary.

1. Set **Settings → Pages → Source** to **GitHub Actions**.
2. Optionally set the Actions repository variable `GYM_REPOSITORY_URL` to
   display the Gym source link in the viewer footer.
3. Run **Deploy GitHub Pages** on the destination repository's `main` branch.
   The workflow derives the asset base path from Pages.

For a local build with a repository subpath, run from `frontend/`:

```powershell
npm ci
$env:VITE_BASE_PATH = '/repository-name/'
npm run build
npm run preview
```

Open the preview at that subpath. Check PPO, Multi-grid, a different grid size,
the final state of each replay, and the layout on a narrow screen. The Pages
artifact includes `index.html`, a `404.html` fallback, compiled assets, the
replay JSON files, and the GIF.
