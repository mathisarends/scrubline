import { Archive, ArrowRight, Inbox, ListFilter } from "lucide-static";
import { html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import type { RunSummary } from "../../shared/summary";
import { archiveRunMutation, mediaSrc, runSummariesQuery } from "../api";
import { dayKey, formatDay, formatDuration, formatInt, formatScore, formatTimeOfDay, shortId } from "../format";
import { LightElement, watch } from "../elements";
import { translations } from "../i18n";
import { icon } from "../icons";
import { Mutation, Query } from "../queries";
import { followLink, location, projectPath, runPath, setSearchParam, subscribeLocation } from "../router";
import "../shell/AppShell";
import { archiveButton, emptyState, errorState, outcomeBadge } from "../ui";

type StatusFilter = "all" | "success" | "failed";
type RangeFilter = "24h" | "7d" | "30d";

const RANGES: { value: RangeFilter; ms: number }[] = [
  { value: "24h", ms: 86_400_000 },
  { value: "7d", ms: 7 * 86_400_000 },
  { value: "30d", ms: 30 * 86_400_000 },
];

const STATUSES: StatusFilter[] = ["all", "success", "failed"];

@customElement("scrub-run-list-page")
class RunListPage extends LightElement {
  @property({ attribute: false }) props!: { project: string; archive?: boolean };
  private rangeStart?: { range: RangeFilter; since: string };
  private readonly summaries = new Query(this, () => {
    const { project, archive = false } = this.props;
    return runSummariesQuery(project, { since: archive ? null : this.since(), archived: archive });
  });
  private readonly archiveRun = new Mutation(this, () => archiveRunMutation(this.props.project));

  constructor() {
    super();
    watch(this, subscribeLocation);
  }

  private since() {
    const range = getRange();
    if (this.rangeStart?.range !== range) {
      // Rounded to the minute and held until the range changes.
      const ms = RANGES.find((r) => r.value === range)!.ms;
      const since = new Date(Math.floor((Date.now() - ms) / 60_000) * 60_000).toISOString();
      this.rangeStart = { range, since };
    }
    return this.rangeStart.since;
  }

  protected override render() {
    const { project, archive = false } = this.props;
    const t = translations();
    const status = STATUSES.find((s) => s === location().searchParams.get("status")) ?? "all";
    const range = getRange();
    const summaries = this.summaries.result;
    // A run taken out of the archive leaves the archive list right away.
    const listed = (summaries.data ?? []).filter((s) => !archive || s.archived);
    const visible = listed.filter((s) => status === "all" || (status === "success") === (s.outcome === "success"));
    const days = groupByDay(visible);
    const { error: archiveError } = this.archiveRun.result;
    const title = archive ? t.shell.archive : t.shell.runs;

    return html`<scrub-app-shell
      .props=${{
        project,
        breadcrumb: html`
          <a href=${projectPath(project)} @click=${followLink}>${project}</a>
          <span class="breadcrumb__sep">/</span>
          <span class="breadcrumb__current">${title}</span>
        `,
        children: html`
          <div class="page page--wide">
            <div class="page-header">
              <h1 class="page-title">
                ${title} ${summaries.data ? html`<span class="page-title__count">${t.runList.count(visible.length)}</span>` : null}
              </h1>
              <div class="page-header__filters">
                <div class="segmented" role="group" aria-label=${t.runList.outcome}>
                  ${STATUSES.map(
                    (s) =>
                      html`<button type="button" aria-pressed=${status === s} @click=${() => setSearchParam("status", s, "all")}>
                        ${t.runList.statuses[s]}
                      </button>`,
                  )}
                </div>
                ${
                  !archive
                    ? html`<div class="segmented" role="group" aria-label=${t.runList.range}>
                        ${RANGES.map(
                          (r) =>
                            html`<button
                              type="button"
                              aria-pressed=${range === r.value}
                              @click=${() => setSearchParam("range", r.value, "7d")}
                            >
                              ${t.runList.ranges[r.value]}
                            </button>`,
                        )}
                      </div>`
                    : null
                }
              </div>
            </div>

            ${
              summaries.error
                ? html`<div class="card">
                    ${errorState({
                      title: t.runList.loadFailed,
                      message: summaries.error.message,
                      children: html`
                        <button type="button" class="btn" @click=${() => void summaries.refetch()}>${t.common.retry}</button>
                      `,
                    })}
                  </div>`
                : !summaries.data
                  ? runListSkeleton()
                  : html`<div class="card run-list" aria-busy=${summaries.isFetching}>
                      ${
                        days.length === 0
                          ? listed.length > 0
                            ? emptyState({
                                icon: ListFilter,
                                title: t.runList.noMatch,
                                description: t.runList.filterHidesAll,
                                children: html`
                                  <button type="button" class="btn" @click=${() => setSearchParam("status", "all", "all")}>
                                    ${t.runList.showAll}
                                  </button>
                                `,
                              })
                            : archive
                              ? emptyState({
                                  icon: Archive,
                                  title: t.runList.emptyArchive,
                                  description: t.runList.archiveHint,
                                  children: html` <a href=${projectPath(project)} @click=${followLink} class="btn"> ${t.app.home} </a> `,
                                })
                              : emptyState({
                                  icon: Inbox,
                                  title: t.runList.emptyRange,
                                  description: t.runList.rangeHint,
                                  children: html`
                                    ${
                                      range !== "30d"
                                        ? html`<button type="button" class="btn" @click=${() => setSearchParam("range", "30d", "7d")}>
                                            ${t.runList.showMonth}
                                          </button>`
                                        : null
                                    }
                                  `,
                                })
                          : null
                      }
                      ${repeat(
                        days,
                        (day) => day.key,
                        (day) =>
                          html`<section aria-label=${day.title}>
                            <h2 class="run-list__day">${day.title}<span class="muted"> · ${t.runList.day(
                              day.runs.length,
                              day.runs.filter((run) => run.outcome === "success").length,
                            )}</span></h2>
                            ${repeat(
                              day.runs,
                              (summary) => summary.run.traceId,
                              (summary) =>
                                runRow({
                                  project,
                                  summary,
                                  onArchive: (archived) => this.archiveRun.mutate({ traceId: summary.run.traceId, archived }),
                                }),
                            )}
                          </section>`,
                      )}
                      ${
                        !archive
                          ? html`<div class="run-list__footer">
                              <a href=${`${projectPath(project)}/archive`} @click=${followLink} class="link-quiet">
                                ${t.runList.archivedRuns} ${icon(ArrowRight)}
                              </a>
                            </div>`
                          : null
                      }
                    </div>`
            }
            ${archiveError ? html`<div class="toast" role="alert">${t.archive.failed(archiveError.message)}</div>` : null}
          </div>
        `,
      }}
    ></scrub-app-shell>`;
  }
}

function getRange(): RangeFilter {
  return RANGES.find((r) => r.value === location().searchParams.get("range"))?.value ?? "7d";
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

function runRow({ project, summary, onArchive }: { project: string; summary: RunSummary; onArchive: (archived: boolean) => void }) {
  const { run } = summary;
  const t = translations();
  const pending = summary.human?.score == null && summary.humanTouched;
  const human = summary.human?.score != null ? formatScore(summary.human.score, 1) : pending ? t.runList.open : "–";

  // The title link stretches over the whole row; the archive button sits above it.
  return html`<div class="run-row">
    <div class="run-row__thumb" aria-hidden="true">
      ${summary.screenshot ? html`<img src=${mediaSrc(summary.screenshot)} alt="" loading="lazy" />` : null}
    </div>
    <div class="run-row__main">
      <div class="run-row__title">
        ${outcomeBadge({ outcome: summary.outcome })}
        <a href=${runPath(project, run.traceId)} @click=${followLink} class="run-row__link truncate"> ${summary.title} </a>
      </div>
      ${stepBar({ summary })}
      <div class="run-row__meta">
        <span class="mono">${shortId(run.traceId)}</span>
        ${summary.archived ? html`<span class="run-row__archived"> ${icon(Archive)} ${t.archive.archived} </span>` : null}
      </div>
    </div>
    <dl class="run-row__stats">
      ${stat({ label: t.runList.duration, value: formatDuration(summary.durationMs) })}
      ${stat({ label: t.runList.steps, value: formatInt(summary.steps.length) })}
      ${stat({ label: t.runList.human, value: human, tone: pending ? "muted" : undefined })}
      ${stat({ label: t.runList.findings, value: summary.findingCount ? formatInt(summary.findingCount) : "–", tone: summary.findingCount ? "mark" : undefined })}
    </dl>
    <div class="run-row__end">
      <time class="run-row__time num" datetime=${run.startTime}> ${formatTimeOfDay(run.startTime)} </time>
      ${archiveButton({ archived: summary.archived, onToggle: () => onArchive(!summary.archived) })}
    </div>
  </div>`;
}

function stat({ label, value, tone }: { label: string; value: string; tone?: "muted" | "mark" | undefined }) {
  return html`<div class="stat">
    <dt>${label}</dt>
    <dd class=${tone ? `stat--${tone}` : undefined}>${value}</dd>
  </div>`;
}

/** One segment per step, sized by duration; markings as dots, a failed ending in red. */
function stepBar({ summary }: { summary: RunSummary }) {
  const t = translations();
  const failed = summary.outcome !== "success";
  const last = summary.steps.length - 1;
  return html`<div class="stepbar" role="img" aria-label=${t.runList.stepBar(summary.steps.length, summary.findingCount)}>
    ${summary.steps.map(
      (step, i) =>
        html`<span
          class="stepbar__seg"
          data-state=${ifDefined(step.status === "ERROR" || (failed && i === last) ? "error" : undefined)}
          style=${styleMap({ flexGrow: Math.max(step.durationMs, 400) })}
        >
          ${step.findings > 0 ? html`<span class="stepbar__mark"></span>` : null}
        </span>`,
    )}
  </div>`;
}

function runListSkeleton() {
  return html`<div class="card run-list" aria-busy="true">
    <div class="run-list__day">
      <span class="skeleton skeleton--text" style=${styleMap({ width: "160px" })}></span>
    </div>
    ${Array.from(
      { length: 5 },
      (_, i) =>
        html`<div class="run-row run-row--skeleton">
          <div class="run-row__thumb skeleton"></div>
          <div class="run-row__main">
            <span class="skeleton skeleton--text" style=${styleMap({ width: `${40 + ((i * 17) % 30)}%` })}></span>
            <span class="skeleton skeleton--bar"></span>
            <span class="skeleton skeleton--text" style=${styleMap({ width: "180px" })}></span>
          </div>
        </div>`,
    )}
  </div>`;
}
