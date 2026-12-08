import { Archive, ArrowRight } from "lucide-react";
import { useMemo } from "react";
import type { RunSummary } from "../../shared/summary";
import { mediaSrc, useArchiveRun, useRunSummaries } from "../api";
import { dayKey, formatDay, formatDuration, formatInt, formatScore, formatTimeOfDay, plural, shortId } from "../format";
import { Link, navigate, useLocation } from "../router";
import { AppShell, projectPath } from "../shell/AppShell";
import { ArchiveButton, ErrorState, OutcomeBadge } from "../ui";

type StatusFilter = "all" | "success" | "failed";
type RangeFilter = "24h" | "7d" | "30d";

const RANGES: { value: RangeFilter; title: string; ms: number }[] = [
  { value: "24h", title: "24 Std.", ms: 86_400_000 },
  { value: "7d", title: "7 Tage", ms: 7 * 86_400_000 },
  { value: "30d", title: "30 Tage", ms: 30 * 86_400_000 },
];

const STATUSES: { value: StatusFilter; title: string }[] = [
  { value: "all", title: "Alle" },
  { value: "success", title: "Erfolg" },
  { value: "failed", title: "Nicht erfolgreich" },
];

export const runPath = (project: string, traceId: string) => `${projectPath(project)}/runs/${encodeURIComponent(traceId)}`;

export function RunListPage({ project, archive = false }: { project: string; archive?: boolean }) {
  const { pathname, search } = useLocation();
  const status = (STATUSES.find((s) => s.value === search.get("status"))?.value ?? "all") as StatusFilter;
  const range = (RANGES.find((r) => r.value === search.get("zeit"))?.value ?? "7d") as RangeFilter;

  // Rounded to the minute so the query key stays stable between renders.
  const since = useMemo(() => {
    if (archive) return null;
    const ms = RANGES.find((r) => r.value === range)!.ms;
    return new Date(Math.floor((Date.now() - ms) / 60_000) * 60_000).toISOString();
  }, [archive, range]);

  const summaries = useRunSummaries(project, { since, archived: archive });
  const archiveRun = useArchiveRun(project);
  const visible = useMemo(
    () =>
      (summaries.data ?? []).filter(
        // A run taken out of the archive leaves the archive list right away.
        (s) => (!archive || s.archived) && (status === "all" || (status === "success") === (s.outcome === "success")),
      ),
    [summaries.data, status, archive],
  );
  const days = useMemo(() => groupByDay(visible), [visible]);

  const setParam = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(search);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    const query = next.toString();
    navigate(`${pathname}${query ? `?${query}` : ""}`, { replace: true });
  };

  const title = archive ? "Archiv" : "Runs";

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
            {summaries.data && <span className="page-title__count">{plural(visible.length, "Run", "Runs")}</span>}
          </h1>
          <div className="page-header__filters">
            <div className="segmented" role="group" aria-label="Ergebnis">
              {STATUSES.map((s) => (
                <button key={s.value} type="button" aria-pressed={status === s.value} onClick={() => setParam("status", s.value, "all")}>
                  {s.title}
                </button>
              ))}
            </div>
            {!archive && (
              <div className="segmented" role="group" aria-label="Zeitraum">
                {RANGES.map((r) => (
                  <button key={r.value} type="button" aria-pressed={range === r.value} onClick={() => setParam("zeit", r.value, "7d")}>
                    {r.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {summaries.error ? (
          <div className="card">
            <ErrorState title="Runs konnten nicht geladen werden" message={summaries.error.message} />
          </div>
        ) : !summaries.data ? (
          <RunListSkeleton />
        ) : (
          <div className="card run-list" aria-busy={summaries.isFetching}>
            {days.length === 0 && (
              <div className="state">
                <div>
                  <p className="state__title">{archive ? "Keine archivierten Runs" : "Keine Runs in diesem Zeitraum"}</p>
                  <p className="muted">
                    {status !== "all"
                      ? "Der Filter blendet alle Runs aus."
                      : archive
                        ? "Archiviere einen Run in der Liste oder auf seiner Seite, um ihn hier zu behalten."
                        : "Wähle einen längeren Zeitraum oder sieh im Archiv nach."}
                  </p>
                </div>
              </div>
            )}
            {days.map((day) => (
              <section key={day.key} aria-label={day.title}>
                <h2 className="run-list__day">
                  {day.title}
                  <span className="muted">
                    {" · "}
                    {plural(day.runs.length, "Run", "Runs")}, {formatInt(day.runs.filter((r) => r.outcome === "success").length)} erfolgreich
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
                <Link to={`${projectPath(project)}/archiv`} className="link-quiet">
                  Archivierte Runs <ArrowRight aria-hidden />
                </Link>
              </div>
            )}
          </div>
        )}
        {archiveRun.error && (
          <div className="toast" role="alert">
            Archivieren fehlgeschlagen: {archiveRun.error.message}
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
  const human = summary.human?.score != null ? formatScore(summary.human.score, 1) : summary.humanTouched ? "offen" : "–";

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
              archiviert
            </span>
          )}
        </div>
      </div>
      <dl className="run-row__stats">
        <Stat label="Dauer" value={formatDuration(summary.durationMs)} />
        <Stat label="Steps" value={formatInt(summary.steps.length)} />
        <Stat label="Mensch" value={human} tone={human === "offen" ? "muted" : undefined} />
        <Stat label="Markierungen" value={summary.findingCount ? formatInt(summary.findingCount) : "–"} tone={summary.findingCount ? "mark" : undefined} />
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
  const failed = summary.outcome !== "success";
  const last = summary.steps.length - 1;
  return (
    <div className="stepbar" role="img" aria-label={`${summary.steps.length} Steps, ${summary.findingCount} Markierungen`}>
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
