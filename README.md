# Nerve — Encrypted P2P Dev Workspace & Incident Response Platform

Nerve is an end-to-end encrypted peer-to-peer (P2P) developer workspace combining WebRTC `RTCDataChannel` messaging with an Express/Socket.IO server (signaling, encrypted relay fallback, and REST API), Firebase Authentication & Cloud Firestore persistence, a built-in **Nerve Shark** assistant (`gemini-4-hydrogen`), inline Codespaces terminal and diff workflow, and a 5-tab Integration console.

- **Platform Contact & Integration Profile**: `nervep2p@gmail.com`
- **Engine Version**: `v2.0.0`
- **Architecture Summary**: Hybrid client-E2EE + hosted services (**not** serverless or accountless — see [Architecture, Limits & Trust Boundaries](#architecture-limits--trust-boundaries) below).

---

## Core Features

### 1. GitHub-Style Workspace & E2EE P2P Messaging
- **3-Pane Layout**: Clean navigation sidebar (repo & peer search, Nerve Shark chatbox, Direct Messages, Tracked Repositories, Focus Mode, and Code & Terminal toggle), central chat stream, and resizable Code Viewer / Display Board & Terminal panel.
- **Nerve Shark Chatbox & Code Assistant**: Dual-mode assistant powered by `gemini-4-hydrogen` (`POST /api/v1/copilot/collaborate`). Ask everyday questions about how to use Nerve (chat mode) or debug stack traces, review diffs, and synthesize fixes (code mode)—available in Workspace, peer threads (`@shark`), and Integration.
- **WebRTC `RTCDataChannel` + AES-GCM 256-bit Encryption**: Client-side PBKDF2-SHA256 key derivation (`100,000` iterations) and AES-GCM encryption over direct `nerve-e2ee-dc` data channels with `16 KB` chunked file transfers and `bufferedAmount` backpressure monitoring (`256 KB` high / `64 KB` low watermarks), plus Socket.IO relay fallback.
- **Universal Repository Deep-Linking**: Automatically parses `owner/repo#branch/path/to/file.ts:L42` references into interactive code preview cards and inline editor jumps.
- **Focus Mode & Offline Queue**: Pause direct message notifications during deep work while keeping incident alerts active, with local `localStorage` action queuing and automatic sync on reconnect.

### 2. Inline Codespaces Terminal & Chambered Display Board
- **Interactive Multi-Terminal Shell**: Supports multiple terminal tabs, split-pane view, Build vs. Logs sub-tabs, command history suggestions, ANSI color schemes, line-numbered log output, and raw `.txt` session log export.
- **Display Board Workflows & Accordion Collapse**: Dynamic workflow visualization with conditional Repos and execution-tag placeholders (`Fetch`, `Test`, `Build`, `Debug`, `Anchor`, `Audit`, `Run`), accordion runs with far-right chevron collapse, and silent top/bottom inlet chambers that tuck overflowing upper/lower logs cleanly into recessed edge chambers without counting entries.
- **Side-by-Side Split (`br`) & Rotate**: Center `br` toggle (active only when both Repos and Execution workflows exist) to view both instances side by side, with a separating line Rotate button to swap left/right workflows, continuous routing, and automatic hiding when clearing terminal output or untracking a repository.
- **Full Display Toggle & Icon Controls**: Icon-only Full Display (`Maximize2`/`Minimize2`), Copy, and Download buttons sitting on top of the right edge, remaining invisible when the board is blank.

### 3. Incidents & Pull Request Diff Workflow
- **New Issue & Webhook Dispatch**: Create issues with repository, branch, file path, line number, and stack trace from the header (`New Issue`) or chat (`/bug`), or trigger live GitHub `issues` / `pull_request` webhooks.
- **Resolution Pipeline & Log Analysis**: Interactive D3.js pipeline tracker, **Nerve Shark Log Analysis** (`gemini-4-hydrogen`), unified/split Pull Request Diff viewer with inline line comments and `.patch` export, and one-click `Approve & Merge`.
- **Workflow Control**: Incident STOP to discard investigating records (auto-deactivated once investigation completes), Cancel to exit while preserving history, and per-entry activity log deletion.

### 4. GitHub Settings-Style Integration Console (5 Tabs)
- **Security Verification Gate**: Automatically locks on tab switch, reload, or leaving Integration; unlocks via Google OAuth, GitHub OAuth, or 6-digit email verification code with 15-minute TTL expiration and attempt throttling.
- **Overview**: Real-time CI/CD build health feed (`Passing`, `Failing`, `Running`, `Pending`), MTTR stats, 30-day D3.js telemetry chart, and a one-click **Verify Live Gemini** health check (`GET /api/v1/health`).
- **API Keys**: Manage Live (`nrve_live_...`) and Test (`nrve_test_...`) Bearer keys with granular 92 ecosystem scopes, copy-once post-integration sealing, and key rotation (`X-Integrator-Email` defaults to `nervep2p@gmail.com`).
- **SSH Keys**:
  - Generate/register Ed25519 & RSA keys for local Git and third-party remotes (GitLab, Bitbucket, Azure DevOps, Gitea, Codeberg) with `~/.ssh/config` snippets.
  - Manage GitHub Account SSH authentication and commit-signing keys (`/api/v1/github/ssh-keys`).
- **API & SDKs**: CORS-enabled `/api/v1/engine/call` gateway, interactive Endpoint Runner, and copy-ready SDK snippets.
- **Ask Nerve Shark**: Embedded chat assistant inside Integration for testing endpoints, keys, SSH setup, and webhooks.

### 5. Legal & Privacy Pages
- Built-in **Privacy Policy** (`/privacy`) and **Terms & Conditions** (`/terms`) accessible from the site footer and navigation menu, covering Google API Limited Use compliance, E2EE messaging, and `nervep2p@gmail.com` data requests.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, D3.js
- **Realtime & Crypto**: WebRTC (`RTCDataChannel`), Socket.IO, Web Crypto API (`PBKDF2`, `AES-GCM-256`)
- **Auth & Persistence**: Firebase Authentication (GitHub, Google, Email/Password) & Cloud Firestore (`users_public`, `github_peers`) with query limits
- **Backend & Realtime Server**: Express & Socket.IO (`server.ts`), Nodemailer / Gmail API, `@google/genai`

---

## Project Structure

```text
├── .github/workflows/
│   └── firebase-security.yml          # CI workflow for Firestore rules linting & build checks
├── src/
│   ├── components/
│   │   ├── ConnectedEmailUsersModal.tsx
│   │   ├── ChamberedWorkflowViewport.tsx # Silent top/bottom inlet chambers
│   │   ├── IncidentWorkflowView.tsx   # Pipeline, Nerve Shark log analysis & issue queue
│   │   ├── Integration.tsx            # 5-tab Integration console & 92 scopes
│   │   ├── IntegrationUnlockOverlay.tsx
│   │   ├── LegalDocumentView.tsx      # Privacy Policy & Terms & Conditions
│   │   ├── P2PWorkbenchPanel.tsx
│   │   └── PullRequestDiffViewer.tsx  # Unified & split PR diff reviewer
│   ├── data/
│   │   ├── incidentReports.ts
│   │   └── mockWorkspaceData.ts
│   ├── hooks/
│   │   ├── useP2PEngine.ts
│   │   └── useWorkspacePersistence.ts
│   ├── utils/
│   │   ├── ansiParser.tsx
│   │   ├── cryptoEngine.ts
│   │   ├── offlineQueue.ts
│   │   ├── p2pStorage.ts
│   │   ├── securityEncoding.ts
│   │   ├── syntaxHighlighter.tsx
│   │   ├── terminalEvaluator.ts
│   │   ├── terminalOutputAnalyzer.ts  # Tag inference & output diagnostics
│   │   └── thirdPartySsh.ts
│   ├── App.tsx                        # GitHub-style Workspace shell & Display Board
│   ├── firebase.ts                    # Firebase Auth & Firestore helpers
│   └── index.css
├── scripts/
│   ├── test-firestore-rules.ts      # Executable Firestore Emulator rules runner (14 adversarial + 7 owner tests)
│   └── verify-security.ts           # Zero-account E2EE, API key/seal, fail-visible health & relay verifier
├── server.ts                          # Express REST API, SSRF-guarded probes, Socket.IO & Vite dev server
├── firebase.json                      # Firebase Firestore rules, indexes & emulator configuration
├── firestore.rules                    # Production Firestore security rules
├── firestore.indexes.json             # Firestore index definitions
├── firestore.rules.test.ts            # Adversarial payload security test specifications
├── firebase-blueprint.json            # Firestore data schema blueprint
├── security_spec.md                   # Firestore data invariants & security specifications
├── eslint.config.js                   # ESLint Firebase security rules plugin configuration
└── vite.config.ts                     # Vite build & Tailwind v4 configuration
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- npm

### Installation

```bash
npm install
```

### Environment Variables

`firebase-applet-config.json` is excluded from Git via `.gitignore`. Locally, Firebase loads automatically from `firebase-applet-config.json`; on Vercel, set `VITE_FIREBASE_CONFIG` to the single-line JSON contents of your Firebase config (along with `GEMINI_API_KEY`). Optional server variables (`API_KEY_SECRET_SALT`, `SMTP_*`) can be configured in `.env` or Vercel Environment Variables; secret/config files and build artifacts (`.env*`, `firebase-applet-config.json`, `walkthrough.md`, `DRAFT_firestore.rules`, `api/_server.mjs`) are excluded via `.gitignore`.

### Local Development

Runs the Express API, Socket.IO signaling server, and Vite frontend together on port `3000`:

```bash
npm run dev
```

### Type Check, Rules Lint, Security Verification & Production Build

```bash
npm run lint                 # TypeScript check (tsc --noEmit)
npm run rules:lint           # ESLint static check on firestore.rules
npm run verify:security      # Zero-account E2EE, API key/sealing, health & 2-peer relay tests
npm run test:rules:emulator  # Runs all 14 adversarial + 7 owner tests in the Firestore Emulator (requires Java 21)
npm test                     # Runs lint + rules:lint + verify:security
npm run build                # Builds dist/ frontend and api/_server.mjs serverless bundle
```

On every push and pull request matching security/server files, `.github/workflows/firebase-security.yml` installs Java 21, executes `npm run rules:lint`, `npm run lint`, JSON schema validation, the full Firestore Emulator rules suite (`npm run test:rules`), the zero-account harness (`npm run verify:security`), and `npm run build`.

---

## Architecture, Limits & Trust Boundaries

Nerve uses **client-side AES-GCM-256 encryption** for P2P chat and chunked file payloads, alongside **hosted servers and user accounts** for signaling, authentication, persistence, API orchestration, and optional AI assistance.

### Concrete Transport & Payload Limits
- **Express JSON API limit**: `5 MB` (`express.json({ limit: '5mb' })` in `server.ts`).
- **WebRTC DataChannel (`nerve-e2ee-dc`) chunking**: `16 KB` (`16,384` bytes) slices with `bufferedAmount` backpressure watermarks at `256 KB` high / `64 KB` low (`src/hooks/useP2PEngine.ts`).
- **Socket.IO relay fallback**: Used for WebRTC signaling (`webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`) and blind encrypted packet relay (`p2p:encrypted-packet`) on Node/Express deployments. Vercel serverless builds serve REST endpoints only and do not host persistent Socket.IO rooms.
- **API Keys**: Live (`nrve_live_...`) and Test (`nrve_test_...`) Bearer keys carry `92` ecosystem scopes, return the raw key on creation only, and mark sealed keys via `POST /api/v1/keys/seal` so `/api/v1/keys/list` never exposes the secret again.
- **In-Memory Server Stores**: API keys, session records, and signaling rooms reside in process memory on `server.ts` unless configured via environment variables (`NERVE_LIVE_API_KEY`, `NERVE_TEST_API_KEY`).

### Infrastructure Dependencies (What Third Parties Can See, Hold, or Withdraw)

| Dependency | Role in Nerve | What It Can See / Hold | What It Cannot See | Operational Risk / Withdrawal Impact |
| :--- | :--- | :--- | :--- | :--- |
| **Firebase (Google)** | Authentication (GitHub, Google, Email/Password) & Cloud Firestore (`users_public`, `github_peers`) | User account identifiers, OAuth provider metadata, verified emails, public GitHub profile fields, peer relationship metadata | P2P room passphrases or AES-GCM-256 encrypted message/file contents | Outage or account suspension halts sign-in and cloud-synced peer/profile state; owner isolation is enforced by `firestore.rules` |
| **Vercel** | Production hosting for the static SPA and serverless `/api/*` gateway (`api/_server.mjs`) | HTTP request metadata (IP, headers, paths), non-E2EE REST API payloads, configured server environment variables | Client-side P2P plaintext carried inside AES-GCM-256 envelopes (note: Vercel does not persist Socket.IO relays) | Outage or project suspension takes the hosted web app and REST gateway offline |
| **Gemini (Google)** | Server-side **Nerve Shark** chat/code assistant & incident log triage (`gemini-4-hydrogen` with `gemini-3.1-flash-lite` fallback) | Prompts, code snippets, and log excerpts explicitly submitted to Nerve Shark or incident triage endpoints | Unsubmitted P2P rooms, private messages, or encrypted file transfers | If `GEMINI_API_KEY` is missing or revoked, `/api/v1/health` reports `geminiKeyConfigured: false` fail-visibly; core P2P and workspace UI remain usable |

### GitHub Repository Description Alignment
Keep the external GitHub repository "About" description aligned with the actual architecture above (avoid claims of "no servers," "no accounts," or "no file-size limits"). Suggested copy:

> Encrypted P2P developer workspace with WebRTC DataChannels (AES-GCM-256), Express/Socket.IO signaling & relay, Firebase Auth/Firestore, incident triage, and an optional Gemini assistant.

---

## API Overview

All `/api/v1/*` endpoints require `Authorization: Bearer nrve_live_...` (or `nrve_test_...`) and optional `X-Integrator-Email: nervep2p@gmail.com`, with CORS enabled for third-party integrations:

| Endpoint | Purpose |
| :--- | :--- |
| `GET /api/v1/health` | Verify runtime, `v2.0.0` profile (`nervep2p@gmail.com`) & live Gemini status |
| `GET /api/v1/engine/manifest` | List available Nerve engine modules & 92 scopes |
| `POST /api/v1/engine/call` | Unified third-party callout gateway (`output_analyzer`, `display_board`, etc.) |
| `POST /api/v1/keys/create` & `seal` | Issue or permanently seal Live / Test API keys |
| `GET /api/v1/ci/status` & `metrics-30d` | Real-time CI build health & 30-day telemetry |
| `POST /api/v1/webhooks/github` | Receive GitHub `issues` / `pull_request` webhooks |
| `POST /api/v1/incidents/dispatch` & `triage-logs` | Create issues & analyze CI stack traces |
| `POST /api/v1/codespaces/execute` | Execute containerized build/test commands with SSRF guard |
| `POST /api/v1/copilot/collaborate` | Invoke Nerve Shark (`mode: "chat"` or `"code"`) |
| `GET/POST/DELETE /api/v1/ssh/keys` & `/api/v1/github/ssh-keys` | Manage local, third-party & GitHub SSH keys |
| `POST /api/v1/p2p/datachannel-stream` & `e2ee-verify` | Verify WebRTC 16KB DataChannel & AES-GCM state |

---

## Contact

For support, integration inquiries, or privacy requests: **nervep2p@gmail.com**
