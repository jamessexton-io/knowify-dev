# knowify.dev

Personal knowledge atlas built around a polymorphic 2D-in-3D Pill Motion Engine, four modular visualisations, multimodal bookshelf scanning, and **Ask Knowify** voice and text control.

## Repository Structure

Two lean npm packages plus personal GCP deployment configs — no monorepo frameworks:

- `web/` — React + Vite + TypeScript PWA, including the isolated zero-app-imports motion library in `web/src/pill-engine/`.
- `api/` — Node + Express + TypeScript Cloud Run service with `users/{uid}` Firestore isolation, local JSON dev store, and unified `@google/genai` integration.
- `infra/` — Firebase Hosting, Firestore security rules and indexes, and Cloud Run deployment script.

## Local Development (Zero-Key Ready)

```bash
# Terminal 1 — API (runs in local JSON mode by default)
cd api && npm install && npm run dev

# Terminal 2 — Web PWA
cd web && npm install && npm run dev
```

Copy `api/.env.example` to `api/.env` and `web/.env.example` to `web/.env` when wiring your personal Gemini API key, Google Maps API key, or Firebase/Firestore project.

## Verification

```bash
cd api && npm test && npm run typecheck
cd web && npm test && npm run typecheck && npm run build
```

## Personal GCP Deployment

See `infra/deploy.sh`, `infra/firebase.json`, and `infra/firestore.rules` to deploy the API to Cloud Run and the PWA to Firebase Hosting on your personal GCP project.
