# ReFrame

**Turn visual aesthetics into reusable AI prompts.** 

 
ReFrame is a web application that analyzes the visual style of a reference image and turns it into a structured style profile with three reusable AI prompts.

Built with React, TypeScript, Node.js, Express, Zod, and Google Gemini.

> **Project status: MVP — analysis and prompt generation**
>
> ReFrame currently analyzes reference images and generates text prompts. Applying the extracted style to another image is not implemented yet.

## Overview

Recreating the visual aesthetic of an image can be difficult when its colors, lighting, texture, atmosphere, and photographic characteristics are not easy to describe.

ReFrame helps bridge that gap.

Upload a reference image and ReFrame analyzes its visual characteristics, organizes them into a structured style profile, and generates prompts that can be reused with AI image tools.

## Features

### Reference image analysis

- Upload and preview JPG, PNG, and WEBP images.
- Replace or remove the selected image.
- Validate image type and size before analysis.
- Analyze images using Google Gemini.
- Validate the generated analysis using shared Zod schemas.

### Structured style profiles

The analysis produces a profile containing:

- Dominant colors and HEX values.
- Color grading.
- Lighting characteristics.
- Texture.
- Atmosphere and mood.
- Photography characteristics.
- Visible effects.
- Observations with confidence and classification.

The schema allows unknown values, and the prompts instruct the model not to infer specific treatments for them. This reduces speculation but does not guarantee that the model will never produce an inaccurate detail.

### Three prompt variations

ReFrame generates three prompt types from the same style profile:

1. **Style Recreation** — describes the reference image's visual aesthetic for recreation.
2. **Image Editing** — describes how to apply the aesthetic while emphasizing preservation of the target image's existing content.
3. **Universal** — provides a more general prompt suitable for different AI image workflows.

The results workspace includes prompt tabs, keyboard navigation, and copy controls.

### Results workspace

- Color palette with HEX values.
- Structured style profile details.
- Effects and observations.
- Loading, success, error, and empty states.
- Model metadata.
- Prompt copying with feedback.

## What ReFrame does not do yet

The current MVP does not:

- Edit or transform images.
- Generate or download edited images.
- Apply a style directly to a target image.
- Save analysis history or projects.
- Provide user accounts or authentication.
- Store user analyses in a database.

The target-image upload area is reserved for a future editing workflow. Target-image selection is currently local-only: the selected target image is not uploaded or used for analysis or editing.

## Tech stack

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript |
| Build tool | Vite |
| Styling | Tailwind CSS v4 |
| Backend | Node.js, Express 5 |
| Security | Helmet, express-rate-limit |
| Validation | Zod |
| AI analysis | Google Gemini |
| Shared contracts | TypeScript and Zod |
| Testing | Node.js test runner, tsx |
| Package management | npm workspaces |

## Architecture

ReFrame uses an npm-workspace monorepo with three main packages:

- `client` — frontend and user interactions.
- `server` — API, image validation, and Gemini integration.
- `shared` — reusable schemas, types, and prompt-generation logic.

### Analysis flow

```text
Reference image
      |
      v
React client
      |
      | Validate image type and size
      | Convert image to data URL
      v
POST /api/analyze-style
      |
      v
Express API
      |
      | Validate request and image
      v
Google Gemini
      |
      | Structured JSON response
      v
Compact response mapping
      |
      v
Canonical StyleProfile
      |
      | Zod validation
      | Prompt generation
      v
Analysis response
      |
      v
Client response validation
      |
      v
Results and prompt workspace
```

The shared package keeps the frontend and backend aligned around the same data contracts.

## Project structure

```text
ReFrame/
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── lib/
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── index.css
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
│
├── server/
│   ├── src/
│   │   ├── index.ts
│   │   ├── gemini.ts
│   │   ├── image.ts
│   │   ├── shutdown.ts
│   │   └── *.test.ts
│   ├── .env.example
│   └── package.json
│
├── shared/
│   ├── src/
│   │   ├── style-profile.ts
│   │   ├── analysis-response.ts
│   │   ├── prompts.ts
│   │   └── *.test.ts
│   └── package.json
│
├── scripts/
│   └── production-smoke.mjs
├── package.json
├── package-lock.json
├── .nvmrc
└── .gitignore
```

## Getting started

### Prerequisites

- Node.js 24.x LTS. The repository pins `24.21.0` in `.nvmrc` and declares `>=24.0.0 <25.0.0` in `package.json`.
- npm, which ships with Node.js.
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/).
- Git.

Using nvm:

```bash
nvm use
```

### 1. Clone the repository

```bash
git clone https://github.com/TabiqZargar/Reframe.git
cd ReFrame
```

### 2. Install dependencies

```bash
npm ci
```

Alternatively:

```bash
npm install
```

### 3. Configure environment variables

Create your local environment file:

```bash
cp server/.env.example server/.env
```

Open `server/.env` and configure:

```env
GEMINI_API_KEY=your_gemini_api_key_here
PORT=3001
TRUST_PROXY=false
```

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | For image analysis | Google Gemini API key |
| `PORT` | No | HTTP port; defaults to `3001` |
| `TRUST_PROXY` | No | Proxy trust mode: `false` (default), `loopback`, or `1` |

Keep your API key private. Do not commit `server/.env` or expose the key in frontend code.

The server can start without a configured Gemini key, but image analysis requires one.

### 4. Start development servers

From the repository root:

```bash
npm run dev
```

This starts the Express API and Vite development server together.

By default:

- Frontend: Vite's local development URL, typically `http://localhost:5173` unless the port is in use.
- Backend: `http://localhost:3001`.

The Vite development server proxies `/api` requests to the backend.

If you change the backend port, update the proxy target in `client/vite.config.ts` as well.

## Available scripts

Run these commands from the repository root.

| Command | Description |
|---|---|
| `npm run dev` | Start frontend and backend development servers |
| `npm test` | Build shared package and run tests |
| `npm run typecheck` | Typecheck shared, server, and client |
| `npm run build` | Build shared, server, and client |
| `npm start` | Build all workspaces and start the production server |
| `npm run smoke:production` | Build and smoke-test the production server |

`npm start` runs `prestart`, which performs a full build before starting the server. The production server serves both the API and the built frontend from `client/dist` on the same origin.

To start already-built artifacts without rebuilding:

```bash
npm run start --workspace server
```

Individual workspace commands:

```bash
npm run dev --workspace server
npm run dev --workspace client
npm run preview --workspace client
```

## Production deployment

ReFrame is a single-process, single-origin application. The Node server serves the API and the built client from `client/dist`; no separate static-file host is required.

### Build and start

```bash
npm ci
npm start
```

`npm start` builds all workspaces, then starts `server/dist/index.js`. The server listens on all interfaces by default through Node's `server.listen(PORT)` behavior; place it behind TLS and a reverse proxy if it is exposed outside a trusted network.

The production smoke test builds the real artifacts, starts the built server with a fake analysis key, checks `/api/health`, `/api/ready`, the frontend HTML, hashed JS/CSS assets, the favicon, and the JSON API 404, then sends `SIGTERM` and requires a clean exit:

```bash
npm run smoke:production
```

If the client build is missing, the server returns a clear error instead of silently serving an incomplete frontend.

### Proxy and client IP configuration

Analysis rate limiting is keyed by Express `req.ip`. Proxy trust is disabled by default (`TRUST_PROXY=false` or unset), which is correct when clients connect directly to Node.

Supported values:

| Value | Use when |
|---|---|
| `false` or unset | Clients connect directly to ReFrame. Forwarded headers are ignored. |
| `loopback` | A reverse proxy on the same host connects to ReFrame over loopback. |
| `1` | Exactly one trusted proxy hop sits in front of ReFrame. |

Do not use permissive values such as `true`, `*`, or arbitrary CIDR ranges. They are rejected at startup. Enabling proxy trust while clients can also reach Node directly lets them spoof their address and bypass IP-based limits. Bind the server to loopback or a private interface, or firewall direct access, before trusting forwarded headers. Ensure the proxy overwrites client-supplied `X-Forwarded-For` values.

The in-memory limiter is process-local. Run one server instance unless a shared limiter store is added; multiple instances do not share rate-limit counters.

### Vercel Deployment Checklist

Use Vercel CLI `68.6.0` or newer, then complete these steps before sharing a preview:

- [ ] Import the GitHub repository `TabiqZargar/Reframe`.
- [ ] Set the Vercel Root Directory to `./`; do not select `client/` or `server/`.
- [ ] Confirm the project has two services: `web` (Vite frontend) and `api` (Express backend).
- [ ] Configure `GEMINI_API_KEY` as a server-only environment variable; never expose it through a `VITE_` variable.
- [ ] Enable Vercel Deployment Protection for private personal use.
- [ ] Verify `/api/health` and `/api/ready` in the preview.
- [ ] Test actual image analysis and Sharp processing in the deployed preview.

See [Vercel Services (Beta)](#vercel-services-beta) below for configuration details.

#### Current deployment status

As of December 9, 2026:

- Vercel CLI configuration validation succeeded.
- Both services are detected locally.
- Sharp's Linux native dependencies were found in the repository-root trace.
- Cloud deployment has not yet been verified.
- Vercel CLI authentication is required before preview deployment.

No preview deployment or Vercel runtime test has been completed.

### Vercel Services (Beta)

The repository includes `vercel.json` for one Vercel project with two Services:

- `web` builds `client/` and serves the Vite output from `client/dist`.
- `api` builds `server/` and runs `server/src/index.ts` as the Express Function.

Top-level rewrites send `/api` and `/api/*` to the API Service and every other path to the web Service. Vercel passes the original `/api/...` path to the API Service. The web Service rewrites unknown paths to `/index.html` for SPA deep links.

Import the repository at its root and set the Vercel project Root Directory to `./` (the repository root). Selecting `client/` or `server/` bypasses the root `vercel.json` and deploys that directory as an independent project instead of the two-Service project. Use Vercel CLI `68.6.0` or newer for local development and CLI deployments; older `54.x` releases reject service-targeted rewrite destinations and can make the monorepo look like separate deployable directories. `npx vercel@latest dev --local` should report both `web [Vite]` and `api [Express]`.

Set these values in the Vercel project:

- `GEMINI_API_KEY` as a server-side environment variable. Never expose it through a `VITE_` variable.
- `TRUST_PROXY=1` only after verifying the forwarded client-IP chain in a protected preview deployment.
- Do not set `PORT`; the Vercel Function runtime supplies the request handling environment.

The API Function is configured for a 120-second maximum duration and 1024 MB memory. The application's body, Sharp, and Gemini timeouts are unchanged. Local `npm start` continues to create a standalone listener; importing the app for a Function does not start one.

Services are currently Beta. The local build does not prove that Sharp's Linux x64 native binaries are present in the deployed Function bundle; verify that in a preview deployment before relying on image analysis.

### Health checks and shutdown

- `GET /api/health` is a liveness check and does not require Gemini configuration.
- `GET /api/ready` returns `503` until `GEMINI_API_KEY` is configured; it checks configuration only, not Gemini reachability.
- On `SIGTERM` or `SIGINT`, the server stops accepting connections, drains in-flight requests for up to 10 seconds, then closes remaining connections. A final 15-second deadline forces exit with code `1` if graceful close stalls. Successful shutdown exits with code `0`.

Configure the process manager or platform to send `SIGTERM` and allow at least 20 seconds before a forced kill. In a load-balanced deployment, stop routing new traffic to the instance before or at the same time as `SIGTERM` (for example, with endpoint removal plus a short `preStop` delay). ReFrame closes its listener immediately on the signal, and `/api/ready` reflects Gemini configuration rather than a draining state.

A Vercel Services manifest is included for the two-service deployment described above; the commands above also work on a generic Node host or container.

## API

### Health check

```http
GET /api/health
```

Checks whether the API server is running.

### Readiness check

```http
GET /api/ready
```

Reports whether the API is configured to analyze images. A configured `GEMINI_API_KEY` returns HTTP `200`:

```json
{
  "ok": true,
  "status": "ready",
  "service": "reframe"
}
```

A missing or blank key returns HTTP `503`:

```json
{
  "ok": false,
  "status": "not_ready",
  "service": "reframe"
}
```

Readiness does not call Gemini or consume analysis rate-limit or concurrency capacity.

### Analyze image style

```http
POST /api/analyze-style
Content-Type: application/json
```

Request body:

```json
{
  "image": "data:image/png;base64,..."
}
```

Successful responses contain:

```json
{
  "ok": true,
  "model": "model-name",
  "profile": {},
  "prompts": {}
}
```

The `profile` and `prompts` objects follow the shared Zod contracts.

Error responses use the following general structure:

```json
{
  "ok": false,
  "error": "error_code"
}
```

The API validates incoming images and uses sanitized error responses rather than exposing raw provider errors.

## Image handling

The client and server accept:

- JPEG
- PNG
- WebP

The client rejects empty files and files larger than 2 MB before upload. The server independently enforces the same 2 MB encoded-image limit and also rejects unsupported or mismatched content.

The server does not trust the declared data-URL MIME type. It checks the file signature, decodes the image with Sharp, verifies that the detected format matches the declared type, and rejects corrupt, truncated, mismatched, or unsupported images. The current Sharp/libvips build exposes HEIF input as AVIF only, and the upload interface has never offered HEIC/HEIF, so those MIME types are rejected rather than accepted without reliable content validation.

The server limits images to 8192 pixels per side and 20,000,000 decoded pixels. Images that exceed either limit receive HTTP `413` with error code `image_dimensions_too_large`. The Express JSON body limit is 4 MB; this is a request-body limit, not the application image allowance.

Accepted images are re-encoded in memory before analysis. The sanitized image is auto-oriented from its EXIF orientation and written as JPEG, PNG, or WebP. EXIF (including GPS, timestamps, and camera/device fields), XMP, IPTC, and orientation metadata are removed; the ICC color profile is retained to avoid color shifts. The sanitized bytes, not the uploaded original, are sent to Gemini. Re-encoding uses JPEG/WebP quality 90 and lossless PNG compression without cropping or resizing.

Sharp processing has a 15-second timeout. Image bytes and metadata are not written to disk, logged, or stored by ReFrame.

Reference images are converted into data URLs by the client and sent to the backend for analysis. The target image, when selected, remains local and is not uploaded or used for analysis or editing.

**Privacy note:** Images are not processed entirely on the user's device. Reference images are transmitted to the ReFrame server, sanitized in memory, and sent to Google Gemini for analysis. The target image, when selected, remains local and is not uploaded or used for analysis or editing.

Review the applicable Google service data-handling terms before using sensitive images. ReFrame does not currently provide its own account-based storage or analysis-history feature.

## Security hardening

The Express server applies Helmet security headers to API and static frontend responses. Helmet removes the `X-Powered-By` header and adds headers such as `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, and `Strict-Transport-Security`.

Content Security Policy (CSP) is intentionally disabled for now. A restrictive policy can block legitimate scripts, styles, fonts, or connections if it is enabled without testing against the real frontend. Add a report-only policy, review browser violations, and then enforce a tested policy before claiming CSP protection.

`POST /api/analyze-style` is limited to 20 requests per client IP address per 15 minutes. Rate-limited requests receive HTTP `429` with the standard API error shape:

```json
{
  "ok": false,
  "error": "rate_limit_exceeded"
}
```

The limiter sends standard `RateLimit` and `Retry-After` headers. Health checks and static frontend assets do not count against the analysis limit. Analysis requests are rate-limited before their JSON bodies are parsed, so rejected requests do not incur body-parsing work.

Analysis bodies must be fully received within 30 seconds. A slow or incomplete body receives HTTP `408` with the standard error shape:

```json
{
  "ok": false,
  "error": "request_timeout"
}
```

The HTTP server also sets explicit transport timeouts: `requestTimeout` is 60 seconds, `headersTimeout` is 15 seconds, and `keepAliveTimeout` is 5 seconds. The request timeout bounds receipt of an entire request, the headers timeout bounds receipt of request headers, and the keep-alive timeout bounds idle persistent connections. These values are defense-in-depth against slow-client abuse while allowing a 4 MB image to upload over a slow connection. Gemini requests have their own separate 45-second timeout. If `createApp` is embedded in another HTTP server, call `configureServerTimeouts` on that server to apply the same limits.

The rate limiter uses an in-memory store. Its counters are local to one server process, reset when that process restarts, and are not shared between multiple instances. A multi-instance deployment needs a shared store such as Redis for consistent enforcement.

Express `trust proxy` is disabled by default. If a reverse proxy is used, set `TRUST_PROXY` to the narrowest supported mode after verifying the topology; see [Proxy and client IP configuration](#proxy-and-client-ip-configuration). Never enable permissive forwarding trust, because clients could spoof `X-Forwarded-For` and bypass IP-based limits.

## Testing

Run these commands from the repository root (all verified against the root `package.json` scripts):

```bash
npm run typecheck
npm test
npm run build
npm run smoke:production
```

- `npm run typecheck` typechecks `server`, `client`, and `shared`.
- `npm test` builds `shared`, then runs `shared`, `server`, and `client` tests (`node --import tsx --test` in each workspace).
- `npm run build` builds `shared`, `server`, and `client`.
- `npm run smoke:production` builds the app and runs `scripts/production-smoke.mjs` against the built production server.

### Current test coverage

The suite currently contains **178 tests** (23 shared, 101 server, 54 client):

- **Shared (23):** style-profile/analysis-response schema validation, prompt generation, and package-export contracts.
- **Server (101):** Gemini request/response handling and diagnostics, image validation/sanitization, analysis cancellation and concurrency/admission control, proxy trust, readiness/health/static-serving behavior, request hardening (body limits/timeouts), and graceful shutdown.
- **Client (54):** analysis state, API client mapping/errors, clipboard and copy-feedback behavior, image-change validation, prompt-workspace navigation, results/palette rendering helpers, and App-level journey tests.

The App-level journey tests (`client/src/lib/app-journey.test.ts`) render the React app with **LinkeDOM** and mocked `fetch`/clipboard/file inputs. They cover key user journeys (upload/validation, target select/remove, analysis loading/result/error/retry, prompt switching/copy, and cancellation/late-response protection) but they are **not real-browser E2E tests**.

### Browser automation status

No real-browser E2E suite is configured (no Playwright/Puppeteer browser test setup or browser E2E script). Real-browser, cross-browser/device, and screen-reader verification remain outstanding.

### GitHub Actions verification

`.github/workflows/ci.yml` (`CI`) runs on pushes to `master`, pull requests targeting `master`, `workflow_dispatch`, and `workflow_call`. The `verify` job runs on `ubuntu-latest` with Node from `.nvmrc` (npm cache enabled) and executes:

1. `npm ci`
2. `npm audit --audit-level=high`
3. `npm run typecheck`
4. `npm test`
5. `npm run build`
6. `npm run smoke:production`

`.github/workflows/release-check.yml` (`Release readiness`) runs the same verification on `v*` tag pushes or manual dispatch by reusing `ci.yml`.

## Current limitations

- Analysis depends on Google Gemini API availability and configuration.
- The Gemini model identifier is currently hardcoded in `server/src/gemini.ts`.
- The client and server have a 2 MB encoded-image limit; the server also limits images to 8192 pixels per side and 20 megapixels.
- There is no database or persistent analysis history.
- Authentication is not implemented.
- Rate limiting is in-memory and process-local; it is not shared across multiple server instances.
- Proxy trust is limited to direct access, a loopback reverse proxy, or one trusted hop; broader topologies are not supported.
- Request, header, keep-alive, and analysis-body timeouts are fixed constants rather than environment-configurable values.
- Content Security Policy is not enabled yet.
- There is no automatic retry or queue for failed Gemini requests.
- No CORS middleware is configured; development relies on the Vite proxy, and production expects same-origin serving.
- Browser interaction and screen-reader QA remain to be completed.
- No screenshots, live demo, or demo video are currently included.

## Roadmap

The following are planned areas of work, not currently implemented features.

- [ ] Complete browser QA and accessibility review.
- [ ] Add component-level and browser interaction tests.
- [x] Decide and document a production deployment architecture.
- [ ] Add a shared rate-limit store and verify proxy/client-IP handling for multi-instance deployment.
- [ ] Roll out a tested Content Security Policy, starting in report-only mode.
- [x] Document image handling and privacy expectations in greater detail.
- [ ] Explore target-image style transfer and edited-image export.
- [ ] Consider analysis history and persistence after the core workflow is stable.

## License

No license has been selected. Add a license before distributing the project or accepting external contributions.
