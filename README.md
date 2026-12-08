# scrubline

**Session replay for browser agents.** See what the agent saw, which action it took, and what happened next. Replay the browser recording alongside the trace, then mark the exact spot that needs a closer look.

scrubline reads OpenTelemetry traces in the OpenInference format from [Arize Phoenix](https://github.com/Arize-ai/phoenix). Step ratings, findings, and run verdicts are saved back to Phoenix as annotations.

![Replay view with the trace on the left, the video paused as the agent selects an atlas, and the step’s browser state on the right](docs/screenshots/run-replay.png)

*Click a step in the trace or drag the video timeline to jump to that point in the run.*

## Review a run

### Find the run you want to inspect

Filter the run list by outcome and date. The step bars show how long each turn took, with yellow dots for findings. Use the archive to keep runs handy for later.

![Run list with successful, wrong, and aborted outcomes, step bars, and finding counts](docs/screenshots/run-list.png)

### Leave feedback where it happened

Open **Context** to inspect the screenshots, browser state, and tool calls the model worked with. Use **Mark** to pin a finding to a screenshot region, a line of browser state, or an agent response. Use **Review** to rate a step and **Rate run** to give the whole run a verdict.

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
3. Include screenshot and video URLs in the trace. Follow the [span conventions](docs/reference.md#span-conventions) to attach media and sync the video to the trace.

## Development

Run `pnpm test` for the test suite, `pnpm typecheck` for TypeScript checks, and `pnpm build` to build the UI. After building, `pnpm start` serves the UI and API on port `8787` by default.

See the [technical reference](docs/reference.md) for keyboard shortcuts, configuration, annotation formats, and the API.
