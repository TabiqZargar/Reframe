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
│   │   └── gemini.test.ts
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
├── package.json
├── package-lock.json
└── .gitignore
```

## Getting started

### Prerequisites

- Node.js and npm.
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/).
- Git.

The repository does not currently pin a specific Node.js version.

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
```

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | For image analysis | Google Gemini API key |
| `PORT` | No | API port; defaults to `3001` |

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
| `npm start` | Build and start the API server |

`npm start` starts the API only. It does not serve the production frontend.

Individual workspace commands:

```bash
npm run dev --workspace server
npm run dev --workspace client
npm run preview --workspace client
```

## API

### Health check

```http
GET /api/health
```

Checks whether the API server is running.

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

ReFrame does not set Express `trust proxy`. If the server is placed behind a reverse proxy without trusted-proxy configuration, Express may see the proxy address rather than the client address, causing clients to share one rate-limit bucket. Configure `trust proxy` only after verifying the actual proxy topology. Never enable permissive forwarding trust, because clients could spoof `X-Forwarded-For` and bypass IP-based limits.

## Testing

Run the complete test suite:

```bash
npm test
```

Run type checks:

```bash
npm run typecheck
```

Verify production builds:

```bash
npm run build
```

The test suite covers shared schemas and prompt generation, backend validation and diagnostics, client presentation logic, prompt navigation helpers, and clipboard/copy-feedback utilities.

Component-level browser behavior, broader browser/E2E testing, and screen-reader verification remain outstanding.

## Current limitations

- Analysis depends on Google Gemini API availability and configuration.
- The Gemini model identifier is currently hardcoded in `server/src/gemini.ts`.
- The client has a 2 MB image limit.
- There is no database or persistent analysis history.
- Authentication is not implemented.
- Rate limiting is in-memory and process-local; it is not shared across multiple server instances.
- Content Security Policy is not enabled yet.
- There is no automatic retry or queue for failed Gemini requests.
- No CORS middleware is configured; development relies on the Vite proxy.
- Production requires appropriate same-origin API routing or a reverse proxy.
- `npm start` does not serve the production frontend.
- Browser interaction and screen-reader QA remain to be completed.
- No screenshots, live demo, or demo video are currently included.

## Roadmap

The following are planned areas of work, not currently implemented features.

- [ ] Complete browser QA and accessibility review.
- [ ] Add component-level and browser interaction tests.
- [ ] Decide and document a production deployment architecture.
- [ ] Add a shared rate-limit store and verify proxy/client-IP handling for multi-instance deployment.
- [ ] Roll out a tested Content Security Policy, starting in report-only mode.
- [ ] Document image handling and privacy expectations in greater detail.
- [ ] Explore target-image style transfer and edited-image export.
- [ ] Consider analysis history and persistence after the core workflow is stable.

## License

No license has been selected. Add a license before distributing the project or accepting external contributions.
