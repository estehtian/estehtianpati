# ESTEHTIAN STUDIO PATI — Deployment preparation

## Target architecture

- Firebase Hosting serves the Vite build from `dist/`.
- Firebase Hosting rewrites `/api/**`, `/share-target`, and the web-app origin association endpoint to the Cloud Run service.
- Cloud Run service name: `estehtianpati-api`.
- Proposed region: `asia-southeast2` (Jakarta). The same region must be used by the Firebase Hosting rewrite.
- Firebase project selection is intentionally not hard-coded in this repository. Select the verified production project with the Firebase CLI before deployment.

## Build and container

The build creates:
- `dist/` — static React/Vite assets.
- `server.js` — bundled Express server.

The Dockerfile uses a build stage and a production-only runtime stage. Cloud Run supplies the `PORT` environment variable; the server listens on that port.

## Required Cloud Run configuration

Set `NODE_ENV=production` and `APP_URL=https://YOUR_HOSTING_DOMAIN`. Optional additional exact origins can be listed in `ALLOWED_APP_ORIGINS` as a comma-separated HTTPS origin allowlist for approved staging domains.

Store these values in Secret Manager and expose them to the service as secrets:
- `GEMINI_API_KEY`
- `TIKTOK_CLIENT_KEY`
- `TIKTOK_CLIENT_SECRET`

Do not commit secret values or service-account key files. Use a dedicated Cloud Run service identity with only the IAM permissions required by the application.

## Firebase Hosting routing

The `firebase.json` rewrite points to `estehtianpati-api` in `asia-southeast2`. Deploy the Cloud Run service first, then deploy Hosting. Native Firebase Hosting rewrites require Cloud Run ingress to allow traffic from Firebase Hosting; do not switch ingress to internal-only while using this rewrite architecture.

## TikTok OAuth

Register this exact callback URI in the TikTok developer application after the Hosting domain is confirmed:

`https://YOUR_HOSTING_DOMAIN/api/tiktok/oauth/callback`

Set `APP_URL` to the same HTTPS origin. Do not use an HTTP production callback or a preview URL as the permanent production callback.

## Production release blockers

This repository is not yet approved for production deployment. Resolve and test these items first:
1. Resolve dependency peer conflicts: the current lockfile pins esbuild 0.25 while the resolved Vite 8.4 package expects optional esbuild 0.27/0.28, and TypeScript 7 is outside the installed Firebase ESLint plugin's TypeScript peer range. Regenerate and test the lockfile with compatible versions, then remove the temporary `--legacy-peer-deps` flags from CI and Docker.
2. Replace in-memory TikTok OAuth state and token sessions with durable storage. Encrypt access and refresh tokens at rest and consume OAuth state atomically.
3. Replace per-instance in-memory rate limiting with a shared limit store or an explicitly documented edge protection strategy.
4. Pin webhook outbound connections to the validated DNS result (or use a controlled egress proxy) to address DNS rebinding.
5. Add a reviewed Content Security Policy and verify OAuth popup behavior on the final Hosting domain.
6. Run Firestore Rules Emulator tests, runtime tests, and end-to-end regression tests for login, Gemini, TikTok, webhooks, and existing dashboard features.
7. Verify the active Firebase project, Firestore database, deployed Rules, authorized domains, API key restrictions, billing, quotas, and backup/restore procedure.

## Release safety

- CI runs on `development` and pull requests targeting `development`.
- CI does not deploy to Firebase or Cloud Run.
- Production deployment and any merge to `main` require a separate explicit release approval.
