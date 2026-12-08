# scrubline

**Trace review for AI agents.** Follow a run from model inputs and tool calls to its final result. See the context behind each step, mark findings where they occurred, and record a human verdict.

scrubline reads OpenTelemetry traces in the OpenInference format and saves ratings and findings as annotations in [Arize Phoenix](https://github.com/Arize-ai/phoenix). Screenshots and recordings are optional. When available, they appear alongside the matching steps in the trace.

![Replay view with the trace on the left, the video paused as the agent selects an atlas, and the step’s browser state on the right](docs/screenshots/run-replay.png)

*In the library demo, selecting a step also seeks to that point in the recording.*

## Review a run

### Find the run you want to inspect

Filter the run list by outcome and date. The step bars show how long each turn took, with yellow dots for findings. Use the archive to keep runs handy for later.

![Run list with successful, wrong, and aborted outcomes, step bars, and finding counts](docs/screenshots/run-list.png)

### Leave feedback where it happened

Open **Context** to see the messages the model received and the tools it called. Use **Mark** to flag a step or pin a finding to a specific tool call or argument. With browser traces, you can also mark screenshots and browser state. Use **Review** to rate a step and **Rate run** to give the whole run a verdict.

![A saved finding highlights the online availability filter the agent missed in step 3](docs/screenshots/run-finding.png)

## Try the demo

You’ll need Node.js 22.12 or later, pnpm, and Docker with Compose. Run these commands from the repository root.

```sh
docker compose up -d
cp .env.example .env
pnpm install
```

In PowerShell, use `Copy-Item .env.example .env` in place of `cp`. Wait for [Phoenix to start](http://localhost:6006), then load the demo and start scrubline.

```sh
pnpm seed:demo --project scrubline-demo
pnpm dev
```

Open the [demo project](http://localhost:5173/projects/scrubline-demo) and start with the run where the agent saves a digital moon atlas to a reading list. The fictional library demo includes a recording, preloaded findings, and six shorter runs with successful, wrong, and aborted outcomes.

To replace a previously seeded demo, run `pnpm seed:demo --project scrubline-demo --reset`. This deletes and recreates the demo project, including its reviews.

## Connect your agent

1. Set `PHOENIX_URL`, `PHOENIX_API_KEY`, and `PHOENIX_PROJECT_NAME` in `.env`. See [`.env.example`](.env.example).
2. Send your agent’s OpenInference spans to the same Phoenix project. Use one trace per run, one `LLM` span per step, and `TOOL` spans for actions.

See the [span conventions](docs/reference.md#span-conventions) for the trace fields scrubline reads and how to attach optional media.

## Development

Run `pnpm test` for the test suite, `pnpm typecheck` for TypeScript checks, and `pnpm build` to build the UI. After building, `pnpm start` serves the UI and API on port `8787` by default.

See the [technical reference](docs/reference.md) for keyboard shortcuts, configuration, annotation formats, and the API.
