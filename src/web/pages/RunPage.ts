import { ArrowLeft, ArrowRight, ListTree, SearchX } from "lucide-static";
import { html } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { createRef, ref } from "lit/directives/ref.js";
import { styleMap } from "lit/directives/style-map.js";
import { FINDING, STEP_PLAUSIBILITY } from "../../shared/annotations";
import { collectFindings, type Finding } from "../../shared/findings";
import { digestSteps, summarizeRun } from "../../shared/summary";
import type { AnnotationInput, Run, RunAnnotations, Step } from "../../shared/types";
import {
  annotateRunMutation,
  annotateStepMutation,
  annotationsQuery,
  createFindingMutation,
  deleteFindingMutation,
  runQuery,
  runsQuery,
  stepsQuery,
} from "../api";
import { LightElement, watch } from "../elements";
import { shortId } from "../format";
import { locationLabel, translations, valueTitle } from "../i18n";
import { icon } from "../icons";
import { getPanelWidths, setPanelWidths, subscribePreferences } from "../preferences";
import { Mutation, Query } from "../queries";
import { followLink, location, navigate, projectPath, runPath, setSearchParam, subscribeLocation } from "../router";
import { findingsCard } from "../run/Findings";
import type { Draft, MarkingState } from "../run/marking";
import "../run/Player";
import type { Player, PlayerProps } from "../run/Player";
import "../run/ResizeHandle";
import type { ResizeHandleProps } from "../run/ResizeHandle";
import { runHeader } from "../run/RunHeader";
import { stepCard, type StepTab } from "../run/StepCard";
import { stepTimings, timeOrigin } from "../run/timeline";
import { traceTable } from "../run/TraceTable";
import "../shell/AppShell";
import { emptyState, errorState, isTypingTarget, loading } from "../ui";

const EMPTY: RunAnnotations = { run: [], steps: {} };

/** Smallest widths in px a drag may leave: the trace, the step card and the video (or video + step card). */
const PANEL_MIN = { trace: 300, step: 380, main: 400 };
/** Largest share of the grid each side panel may take in the three-column layout (see run.css). */
const PANEL_CAP = { trace: 0.38, step: 0.45 };

interface RunRoute {
  project: string;
  traceId: string;
}

@customElement("scrub-run-page")
class RunPage extends LightElement {
  @property({ attribute: false }) props!: RunRoute;
  private readonly run = new Query(this, () => runQuery(this.props.project, this.props.traceId));
  private readonly steps = new Query(this, () => stepsQuery(this.props.project, this.props.traceId));
  private readonly annotations = new Query(this, () => annotationsQuery(this.props.project, this.props.traceId, this.steps.result.data));
  private readonly runs = new Query(this, () => runsQuery(this.props.project));

  protected override render() {
    const { project, traceId } = this.props;
    const run = this.run.result;
    const steps = this.steps.result;
    const annotations = this.annotations.result;
    const runs = this.runs.result;
    const t = translations();

    // Older and newer run, by start time.
    const position = runs.data?.findIndex((r) => r.traceId === traceId) ?? -1;
    const older = position >= 0 ? runs.data![position + 1] : undefined;
    const newer = position > 0 ? runs.data![position - 1] : undefined;

    const breadcrumb = html`
      <a href=${projectPath(project)} @click=${followLink}>${project}</a>
      <span class="breadcrumb__sep">/</span>
      <a href=${projectPath(project)} @click=${followLink}>${t.shell.runs}</a>
      <span class="breadcrumb__sep">/</span>
      <span class="breadcrumb__current mono">${shortId(traceId)}</span>
    `;
    const actions = html`
      <button type="button" class="btn btn--sm" ?disabled=${!older} @click=${() => older && navigate(runPath(project, older.traceId))}>
        ${icon(ArrowLeft)} ${t.run.previous}
      </button>
      <button type="button" class="btn btn--sm" ?disabled=${!newer} @click=${() => newer && navigate(runPath(project, newer.traceId))}>
        ${t.run.next} ${icon(ArrowRight)}
      </button>
    `;

    const backToRuns = html`<a href=${projectPath(project)} @click=${followLink} class="btn"> ${icon(ArrowLeft)} ${t.run.backToRuns} </a>`;

    let body;
    if (run.error || steps.error) {
      const error = run.error ?? steps.error!;
      const notFound = error.message.includes("not found");
      body = errorState({
        fill: "main",
        icon: notFound ? SearchX : undefined,
        title: notFound ? t.run.notFound : t.run.loadFailed,
        message: error.message,
        children: html`
          ${backToRuns}
          ${
            !notFound
              ? html`<button
                  type="button"
                  class="btn"
                  @click=${() => {
                    void run.refetch();
                    void steps.refetch();
                  }}
                >
                  ${t.common.retry}
                </button>`
              : null
          }
        `,
      });
    } else if (!run.data || !steps.data) {
      body = loading({ fill: "main", label: t.run.loading });
    } else if (steps.data.length === 0) {
      body = emptyState({
        fill: "main",
        icon: ListTree,
        title: t.run.noSteps,
        description: t.run.noStepsDetail,
        children: html` ${backToRuns} `,
      });
    } else {
      body = html`<scrub-run-view
        .props=${{ project, traceId, run: run.data, steps: steps.data, annotations: annotations.data }}
      ></scrub-run-view>`;
    }

    return html`<scrub-app-shell .props=${{ project, breadcrumb, actions, children: html` ${body} ` }}></scrub-app-shell>`;
  }
}

interface RunViewProps extends RunRoute {
  run: Run;
  steps: Step[];
  annotations: RunAnnotations | undefined;
}

function prepareRun(run: Run, steps: Step[], data: RunAnnotations) {
  const summary = summarizeRun(run, digestSteps(steps), data);
  const findings = collectFindings(steps, data);
  const byStep = new Map<number, Finding[]>();
  for (const finding of findings) {
    const group = byStep.get(finding.stepIndex);
    if (group) group.push(finding);
    else byStep.set(finding.stepIndex, [finding]);
  }
  return {
    summary,
    findings,
    byStep,
    timings: stepTimings(steps, timeOrigin(run)),
    findingCounts: new Map([...byStep].map(([index, rows]) => [index, rows.length])),
    marked: new Set(byStep.keys()),
    ratings: new Map(summary.steps.flatMap((step) => (step.rating ? [[step.spanId, step.rating] as const] : []))),
  };
}

@customElement("scrub-run-view")
class RunView extends LightElement {
  @property({ attribute: false }) props!: RunViewProps;
  @state() private tab: StepTab = "context";
  @state() private markingActive = false;
  @state() private hot: string | null = null;
  @state() private draft: Draft | null = null;
  @query("scrub-player") private player!: Player | null;

  private readonly grid = createRef<HTMLDivElement>();
  private readonly side = createRef<HTMLDivElement>();
  private readonly stepColumn = createRef<HTMLDivElement>();
  private readonly annotateStep = new Mutation(this, () => annotateStepMutation(this.props.project, this.props.traceId));
  private readonly annotateRun = new Mutation(this, () => annotateRunMutation(this.props.project, this.props.traceId));
  private readonly createFinding = new Mutation(this, () => createFindingMutation(this.props.project, this.props.traceId));
  private readonly deleteFinding = new Mutation(this, () => deleteFindingMutation(this.props.project, this.props.traceId));
  private prepared?: { run: Run; steps: Step[]; data: RunAnnotations; view: ReturnType<typeof prepareRun> };

  constructor() {
    super();
    watch(this, subscribeLocation);
    watch(this, subscribePreferences);
  }

  override connectedCallback() {
    super.connectedCallback();
    window.addEventListener("keydown", this.onKey);
  }

  override disconnectedCallback() {
    window.removeEventListener("keydown", this.onKey);
    super.disconnectedCallback();
  }

  private get selected() {
    const requested = Number(location().searchParams.get("step"));
    return Number.isInteger(requested) && requested >= 1 && requested <= this.props.steps.length ? requested : 1;
  }

  private readonly selectStep = (index: number) => {
    const selected = Math.min(Math.max(1, index), this.props.steps.length);
    setSearchParam("step", String(selected), "1");
  };

  private readonly toggleMarking = () => {
    this.markingActive = !this.markingActive;
    if (this.markingActive) this.tab = "context";
    this.draft = null;
  };

  private readonly reveal = (finding: Finding) => {
    this.selectStep(finding.stepIndex);
    this.tab = "context";
    this.hot = finding.id;
    requestAnimationFrame(() => {
      this.querySelector(`[data-finding="${CSS.escape(finding.id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTypingTarget(event.target) || this.draft) return;
    const selected = this.selected;
    const value = STEP_PLAUSIBILITY.values[Number(event.key) - 1];
    if (["ArrowUp", "ArrowLeft", "k"].includes(event.key)) this.selectStep(selected - 1);
    else if (["ArrowDown", "ArrowRight", "j"].includes(event.key)) this.selectStep(selected + 1);
    else if (event.key === " ") this.player?.toggle();
    else if (event.key === "r") this.player?.replay();
    else if (event.key === "m") this.toggleMarking();
    else if (event.key === "Escape" && this.markingActive) this.toggleMarking();
    else if (value)
      this.annotateStep.mutate({
        spanId: this.props.steps[selected - 1]!.spanId,
        input: { name: STEP_PLAUSIBILITY.name, label: value.label, score: value.score, explanation: null },
      });
    else return;
    event.preventDefault();
  };

  private maxWidth(panel: "trace" | "step") {
    const el = this.grid.value;
    if (!el) return Infinity;
    // Resolved track sizes: [side, gutter, main] or [side, gutter, player, gutter, step].
    const tracks = getComputedStyle(el).gridTemplateColumns.split(" ").map(parseFloat);
    const total = tracks.reduce((a, b) => a + b, 0);
    const gutters = (tracks[1] ?? 0) + (tracks.length === 5 ? (tracks[3] ?? 0) : 0);
    const other = tracks.length === 5 ? (panel === "trace" ? tracks[4]! : tracks[0]!) : 0;
    const cap = tracks.length === 5 ? PANEL_CAP[panel] * total : Infinity;
    return Math.min(cap, total - gutters - other - PANEL_MIN.main);
  }

  private resizeHandle(panel: "trace" | "step", label: string) {
    const variable = `--${panel}-width`;
    const props: ResizeHandleProps = {
      label,
      className: `resize-handle--${panel}`,
      panel: panel === "trace" ? this.side : this.stepColumn,
      edge: panel === "trace" ? "end" : "start",
      min: PANEL_MIN[panel],
      max: () => this.maxWidth(panel),
      onPreview: (width: number) => this.grid.value?.style.setProperty(variable, `${width}px`),
      onCommit: (width: number | null) => {
        if (width === null) this.grid.value?.style.removeProperty(variable);
        else this.grid.value?.style.setProperty(variable, `${width}px`);
        setPanelWidths({ ...getPanelWidths(), [panel]: width ?? undefined });
      },
    };
    return html`<scrub-resize-handle .props=${props}></scrub-resize-handle>`;
  }

  protected override render() {
    const { run, steps, annotations } = this.props;
    const data = annotations ?? EMPTY;
    if (this.prepared?.run !== run || this.prepared.steps !== steps || this.prepared.data !== data) {
      this.prepared = { run, steps, data, view: prepareRun(run, steps, data) };
    }
    const { summary, findings, timings, byStep, findingCounts, marked, ratings } = this.prepared.view;
    const t = translations();
    const selected = this.selected;
    const step = steps[selected - 1]!;
    const draft = this.draft;
    const marking: MarkingState = {
      active: this.markingActive,
      hot: this.hot,
      draft,
      byStep,
      start: (next) => (this.draft = next),
      reveal: this.reveal,
    };
    const panels = getPanelWidths();
    const panelStyle = {
      "--trace-width": panels.trace ? `${panels.trace}px` : undefined,
      "--step-width": panels.step ? `${panels.step}px` : undefined,
    };
    const error =
      this.annotateStep.result.error ?? this.annotateRun.result.error ?? this.createFinding.result.error ?? this.deleteFinding.result.error;
    return html`
      <div class="run-page">
        ${runHeader({ summary, runAnnotations: data.run, onRate: (input) => this.annotateRun.mutate(input) })}
        <div class="run-grid" ${ref(this.grid)} style=${styleMap(panelStyle)}>
          <div class="run-grid__side" ${ref(this.side)}>
            ${traceTable({ run, steps, selected, ratings, findingCounts, onSelect: this.selectStep })}
            ${findingsCard({
              findings,
              marking,
              onToggleMarking: this.toggleMarking,
              onHover: (id) => (this.hot = id),
              onDelete: (finding) => {
                const category = valueTitle(t, FINDING.name, finding.category) ?? finding.category;
                if (window.confirm(t.findings.confirmDelete(finding.number, category))) this.deleteFinding.mutate(finding.id);
              },
            })}
          </div>
          ${this.resizeHandle("trace", t.run.traceWidth)}
          <div class="run-grid__player">
            <scrub-player
              .props=${{ run, steps, timings, selected, marked, onSelect: this.selectStep } satisfies PlayerProps}
            ></scrub-player>
          </div>
          ${this.resizeHandle("step", t.run.stepWidth)}
          <div class="run-grid__step" ${ref(this.stepColumn)}>
            ${stepCard({
              step,
              steps,
              timings,
              annotations: data.steps[step.spanId] ?? [],
              marking,
              tab: this.tab,
              onTab: (tab) => (this.tab = tab),
              onToggleMarking: this.toggleMarking,
              onSelectStep: this.selectStep,
              onRate: (input: AnnotationInput) => this.annotateStep.mutate({ spanId: step.spanId, input }),
            })}
          </div>
        </div>
      </div>
      ${
        draft
          ? keyed(
              draft,
              html`<scrub-finding-form
                .props=${{
                  draft,
                  label: locationLabel(t, draft.stepIndex, draft.location),
                  saving: this.createFinding.result.isPending,
                  onCancel: () => (this.draft = null),
                  onSave: (category: string, explanation: string) => {
                    this.createFinding.mutate({
                      spanId: draft.spanId,
                      input: { category, explanation: explanation || null, location: draft.location },
                    });
                    this.draft = null;
                  },
                }}
              ></scrub-finding-form>`,
            )
          : null
      }
      ${error ? html`<div class="toast" role="alert">${t.common.saveFailed(error.message)}</div>` : null}
    `;
  }
}
