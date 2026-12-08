# scrubline reference

[Back to the README](../README.md)

## The UI

The interface is in English by default and also available in German (*Settings → Language*). Run content (tasks, thoughts, page text) is shown as recorded.

**Runs** (`/projects/:project`): runs grouped by day, filterable by outcome (All / Success / Failed) and time range (24 h / 7 days / 30 days). Each row shows the last screenshot, the outcome, one bar segment per step (sized by duration, findings as dots, a failed ending in red), the trace id with an "archived" tag, duration, step count, human verdict ("open" once someone started reviewing) and the number of findings. Hovering a row swaps its time for an archive button.

**Archive** (`/projects/:project/archive`): only the archived runs, of any age. Archived runs stay in the run list too; archiving marks a run as worth keeping, it does not hide it. Taking a run out of the archive removes it from this list right away.

**Run page** (`/projects/:project/runs/:traceId?step=4`):

- **Header:** outcome, title, "Rate run" (task completed, overall impression, comment), duration, steps, tokens and start time. Archiving happens in the run list.
- **Trace:** the waterfall of run → steps (LLM) → actions (tools), with each step's rating and finding count. Click a row to select the step.
- **Player:** the screencast with the page URL, a ring and tooltip on the element the current action targets, and a timeline with one segment per step. Drag the playhead (or anywhere on the timeline) to scrub; a bubble shows time and step, and the step selection follows. Playback pauses while scrubbing and resumes afterwards. Runs without a video show the step's screenshot instead.
- **Step card:** model and action time, tokens, and three tabs. *Context* shows everything the agent saw in this step, grouped per earlier step: screenshot (with the action target), browser state, and the answer with its tool calls. *Review* holds the plausibility rating and comment. *Attributes* lists the raw span attributes.
- **Layout:** three columns (trace | player | step card) from 1360 px of page width, two (trace | player above step card) from 900 px, one below. Collapsing the sidebar counts. The trace and step columns can be resized by dragging the gutter next to them, or with the arrow keys once it is focused; double-click resets. Widths are kept per browser.
- **Findings:** in marking mode, drag a rectangle on a screenshot, drag over lines of a state message, or click a thought, a tool call or one of its parameters, pick a category and add a comment. Findings are numbered and highlighted in place; hovering one in the list highlights it in the context.

**Settings** (`/projects/:project/settings`, bottom of the sidebar): language (English / Deutsch) and theme (System / Light / Dark), run view (column widths, collapsed sidebar), all keyboard shortcuts, and the connection status. A changed setting shows a reset button next to its name. Everything here is stored per browser.

| Key | Action |
| --- | --- |
| `↑` `↓` (or `←` `→`, `j` `k`) | previous / next step |
| `Space` | play / pause |
| `←` `→` (timeline focused) | 1 s back / forward (`Shift`: 5 s); `Home` / `End` jump to start / end |
| `r` | replay the current step |
| `m` | marking mode on / off |
| `1` `2` `3` | rate the step plausible / questionable / implausible |
| `Esc` | close the marking form, then leave marking mode |

### Outcome

| Badge | Rule |
| --- | --- |
| Aborted | the root span has status ERROR, or the agent never called `done` with `success: true` |
| Wrong | the agent claims success, but the human verdict (`run_task_completed` below 0.75) disagrees |
| Success | everything else |

The logic lives in `src/shared/summary.ts` and is shared by the server (run list) and the browser (run page).

## Span conventions

A run is one trace. Screenshots, recordings, page URLs, and action targets are optional. When attaching media, store it separately and reference it by URL in the span. Use `http(s)://` URLs, or `s3://` / `gs://` URLs that the server signs (see *Configuration*).

| What | Span | Attributes scrubline reads |
| --- | --- | --- |
| Run | root span, `openinference.span.kind = AGENT` | `input.value` (task), `output.value` (result), `metadata` (JSON; `title` is the run's title in the list and on the run page; other keys are not shown), `session.id`, **`scrubline.video_url`**, **`scrubline.video_start`** (ISO time of the first video frame). Encode the video with a short keyframe interval (e.g. ffmpeg `-g` at half the frame rate) so scrubbing stays smooth. |
| Step | one `LLM` span per pass through the agent loop | `llm.input_messages.*` (system prompt, full history, screenshots as `message_content.image.image.url`), `llm.output_messages.*` (reasoning, text, `tool_calls`), `llm.model_name`, `llm.token_count.*`, **`scrubline.page_url`** |
| Action | one `TOOL` span per tool call, ideally a child of its step | `tool.name`, `tool_call.id` (pairs it with the model's tool call), `tool_call.function.arguments` or `input.value`, `output.value`, **`scrubline.target.x`** / **`.y`** (where it acted, 0–1 of the viewport), **`scrubline.target.label`** (e.g. "Online verfügbar") |

How spans are read:

- Steps are the outermost LLM spans, ordered by start time. LLM calls made inside a tool or nested inside another LLM span do not count as steps.
- A tool span belongs to the step that is its ancestor. If it is a sibling instead (common with auto-instrumentors), it belongs to the latest step that started before it.
- Agents that return actions as JSON text instead of tool calls (Browser Use style: `{"action": [{"click": {"index": 3}}]}`) work too.
- Without `scrubline.page_url`, the URL comes from an `Aktuelle URL:` / `Current URL:` line in the step's last user message.
- To align context with the trace, record one user message per step with its input or state, followed by the agent's response. For browser state, start the message with a URL line. The context view counts its `[n]` lines and "… N weitere" as interactive elements.

## Architecture

```
Agent app ──OTLP spans──▶ Phoenix ◀──REST── scrubline server (adapter) ◀──/api── browser
        └──screenshots, video──▶ bucket ◀── signed URLs ─┘
```

```
src/shared/                domain types, annotation definitions, markings, run outcome, step math
src/server/adapter.ts      TraceAdapter interface: the only thing the HTTP API talks to
src/server/phoenix/        Phoenix REST client and adapter (pinned to and tested against 22.1)
src/server/openinference/  flat OpenInference attributes → runs, steps, messages, actions
src/server/app.ts          HTTP API (Hono)
src/server/media.ts        media URL signing
src/web/                   Lit components and TanStack Query Core data binding
src/web/styles/            design tokens (tokens.css) and component styles
src/web/shell/             sidebar, project switcher, connection status
src/web/pages/             run list, run page and settings
src/web/run/               player, trace, step card, context view, markings
scripts/                   demo seeding and demo media rendering
demo/                      demo runs and their rendered screenshots / video
```

The UI calls the scrubline API. The server-side adapter uses the Phoenix API key to read traces and save annotations.

| HTTP API | Adapter method | Phoenix endpoint |
| --- | --- | --- |
| `GET /api/health` | `health` | `GET /arize_phoenix_version` |
| `GET /api/projects` | `listProjects` | `GET /v1/projects` |
| `GET /api/projects/:p/runs` | `listRuns` | `GET /v1/projects/{p}/spans?parent_id=null` |
| `GET /api/projects/:p/run-summaries?since=…` | `listRunSummaries` | root spans, then all spans of new traces (cached per trace), span and trace annotations |
| `GET /api/projects/:p/run-summaries?archived=1` | `listRunSummaries` | `GET /v1/projects/{p}/trace_annotations?identifier=scrubline-archive`, then the root spans of the archived traces |
| `GET /api/projects/:p/runs/:trace` | `getRun` | `GET /v1/projects/{p}/spans?trace_id=…&parent_id=null` |
| `GET /api/projects/:p/runs/:trace/steps` | `getSteps` | `GET /v1/projects/{p}/spans?trace_id=…&sort=start_time` (paginated) |
| `GET /api/projects/:p/runs/:trace/annotations?spanIds=…` | `getAnnotations` | `GET /v1/projects/{p}/span_annotations`, `…/trace_annotations` |
| `PUT /api/steps/:span/annotations/:name` | `annotateStep` | `POST /v1/span_annotations?sync=true` |
| `PUT /api/runs/:trace/annotations/:name` | `annotateRun` | `POST /v1/trace_annotations?sync=true` |
| `PUT /api/runs/:trace/archive` `{ "archived": true }` | `setArchived` | `POST /v1/trace_annotations?sync=true` |
| `POST /api/steps/:span/findings` | `createFinding` | `POST /v1/span_annotations?sync=true` |
| `DELETE /api/projects/:p/findings/:id` | `deleteFinding` | `DELETE /v1/projects/{p}/span_annotations?name=finding&identifier=…` |
| `GET /api/media?url=…` | media resolver | 302 to a signed bucket URL |

## Annotations

Names are fixed and registered as Phoenix annotation configs at server start, so values stay comparable across runs and exports (`src/shared/annotations.ts`).

| Name | Level | Labels (score) |
| --- | --- | --- |
| `step_plausibility` | step (span annotation on the LLM span) | plausible (1), questionable (0.5), implausible (0) |
| `finding` | step | element_missed, unnecessary_step, unclear_context, wrong_action, wrong_assumption, other (no score) |
| `run_task_completed` | run (trace annotation) | yes (1), partially (0.5), no (0) |
| `run_impression` | run; its explanation holds the run comment | good (1), mixed (0.5), poor (0) |
| `run_archived` | run; always identifier `scrubline-archive`, set through the archive endpoint | archived (1), active (0) |

Ratings are written with `annotator_kind = HUMAN` and one verdict per name and target, so a later save overwrites the earlier one. Taking a run out of the archive overwrites `run_archived` with `active` instead of deleting it, because Phoenix deletes trace annotations only by name or identifier, not per trace; the fixed identifier lets the archive be listed with a single query. Archiving does not count as a review (the run stays "–" under *Mensch*). Each marking (`finding`) gets its own `identifier`, its category as label, the comment as explanation and its location in `metadata.location`, relative to the step it is attached to:

```json
{ "kind": "screenshot", "imageUrl": "…/step-03.png", "rect": { "x": 0.84, "y": 0.16, "w": 0.14, "h": 0.06 } }
{ "kind": "state", "lines": [6, 11] }
{ "kind": "thought" }
{ "kind": "tool_call", "callIndex": 0, "name": "scroll", "toolCallId": "toolu_…", "param": "amount" }
{ "kind": "step" }
```

Automated evaluations (for example an LLM judge writing `task_success`, as the demo seed does) stay in Phoenix, but scrubline neither shows them nor uses them for the outcome at the moment. Spans reach Phoenix asynchronously, so a write that gets "span does not exist" is retried for about 3.5 s.

## Design tokens

`src/web/styles/tokens.css` has three layers: primitives (`--p-*`, the raw palette), semantic tokens (surfaces, text, borders, outcomes, markings, span kinds, timelines) and scales (spacing, radius, type, motion). Components use only semantic tokens and scales. Dark is the default; the light theme redefines the semantic layer only. The theme (System / Light / Dark) is set under *Settings* and kept in `localStorage`.

UI texts live in `src/web/i18n.ts`: an English catalog (the default) and a German one of the same shape, so a missing translation is a type error. Number and date formatting follows the chosen language (`src/web/format.ts`). Annotation labels stay English slugs in Phoenix; only their titles are translated.

## Configuration

See `.env.example`.

| Variable | Default | |
| --- | --- | --- |
| `PHOENIX_URL` | `http://localhost:6006` | |
| `PHOENIX_API_KEY` | – | Phoenix 22 enables auth by default. Use a system API key; locally, the compose file's admin secret works. |
| `PHOENIX_PROJECT_NAME` | `default` | project opened on `/` |
| `PORT` | `8787` | |
| `MEDIA_S3_*` | – | endpoint, region, access key, secret, path style, URL TTL. Needed only for `s3://` / `gs://` media. Any S3-compatible store works: AWS, MinIO, SeaweedFS, or GCS through its S3 interoperability API with HMAC keys. |

## Updating the demo

The demo contains fictional library runs in [`demo/run.json`](../demo/run.json) and [`demo/more-runs.json`](../demo/more-runs.json). The renderer creates the screenshots, screencast, and timing data from the main run and the pages defined in [`scripts/make_demo_media.py`](../scripts/make_demo_media.py). After editing the fixtures or pages, regenerate the media and reseed the local demo project.

```sh
uv run --no-project --with pillow python scripts/make_demo_media.py   # needs ffmpeg
pnpm seed:demo --project scrubline-demo --reset
```
