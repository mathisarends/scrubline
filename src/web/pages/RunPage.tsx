import { ArrowLeft, ArrowRight, ListTree, SearchX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { FINDING, STEP_PLAUSIBILITY } from "../../shared/annotations";
import { collectFindings, type Finding } from "../../shared/findings";
import { digestSteps, summarizeRun } from "../../shared/summary";
import type { AnnotationInput, RunAnnotations } from "../../shared/types";
import { useAnnotateRun, useAnnotateStep, useAnnotations, useCreateFinding, useDeleteFinding, useRun, useRuns, useSteps } from "../api";
import { shortId } from "../format";
import { locationLabel, useT, valueTitle } from "../i18n";
import { usePanelWidths } from "../preferences";
import { Link, navigate, useLocation } from "../router";
import { FindingForm, FindingsCard } from "../run/Findings";
import { MarkingContext, type Draft, type MarkingState } from "../run/marking";
import { Player, type PlayerHandle } from "../run/Player";
import { ResizeHandle } from "../run/ResizeHandle";
import { RunHeader } from "../run/RunHeader";
import { StepCard, type StepTab } from "../run/StepCard";
import { stepTimings, timeOrigin } from "../run/timeline";
import { TraceTable } from "../run/TraceTable";
import { AppShell, projectPath } from "../shell/AppShell";
import { EmptyState, ErrorState, isTypingTarget, Loading } from "../ui";
import { runPath } from "./RunListPage";

const EMPTY: RunAnnotations = { run: [], steps: {} };

/** Smallest widths in px a drag may leave: the trace, the step card and the video (or video + step card). */
const PANEL_MIN = { trace: 300, step: 380, main: 400 };
/** Largest share of the grid each side panel may take in the three-column layout (see run.css). */
const PANEL_CAP = { trace: 0.38, step: 0.45 };

export function RunPage({ project, traceId }: { project: string; traceId: string }) {
  const run = useRun(project, traceId);
  const steps = useSteps(project, traceId);
  const annotations = useAnnotations(project, traceId, steps.data);
  const runs = useRuns(project);
  const t = useT();

  // Older and newer run, by start time.
  const position = runs.data?.findIndex((r) => r.traceId === traceId) ?? -1;
  const older = position >= 0 ? runs.data![position + 1] : undefined;
  const newer = position > 0 ? runs.data![position - 1] : undefined;

  const breadcrumb = (
    <>
      <Link to={projectPath(project)}>{project}</Link>
      <span className="breadcrumb__sep">/</span>
      <Link to={projectPath(project)}>{t.shell.runs}</Link>
      <span className="breadcrumb__sep">/</span>
      <span className="breadcrumb__current mono">{shortId(traceId)}</span>
    </>
  );
  const actions = (
    <>
      <button type="button" className="btn btn--sm" disabled={!older} onClick={() => older && navigate(runPath(project, older.traceId))}>
        <ArrowLeft aria-hidden /> {t.run.previous}
      </button>
      <button type="button" className="btn btn--sm" disabled={!newer} onClick={() => newer && navigate(runPath(project, newer.traceId))}>
        {t.run.next} <ArrowRight aria-hidden />
      </button>
    </>
  );

  const backToRuns = (
    <Link to={projectPath(project)} className="btn">
      <ArrowLeft aria-hidden /> {t.run.backToRuns}
    </Link>
  );

  let body;
  if (run.error || steps.error) {
    const error = run.error ?? steps.error!;
    const notFound = error.message.includes("not found");
    body = (
      <ErrorState fill="main" icon={notFound ? SearchX : undefined} title={notFound ? t.run.notFound : t.run.loadFailed} message={error.message}>
        {backToRuns}
        {!notFound && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              void run.refetch();
              void steps.refetch();
            }}
          >
            {t.common.retry}
          </button>
        )}
      </ErrorState>
    );
  } else if (!run.data || !steps.data) {
    body = <Loading fill="main" label={t.run.loading} />;
  } else if (steps.data.length === 0) {
    body = (
      <EmptyState fill="main" icon={ListTree} title={t.run.noSteps} description={t.run.noStepsDetail}>
        {backToRuns}
      </EmptyState>
    );
  } else {
    body = <RunView key={traceId} project={project} traceId={traceId} run={run.data} steps={steps.data} annotations={annotations.data} />;
  }

  return (
    <AppShell project={project} breadcrumb={breadcrumb} actions={actions}>
      {body}
    </AppShell>
  );
}

type RunViewProps = {
  project: string;
  traceId: string;
  run: NonNullable<ReturnType<typeof useRun>["data"]>;
  steps: NonNullable<ReturnType<typeof useSteps>["data"]>;
  annotations: RunAnnotations | undefined;
};

function RunView({ project, traceId, run, steps, annotations }: RunViewProps) {
  const { pathname, search } = useLocation();
  const t = useT();
  const requested = Number(search.get("step"));
  const selected = Number.isInteger(requested) && requested >= 1 && requested <= steps.length ? requested : 1;
  const step = steps[selected - 1]!;

  const [tab, setTab] = useState<StepTab>("context");
  const [markingActive, setMarkingActive] = useState(false);
  const [hot, setHot] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const player = useRef<PlayerHandle>(null);

  const annotateStep = useAnnotateStep(project, traceId);
  const annotateRun = useAnnotateRun(project, traceId);
  const createFinding = useCreateFinding(project, traceId);
  const deleteFinding = useDeleteFinding(project, traceId);

  const data = annotations ?? EMPTY;
  const summary = useMemo(() => summarizeRun(run, digestSteps(steps), data), [run, steps, data]);
  const findings = useMemo(() => collectFindings(steps, data), [steps, data]);
  const timings = useMemo(() => stepTimings(steps, timeOrigin(run)), [steps, run]);

  const byStep = useMemo(() => {
    const map = new Map<number, Finding[]>();
    for (const f of findings) map.set(f.stepIndex, [...(map.get(f.stepIndex) ?? []), f]);
    return map;
  }, [findings]);
  const findingCounts = useMemo(() => new Map([...byStep].map(([k, v]) => [k, v.length])), [byStep]);
  const marked = useMemo(() => new Set(byStep.keys()), [byStep]);

  // Panel widths: dragged values are kept per viewer; CSS supplies the defaults
  // and decides between one, two and three columns (container queries in run.css).
  const grid = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const stepColumn = useRef<HTMLDivElement>(null);
  const [panels, setPanels] = usePanelWidths();
  const panelStyle = {
    "--trace-width": panels.trace ? `${panels.trace}px` : undefined,
    "--step-width": panels.step ? `${panels.step}px` : undefined,
  } as CSSProperties;
  const maxWidth = (panel: "trace" | "step") => {
    const el = grid.current;
    if (!el) return Infinity;
    // Resolved track sizes: [side, gutter, main] or [side, gutter, player, gutter, step].
    const tracks = getComputedStyle(el).gridTemplateColumns.split(" ").map(parseFloat);
    const total = tracks.reduce((a, b) => a + b, 0);
    const gutters = (tracks[1] ?? 0) + (tracks.length === 5 ? (tracks[3] ?? 0) : 0);
    const other = tracks.length === 5 ? (panel === "trace" ? tracks[4]! : tracks[0]!) : 0;
    // Same caps as in run.css, so a drag never pushes past what CSS allows.
    const cap = tracks.length === 5 ? PANEL_CAP[panel] * total : Infinity;
    return Math.min(cap, total - gutters - other - PANEL_MIN.main);
  };
  const ratings = useMemo(() => new Map(summary.steps.flatMap((s) => (s.rating ? [[s.spanId, s.rating] as const] : []))), [summary.steps]);

  const select = useCallback(
    (index: number) => {
      const next = new URLSearchParams(search);
      if (index === 1) next.delete("step");
      else next.set("step", String(index));
      const query = next.toString();
      navigate(`${pathname}${query ? `?${query}` : ""}`, { replace: true });
    },
    [pathname, search],
  );
  const selectStep = useCallback((index: number) => select(Math.min(Math.max(1, index), steps.length)), [select, steps.length]);
  const onPlayerSelect = useCallback((index: number) => selectStep(index), [selectStep]);

  const toggleMarking = useCallback(() => {
    setMarkingActive((active) => {
      if (!active) setTab("context");
      return !active;
    });
    setDraft(null);
  }, []);

  const rateStep = useCallback((input: AnnotationInput) => annotateStep.mutate({ spanId: step.spanId, input }), [annotateStep, step.spanId]);

  const reveal = useCallback(
    (finding: Finding) => {
      // Markings sit in the context of the step they belong to (see shared/findings).
      selectStep(finding.stepIndex);
      setTab("context");
      setHot(finding.id);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          document.querySelector(`[data-finding="${CSS.escape(finding.id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }),
      );
    },
    [selectStep],
  );

  const marking: MarkingState = useMemo(
    () => ({ active: markingActive, hot, draft, byStep, start: setDraft, reveal }),
    [markingActive, hot, draft, byStep, reveal],
  );

  // Keyboard: steps, playback, marking, rating.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTypingTarget(e.target) || draft) return;
      const value = STEP_PLAUSIBILITY.values[Number(e.key) - 1];
      if (["ArrowUp", "ArrowLeft", "k"].includes(e.key)) selectStep(selected - 1);
      else if (["ArrowDown", "ArrowRight", "j"].includes(e.key)) selectStep(selected + 1);
      else if (e.key === " ") player.current?.toggle();
      else if (e.key === "r") player.current?.replay();
      else if (e.key === "m") toggleMarking();
      else if (e.key === "Escape" && markingActive) toggleMarking();
      else if (value) rateStep({ name: STEP_PLAUSIBILITY.name, label: value.label, score: value.score, explanation: null });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, selectStep, toggleMarking, markingActive, rateStep, draft]);

  const stepAnnotations = data.steps[step.spanId] ?? [];
  const draftLabel = draft ? locationLabel(t, draft.stepIndex, draft.location) : "";

  return (
    <MarkingContext.Provider value={marking}>
      <div className="run-page">
        <RunHeader summary={summary} runAnnotations={data.run} onRate={(input) => annotateRun.mutate(input)} />
        <div className="run-grid" ref={grid} style={panelStyle}>
          <div className="run-grid__side" ref={side}>
            <TraceTable run={run} steps={steps} selected={selected} ratings={ratings} findingCounts={findingCounts} onSelect={selectStep} />
            <FindingsCard
              findings={findings}
              onToggleMarking={toggleMarking}
              onHover={setHot}
              onDelete={(f) => {
                if (window.confirm(t.findings.confirmDelete(f.number, valueTitle(t, FINDING.name, f.category) ?? f.category))) deleteFinding.mutate(f.id);
              }}
            />
          </div>
          <ResizeHandle
            label={t.run.traceWidth}
            className="resize-handle--trace"
            panel={side}
            edge="end"
            min={PANEL_MIN.trace}
            max={() => maxWidth("trace")}
            onPreview={(w) => grid.current?.style.setProperty("--trace-width", `${w}px`)}
            onCommit={(w) => setPanels({ ...panels, trace: w ?? undefined })}
          />
          <div className="run-grid__player">
            <Player run={run} steps={steps} selected={selected} marked={marked} onSelect={onPlayerSelect} handle={player} />
          </div>
          <ResizeHandle
            label={t.run.stepWidth}
            className="resize-handle--step"
            panel={stepColumn}
            edge="start"
            min={PANEL_MIN.step}
            max={() => maxWidth("step")}
            onPreview={(w) => grid.current?.style.setProperty("--step-width", `${w}px`)}
            onCommit={(w) => setPanels({ ...panels, step: w ?? undefined })}
          />
          <div className="run-grid__step" ref={stepColumn}>
            <StepCard
              step={step}
              steps={steps}
              timings={timings}
              annotations={stepAnnotations}
              tab={tab}
              onTab={setTab}
              onToggleMarking={toggleMarking}
              onSelectStep={selectStep}
              onRate={rateStep}
            />
          </div>
        </div>
      </div>
      {draft && (
        <FindingForm
          key={`${draft.anchor.x}:${draft.anchor.y}`}
          draft={draft}
          label={draftLabel}
          saving={createFinding.isPending}
          onCancel={() => setDraft(null)}
          onSave={(category, explanation) => {
            createFinding.mutate({ spanId: draft.spanId, input: { category, explanation: explanation || null, location: draft.location } });
            setDraft(null);
          }}
        />
      )}
      {(annotateStep.error || annotateRun.error || createFinding.error || deleteFinding.error) && (
        <div className="toast" role="alert">
          {t.common.saveFailed((annotateStep.error ?? annotateRun.error ?? createFinding.error ?? deleteFinding.error)!.message)}
        </div>
      )}
    </MarkingContext.Provider>
  );
}
