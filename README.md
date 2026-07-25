# Max Plus Scenario Planner

Interactive, browser-only unit economics planner for the Max Plus SKU. It models one seat per month across Conservative, Medium, and Aggressive presets, with editable assumptions, progressive AIC overage pricing, recovery break-even analysis, and locally persisted scenarios.

**Live:** https://joeingraham.github.io/max-plus-scenario-planner/

Default Actions and Codespaces COGS are both `$0.001` per minute; all model assumptions remain editable in the app.

## Run locally

```bash
npm install
npm run dev
```

Use `npm test`, `npm run typecheck`, and `npm run build` to validate the project. The production build is written to `dist/`.

## Deploy

The app is configured for the `/max-plus-scenario-planner/` GitHub Pages base path. Pushes to `main` run `.github/workflows/deploy-pages.yml`, which tests, builds, adds an SPA fallback, and deploys the `dist/` artifact through GitHub Pages.

Repository settings must use **GitHub Actions** as the Pages source.
