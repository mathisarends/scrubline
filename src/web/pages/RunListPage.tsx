import { Archive, ArrowRight, Inbox, ListFilter } from "lucide-react";
import { useMemo } from "react";
import type { RunSummary } from "../../shared/summary";
import { mediaSrc, useArchiveRun, useRunSummaries } from "../api";
import { dayKey, formatDay, formatDuration, formatInt, formatScore, formatTimeOfDay, shortId } from "../format";
import { useT } from "../i18n";
import { Link, navigate, useLocation } from "../router";
import { AppShell, projectPath } from "../shell/AppShell";
import { ArchiveButton, EmptyState, ErrorState, OutcomeBadge } from "../ui";

type StatusFilter = "all" | "success" | "failed";
type RangeFilter = "24h" | "7d" | "30d";

const RANGES: { value: RangeFilter; ms: number }[] = [
  { value: "24h", ms: 86_400_000 },
  { value: "7d", ms: 7 * 86_400_000 },
  { value: "30d", ms: 30 * 86_400_000 },
];

const STATUSES: StatusFilter[] = ["all", "success", "failed"];

export const runPath = (project: string, traceId: string) => `${projectPath(project)}/runs/${encodeURIComponent(traceId)}`;

export function RunListPage({ project, archive = false }: { project: string; archive?: boolean }) {
  const { pathname, search } = useLocation();
  const t = useT();
  const status = STATUSES.find((s) => s === search.get("status")) ?? "all";
  const range = RANGES.find((r) => r.value === search.get("range"))?.value ?? "7d";

  // Rounded to the minute so the query key stays stable between renders.
  const since = useMemo(() => {
    if (archive) return null;
    const ms = RANGES.find((r) => r.value === range)!.ms;
    return new Date(Math.floor((Date.now() - ms) / 60_000) * 60_000).toISOString();
  }, [archive, range]);

  const summaries = useRunSummaries(project, { since, archived: archive });
  const archiveRun = useArchiveRun(project);
  // A run taken out of the archive leaves the archive list right away.
  const listed = useMemo(() => (summaries.data ?? []).filter((s) => !archive || s.archived), [summaries.data, archive]);
  const visible = useMemo(
    () => listed.filter((s) => status === "all" || (status === "success") === (s.outcome === "success")),
    [listed, status],
  );
  const days = useMemo(() => groupByDay(visible), [visible]);

  const setParam = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(search);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    const query = next.toString();
    navigate(`${pathname}${query ? `?${query}` : ""}`, { replace: true });
  };

  const title = archive ? t.shell.archive : t.shell.runs;

  return (
    <AppShell
      project={project}
      breadcrumb={
        <>
          <Link to={projectPath(project)}>{project}</Link>
          <span className="breadcrumb__sep">/</span>
          <span className="breadcrumb__current">{title}</span>
        </>
      }
    >
      <div className="page page--wide">
        <div className="page-header">
          <h1 className="page-title">
            {title}
            {summaries.data && <span className="page-title__count">{t.runList.count(visible.length)}</span>}
          </h1>
          <div className="page-header__filters">
            <div className="segmented" role="group" aria-label={t.runList.outcome}>
              {STATUSES.map((s) => (
                <button key={s} type="button" aria-pressed={status === s} onClick={() => setParam("status", s, "all")}>
                  {t.runList.statuses[s]}
                </button>
              ))}
            </div>
            {!archive && (
              <div className="segmented" role="group" aria-label={t.runList.range}>
                {RANGES.map((r) => (
                  <button key={r.value} type="button" aria-pressed={range === r.value} onClick={() => setParam("range", r.value, "7d")}>
                    {t.runList.ranges[r.value]}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {summaries.error ? (
          <div className="card">
            <ErrorState title={t.runList.loadFailed} message={summaries.error.message}>
              <button type="button" className="btn" onClick={() => void summaries.refetch()}>
                {t.common.retry}
              </button>
            </ErrorState>
          </div>
        ) : !summaries.data ? (
          <RunListSkeleton />
        ) : (
          <div className="card run-list" aria-busy={summaries.isFetching}>
            {days.length === 0 &&
              (listed.length > 0 ? (
                <EmptyState icon={ListFilter} title={t.runList.noMatch} description={t.runList.filterHidesAll}>
                  <button type="button" className="btn" onClick={() => setParam("status", "all", "all")}>
                    {t.runList.showAll}
                  </button>
                </EmptyState>
              ) : archive ? (
                <EmptyState icon={Archive} title={t.runList.emptyArchive} description={t.runList.archiveHint}>
                  <Link to={projectPath(project)} className="btn">
                    {t.app.home}
                  </Link>
                </EmptyState>
              ) : (
                <EmptyState icon={Inbox} title={t.runList.emptyRange} description={t.runList.rangeHint}>
                  {range !== "30d" && (
                    <button type="button" className="btn" onClick={() => setParam("range", "30d", "7d")}>
                      {t.runList.showMonth}
                    </button>
                  )}
                </EmptyState>
              ))}
            {days.map((day) => (
              <section key={day.key} aria-label={day.title}>
                <h2 className="run-list__day">
                  {day.title}
                  <span className="muted">
                    {" · "}
                    {t.runList.day(day.runs.length, day.runs.filter((r) => r.outcome === "success").length)}
                  </span>
                </h2>
                {day.runs.map((summary) => (
                  <RunRow
                    key={summary.run.traceId}
                    project={project}
                    summary={summary}
                    onArchive={(archived) => archiveRun.mutate({ traceId: summary.run.traceId, archived })}
                  />
                ))}
              </section>
            ))}
            {!archive && (
              <div className="run-list__footer">
                <Link to={`${projectPath(project)}/archive`} className="link-quiet">
                  {t.runList.archivedRuns} <ArrowRight aria-hidden />
                </Link>
              </div>
            )}
          </div>
        )}
        {archiveRun.error && (
          <div className="toast" role="alert">
            {t.archive.failed(archiveRun.error.message)}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function groupByDay(runs: RunSummary[]) {
  const days: { key: string; title: string; runs: RunSummary[] }[] = [];
  for (const run of runs) {
    const key = dayKey(run.run.startTime);
    let day = days.at(-1);
    if (!day || day.key !== key) {
      day = { key, title: formatDay(new Date(run.run.startTime)), runs: [] };
      days.push(day);
    }
    day.runs.push(run);
  }
  return days;
}

function RunRow({ project, summary, onArchive }: { project: string; summary: RunSummary; onArchive: (archived: boolean) => void }) {
  const { run } = summary;
  const t = useT();
  const pending = summary.human?.score == null && summary.humanTouched;
  const human = summary.human?.score != null ? formatScore(summary.human.score, 1) : pending ? t.runList.open : "–";

  // The title link stretches over the whole row; the archive button sits above it.
  return (
    <div className="run-row">
      <div className="run-row__thumb" aria-hidden>
        {summary.screenshot && <img src={mediaSrc(summary.screenshot)} alt="" loading="lazy" />}
      </div>
      <div className="run-row__main">
        <div className="run-row__title">
          <OutcomeBadge outcome={summary.outcome} />
          <Link to={runPath(project, run.traceId)} className="run-row__link truncate">
            {summary.title}
          </Link>
        </div>
        <StepBar summary={summary} />
        <div className="run-row__meta">
          <span className="mono">{shortId(run.traceId)}</span>
          {summary.archived && (
            <span className="run-row__archived">
              <Archive aria-hidden />
              {t.archive.archived}
            </span>
          )}
        </div>
      </div>
      <dl className="run-row__stats">
        <Stat label={t.runList.duration} value={formatDuration(summary.durationMs)} />
        <Stat label={t.runList.steps} value={formatInt(summary.steps.length)} />
        <Stat label={t.runList.human} value={human} tone={pending ? "muted" : undefined} />
        <Stat label={t.runList.findings} value={summary.findingCount ? formatInt(summary.findingCount) : "–"} tone={summary.findingCount ? "mark" : undefined} />
      </dl>
      <div className="run-row__end">
        <time className="run-row__time num" dateTime={run.startTime}>
          {formatTimeOfDay(run.startTime)}
        </time>
        <ArchiveButton archived={summary.archived} onToggle={() => onArchive(!summary.archived)} />
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "muted" | "mark" | undefined }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd className={tone ? `stat--${tone}` : undefined}>{value}</dd>
    </div>
  );
}

/** One segment per step, sized by duration; markings as dots, a failed ending in red. */
function StepBar({ summary }: { summary: RunSummary }) {
  const t = useT();
  const failed = summary.outcome !== "success";
  const last = summary.steps.length - 1;
  return (
    <div className="stepbar" role="img" aria-label={t.runList.stepBar(summary.steps.length, summary.findingCount)}>
      {summary.steps.map((step, i) => (
        <span
          key={step.spanId}
          className="stepbar__seg"
          data-state={step.status === "ERROR" || (failed && i === last) ? "error" : undefined}
          style={{ flexGrow: Math.max(step.durationMs, 400) }}
        >
          {step.findings > 0 && <span className="stepbar__mark" />}
        </span>
      ))}
    </div>
  );
}

function RunListSkeleton() {
  return (
    <div className="card run-list" aria-busy>
      <div className="run-list__day">
        <span className="skeleton skeleton--text" style={{ width: 160 }} />
      </div>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="run-row run-row--skeleton">
          <div className="run-row__thumb skeleton" />
          <div className="run-row__main">
            <span className="skeleton skeleton--text" style={{ width: `${40 + ((i * 17) % 30)}%` }} />
            <span className="skeleton skeleton--bar" />
            <span className="skeleton skeleton--text" style={{ width: 180 }} />
          </div>
        </div>
      ))}
    </div>
  );
}
