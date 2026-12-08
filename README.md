# Frost Workbench

A frontend for two AI apps, a RAG service and a GitHub tool agent, built on its own small design system, **Frost UI**.

**Live:** [workbench](https://frost-workbench.vercel.app/) · [Frost UI Storybook](https://frost-workbench-ui.vercel.app/)

## What works today

**Chat with a RAG service that checks its own answers.** The backend runs every guardrail before anything reaches the screen, and streams its _progress_ rather than its words:

1. **Retrieve:** searches a pool of candidate passages
2. **Check question:** rejects off-topic questions and prompt injection
3. **Generate:** writes an answer from the top passages only
4. **Verify answer:** rejects answers the passages don't support

The UI shows each step live, then the verified answer and its sources. Along the way:

- **The step list collapses** once a question is answered, and stays open when something was rejected or failed, so you can see why.
- **Sources** appear only for answered questions. A rejected question shouldn't look supported.
- **Stop** works at any point. The running step shows as _Stopped_, and the rest as _Skipped_.
- **Cold starts are explained.** The backend sleeps when idle, so after 5 seconds without a response the UI says it's waking the server.
- **Failures are told apart.** Only a failed connection marks a question _Not sent_. Rate limits, server errors and interrupted streams each get their own message and a retry.
- **Screen readers hear progress** through one polite live region, rather than every component announcing on its own.

Agent runs (weeks 4–5) and an eval explorer (weeks 8–10) come next.

## How the chat stream works

```mermaid
flowchart LR
  A[Chat<br/>components/chat.tsx] -->|streamAsk| B[lib/ask-stream.ts]
  B -->|POST /api/ask/stream| C[Route handler<br/>app/api/ask/stream]
  C -->|GET /ask/stream + API key| D[FastAPI on Render]
  D -->|SSE events| C
  C -->|passes the stream through| B
  B -->|bytes → text → SSE → typed events| A
```

- **The browser never talks to the backend.** The route handler adds the API key, validates the question, maps failures before the stream starts to HTTP status codes, and passes the event stream through untouched. Its 90-second timeout covers waiting for the first response only; once events are flowing, the stream isn't cut off.
- **The client is built in layers, each tested on its own:**

| Layer             | File                  | Knows about                                                                                                         |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| SSE parser        | `lib/sse-parser.ts`   | The SSE format only: chunk boundaries, `\r\n` split across chunks, comments, multi-line `data:`                     |
| Event interpreter | `lib/rag-events.ts`   | The RAG event contract: validates each payload, ignores unknown event types and fields                              |
| Stream client     | `lib/ask-stream.ts`   | Fetch, decoding (including characters split across chunks), aborts, and typed errors: connection, HTTP, interrupted |
| Step mapping      | `lib/rag-steps.ts`    | Turning backend step codes into labels, details and final states                                                    |
| Chat              | `components/chat.tsx` | Message state, retry and edit, announcements, layout                                                                |

**The event contract:**

| Event    | Data                                                       | Meaning                                                   |
| -------- | ---------------------------------------------------------- | --------------------------------------------------------- |
| `step`   | `{ id, status, outcome?, reason?, passages? }`             | A pipeline step started, completed or failed              |
| `answer` | `{ question, answer, sources, outcome, reason?, cached? }` | The verified answer: `answered`, `rejected` or `degraded` |
| `done`   | `{ outcome }`                                              | The only successful ending                                |
| `error`  | `{ code, step }`                                           | The only failure ending                                   |

A stream that ends with neither `done` nor `error` is treated as interrupted. The backend sends codes, never UI text; all wording lives in the frontend.

## Repository layout

```
frost-workbench/
├── apps/
│   └── workbench/        Next.js App Router app (deployed to Vercel)
│       ├── app/          Pages and the /api/ask/stream route handler
│       ├── components/   Chat and app-only components
│       └── lib/          SSE parser, event interpreter, stream client, step mapping
├── packages/
│   └── ui/               Frost UI: tokens, components, Storybook, tests
├── .github/workflows/    CI: lint, typecheck, test, build, Storybook build
├── biome.json            Lint and format for the whole repo
├── tsconfig.base.json    Strict TypeScript settings every package extends
└── turbo.json            Task graph and caching
```

## Frost UI

A small design system, extracted from the workbench as components prove themselves.

- **Tokens:** colour, type, radius and motion as CSS variables in `packages/ui/src/styles/tokens.css`. Raw `--frost-*` values switch under `.dark`, and `@theme inline` maps them to Tailwind utilities (`bg-accent`, `text-fg-muted`, `border-line`, `text-success`, `text-warning`). Status and text colours are checked for 4.5:1 contrast against the backgrounds they sit on, in both themes.
- **Components so far:** Button, Composer (auto-growing input with Send/Stop and a double-click guard), Message (user and assistant states, retry, edit) and StepList (pending, in progress, completed, passed, rejected, failed, stopped, skipped).
- **Hooks:** `useControllableState`, so components work both controlled and uncontrolled.
- **Every component ships with** typed props, a Storybook story covering its states, Vitest tests, and state communicated as text, never by colour or icon alone.

## Getting started

Requires Node 22+.

```bash
corepack enable          # makes the pinned pnpm version available
pnpm install
```

If `corepack enable` fails with a permissions error on Windows, run `npm install -g pnpm@10.28.0` instead.

The chat needs a running backend. Copy the example env file and fill it in:

```bash
cp apps/workbench/.env.example apps/workbench/.env.local
```

| Variable      | Value                                     |
| ------------- | ----------------------------------------- |
| `RAG_API_URL` | The RAG service's base URL                |
| `RAG_API_KEY` | The same value as the backend's `API_KEY` |

Then:

```bash
pnpm dev                 # workbench on http://localhost:3000
pnpm storybook           # Frost UI on http://localhost:6006
```

## Scripts (run from the repo root)

| Command                | What it does                                  |
| ---------------------- | --------------------------------------------- |
| `pnpm dev`             | Runs every package's dev server through Turbo |
| `pnpm build`           | Production build of the workbench             |
| `pnpm test`            | Unit tests across the repo                    |
| `pnpm typecheck`       | Type-checks every package                     |
| `pnpm lint`            | Biome lint and format check                   |
| `pnpm format`          | Biome auto-fix and format                     |
| `pnpm storybook`       | Frost UI Storybook in dev mode                |
| `pnpm build-storybook` | Static Storybook build                        |

A pre-commit hook runs Biome on staged files, and CI runs lint, typecheck, tests and both builds on every push.

## Testing

Vitest with Testing Library, in jsdom for components and Node for everything else.

- **The stream layers are tested hardest:** feeding the SSE parser one character at a time must give the same result as one chunk, emoji split across byte chunks must decode correctly, and each failure must surface as the right error type.
- **Chat tests mock `streamAsk`,** so they test Chat's behaviour rather than the network. They also check what a screen reader would hear.
- **New tests are checked by breaking the code on purpose** and confirming they fail.

## Key decisions

- **Verify first, stream progress.** Streaming the answer word by word would show text before the guardrails have run. Showing the steps instead gives the same sense of progress without showing anything unchecked.
- **Hand-rolled streaming.** The SSE parser and stream client are written from scratch, to learn exactly where streams break.
- **Rule of two.** A component starts in the app and moves into Frost UI once a second view needs it.
- **One announcement channel.** Chat owns a single live region, so screen readers aren't talking over each other.

## Deploying to Vercel

Two Vercel projects from this repo:

| Project   | Root directory   | Framework preset | Build command          | Output directory   |
| --------- | ---------------- | ---------------- | ---------------------- | ------------------ |
| Workbench | `apps/workbench` | Next.js          | default                | default            |
| Storybook | `packages/ui`    | Other            | `pnpm build-storybook` | `storybook-static` |

Set `RAG_API_URL` and `RAG_API_KEY` in the workbench project's environment variables. Vercel detects pnpm from the lockfile and `packageManager`, and installs the whole workspace even when the root directory is a subfolder.

## Roadmap

1. **Week 1:** foundations: monorepo, tokens, Button, Storybook, CI, deploy ✅
2. **Week 2:** RAG chat: Composer, Message, errors, retry and edit ✅
3. **Week 3:** streamed progress, step list, sources, Stop, cold-start label ✅
4. **Weeks 4–5:** agent runs with a live tool-call timeline ← _next_
5. **Weeks 6–7:** Frost UI v1: extraction, accessibility audit, docs → **v1 ships**
6. **Weeks 8–10:** eval explorer for Promptfoo runs
