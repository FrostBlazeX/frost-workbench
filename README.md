# Frost Workbench

A frontend for two AI apps, a RAG service and a multi-agent GitHub assistant, built on its own small design system, **Frost UI**.

**Live:** [workbench](https://frost-workbench.vercel.app/) ([RAG chat](https://frost-workbench.vercel.app/chat) · [agent](https://frost-workbench.vercel.app/agent)) · [Frost UI Storybook](https://frost-workbench-ui.vercel.app/)

> Both backends run on Render's free tier and sleep when idle, so the first question can take up to a minute. The agent's model also has a small daily request quota, so late in the day it may stop early with a degraded answer.

## What works today

### RAG chat that checks its own answers

Ask about The Frost Arena, a fictional venue. The backend runs every guardrail before anything reaches the screen, and streams its _progress_ rather than its words:

1. **Retrieve:** searches a pool of candidate passages
2. **Check question:** rejects off-topic questions and prompt injection
3. **Generate:** writes an answer from the top passages only
4. **Verify answer:** rejects answers the passages don't support

The UI shows each step live, then the verified answer and its sources.

### Agent runs with a live timeline

Ask about the GitHub repositories behind this account. A LangGraph supervisor checks the question, then routes work to specialists, a **retriever** (repository data through tools) and an **analyst** (a closer look at one repository), until it can answer. The timeline adds a row as each run starts, so a question that needs two lookups and an analysis shows all three:

- **Each row says what the run was asked to do**, then what it found and which tools it used, for example _"Python: 5 repos; TypeScript: 4 repos… · used language_breakdown"_.
- **Repeated specialists get their own rows.** Each run has its own id (`retriever-1`, `retriever-2`), and the label comes from the agent's name.
- **The timeline stays open after the answer**, because the route the agent took is the interesting part.
- **A run that stops early says so.** Supervisor errors and the turn limit end as a degraded answer with agent wording, never a generic error.

### Shared by both views

- **Stop** works at any point. The running step shows as _Stopped_, and the rest as _Skipped_.
- **Cold starts are explained.** After 5 seconds without a response, the UI says it's waking the server.
- **Failures are told apart.** Only a failed connection marks a question _Not sent_. Rate limits, server errors and interrupted streams each get their own message and a retry.
- **Retry and edit** resend the question and start a fresh step list.
- **Screen readers hear progress** through one polite live region, rather than every component announcing on its own.

An eval explorer for Promptfoo runs comes later (weeks 8–10).

## How the stream works

Both views are the same `Chat` component with a `variant` prop. The variant picks the endpoint, how step events become rows, and the copy.

```mermaid
flowchart LR
  A[Chat<br/>variant rag or agent] -->|streamAsk| B[lib/ask-stream.ts]
  B -->|POST /api/ask/stream<br/>or /api/agent/stream| C[Route handler<br/>lib/proxy-stream.ts]
  C -->|GET + API key| D[FastAPI on Render<br/>/ask/stream or /agent/graph/stream]
  D -->|SSE events| C
  C -->|passes the stream through| B
  B -->|bytes → text → SSE → typed events| A
```

- **The browser never talks to the backends.** Both route handlers are thin wrappers around `proxyStream`, which adds the API key, validates the question, maps failures before the stream starts to HTTP status codes, and passes the event stream through untouched. Its 90-second timeout covers waiting for the first response only. Once events are flowing, the stream isn't cut off.
- **The client is built in layers, each tested on its own:**

| Layer             | File                   | Knows about                                                                                                         |
| ----------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Proxy             | `lib/proxy-stream.ts`  | Server side: question validation, the API key, timeouts, and mapping backend failures to status codes               |
| SSE parser        | `lib/sse-parser.ts`    | The SSE format only: chunk boundaries, `\r\n` split across chunks, comments, multi-line `data:`                     |
| Event interpreter | `lib/stream-events.ts` | The event contract: validates each payload and the type of every optional field, ignores unknown events and fields  |
| Stream client     | `lib/ask-stream.ts`    | Fetch, decoding (including characters split across chunks), aborts, and typed errors: connection, HTTP, interrupted |
| Step mapping      | `lib/rag-steps.ts`     | RAG: a fixed four-step pipeline, shown up front, with labels and readable details                                   |
|                   | `lib/agent-steps.ts`   | Agent: rows created as runs arrive and updated in place by id, with tools folded into the detail                    |
|                   | `lib/steps.ts`         | Both: finishing unfinished rows when a stream ends (running → failed or stopped, pending → skipped)                 |
| Chat              | `components/chat.tsx`  | Message state, retry and edit, announcements, layout                                                                |

**The event contract**, shared by both backends:

| Event    | Data                                                                    | Meaning                                                |
| -------- | ----------------------------------------------------------------------- | ------------------------------------------------------ |
| `step`   | `{ id, status, outcome?, reason?, passages?, agent?, detail?, tools? }` | A step started, completed or failed                    |
| `answer` | `{ question, answer, sources, outcome, reason?, cached? }`              | The final answer: `answered`, `rejected` or `degraded` |
| `done`   | `{ outcome }`                                                           | The only successful ending                             |
| `error`  | `{ code, step }`                                                        | The only failure ending                                |

A stream that ends with neither `done` nor `error` is treated as interrupted. The RAG backend sends codes, never UI text, and all wording lives in the frontend. The agent is the one deliberate exception: its `detail` is the model's own summary of a run, capped at 200 characters, because that's the content of the timeline.

## Repository layout

```
frost-workbench/
├── apps/
│   └── workbench/        Next.js App Router app (deployed to Vercel)
│       ├── app/          Pages (/, /chat, /agent) and the two stream route handlers
│       ├── components/   Chat and app-only components
│       └── lib/          Proxy, SSE parser, event interpreter, stream client, step mapping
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
- **Components so far:** Button, Composer (auto-growing input with Send/Stop and a double-click guard), Message (user and assistant states, retry, edit) and StepList (pending, in progress, completed, passed, rejected, failed, stopped, skipped). StepList serves both the fixed RAG pipeline and the agent's growing timeline.
- **Hooks:** `useControllableState`, so components work both controlled and uncontrolled.
- **Every component ships with** typed props, a Storybook story covering its states, Vitest tests, and state communicated as text, never by colour or icon alone.

## Getting started

Requires Node 22+.

```bash
corepack enable          # makes the pinned pnpm version available
pnpm install
```

If `corepack enable` fails with a permissions error on Windows, run `npm install -g pnpm@10.28.0` instead.

Each view needs its backend. Copy the example env file and fill it in:

```bash
cp apps/workbench/.env.example apps/workbench/.env.local
```

| Variable        | Value                                           |
| --------------- | ----------------------------------------------- |
| `RAG_API_URL`   | The RAG service's base URL                      |
| `RAG_API_KEY`   | The same value as the RAG backend's `API_KEY`   |
| `AGENT_API_URL` | The agent service's base URL                    |
| `AGENT_API_KEY` | The same value as the agent backend's `API_KEY` |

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

- **The stream layers are tested hardest:** feeding the SSE parser one character at a time must give the same result as one chunk, emoji split across byte chunks must decode correctly, a wrongly typed field must be rejected, and each failure must surface as the right error type.
- **Chat tests mock `streamAsk`,** so they test Chat's behaviour for both variants rather than the network. They also check what a screen reader would hear.
- **New tests are checked by breaking the code on purpose** and confirming they fail.
- **The backends have their own checks.** The agent has an orchestration eval that checks routing, decomposition, clean termination and that every completed step was first started.

## Key decisions

- **Verify first, stream progress.** Streaming the answer word by word would show text before the guardrails have run. Showing the steps instead gives the same sense of progress without showing anything unchecked.
- **One contract, two backends.** The agent reuses the RAG event contract, so the parser, stream client, step list and Chat are shared. Only the step mapping differs.
- **Hand-rolled streaming.** The SSE parser and stream client are written from scratch, to learn exactly where streams break.
- **Rule of two.** A component starts in the app and moves into Frost UI once a second view needs it.
- **One announcement channel.** Chat owns a single live region, so screen readers aren't talking over each other.

## Deploying to Vercel

Two Vercel projects from this repo:

| Project   | Root directory   | Framework preset | Build command          | Output directory   |
| --------- | ---------------- | ---------------- | ---------------------- | ------------------ |
| Workbench | `apps/workbench` | Next.js          | default                | default            |
| Storybook | `packages/ui`    | Other            | `pnpm build-storybook` | `storybook-static` |

Set the four variables from [Getting started](#getting-started) in the workbench project's environment variables. Vercel detects pnpm from the lockfile and `packageManager`, and installs the whole workspace even when the root directory is a subfolder.

## Roadmap

1. **Week 1:** foundations: monorepo, tokens, Button, Storybook, CI, deploy ✅
2. **Week 2:** RAG chat: Composer, Message, errors, retry and edit ✅
3. **Week 3:** streamed progress, step list, sources, Stop, cold-start label ✅
4. **Week 4:** agent runs with a live timeline ✅
5. **Week 5:** JSON viewer and code blocks, mocked streams, Playwright happy paths ← _next_
6. **Weeks 6–7:** Frost UI v1: extraction, accessibility audit, docs → **v1 ships**
7. **Weeks 8–10:** eval explorer for Promptfoo runs
