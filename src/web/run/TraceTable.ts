import { html } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import type { Run, Step } from "../../shared/types";
import { formatDuration, formatInt, shortId } from "../format";
import { translations } from "../i18n";
import { kindBadge } from "../ui";
import { actionCaption } from "./timeline";

interface TraceTableProps {
  run: Run;
  steps: Step[];
  selected: number;
  ratings: Map<string, string>;
  findingCounts: Map<number, number>;
  onSelect: (index: number) => void;
}

/** Waterfall of the run's spans: the agent run, its steps (LLM) and their actions (tools). */
export function traceTable({ run, steps, selected, ratings, findingCounts, onSelect }: TraceTableProps) {
  const t = translations();
  const start = Date.parse(run.startTime);
  const totalMs = Math.max(
    1,
    Date.parse(run.endTime) - start,
    ...steps.flatMap((s) => s.actions.map((a) => (a.endTime ? Date.parse(a.endTime) - start : 0))),
  );
  const ticks = axisTicks(totalMs / 1000);
  const spanCount = 1 + steps.length + steps.reduce((n, s) => n + s.actions.filter((a) => a.spanId).length, 0);

  const bar = (from: string | undefined, to: string | undefined) => {
    if (!from || !to) return null;
    const left = ((Date.parse(from) - start) / totalMs) * 100;
    const width = ((Date.parse(to) - Date.parse(from)) / totalMs) * 100;
    return { left: `${Math.max(0, left)}%`, width: `max(4px, ${Math.max(0, width)}%)` };
  };

  return html`<section class="card trace" aria-label="Trace">
    <header class="card__header">
      <h2 class="card__title">Trace</h2>
      <span class="card__count">${t.trace.spans(spanCount)}</span>
    </header>
    <div class="trace__table" role="grid" aria-rowcount=${spanCount}>
      <div class="trace__row trace__row--head" role="row">
        <span role="columnheader">${t.trace.span}</span>
        <span role="columnheader" class="trace__axis">
          ${ticks.map(
            (tick) =>
              html`<span class="trace__tick num" style=${styleMap({ left: `${((tick * 1000) / totalMs) * 100}%` })}>
                ${tick === 0 ? "0 s" : formatInt(tick)}
              </span>`,
          )}
        </span>
        <span role="columnheader" class="trace__dur"> ${t.runList.duration} </span>
      </div>

      <div class="trace__row" role="row">
        <span class="trace__name" role="gridcell">
          ${kindBadge({ kind: "agent" })}
          <span class="truncate"> <strong>run</strong> <span class="muted">${shortId(run.traceId)}</span> </span>
        </span>
        <span class="trace__lane" role="gridcell">
          ${gridlines({ ticks, totalMs })}
          <span class="trace__bar trace__bar--agent" style=${styleMap(bar(run.startTime, run.endTime) ?? {})}></span>
        </span>
        <span class="trace__dur num" role="gridcell"> ${formatDuration(Date.parse(run.endTime) - start)} </span>
      </div>

      ${repeat(
        steps,
        (step) => step.spanId,
        (step) => {
          const isSelected = step.index === selected;
          const marks = findingCounts.get(step.index) ?? 0;
          return html`
            <button
              type="button"
              class=${`trace__row trace__row--step${isSelected ? " is-selected" : ""}`}
              role="row"
              aria-selected=${isSelected}
              @click=${() => onSelect(step.index)}
            >
              <span class="trace__name trace__name--step" role="gridcell">
                ${kindBadge({ kind: "llm" })}
                <strong>${t.step.title(step.index)}</strong>
                <span
                  class="rating-dot"
                  data-rating=${ifDefined(ratings.get(step.spanId))}
                  data-tooltip=${ratings.get(step.spanId) ? t.trace.rated : t.trace.unrated}
                ></span>
                ${marks > 0 ? html`<span class="mark-num mark-num--sm">${marks}</span>` : null}
              </span>
              <span class="trace__lane" role="gridcell">
                ${gridlines({ ticks, totalMs })}
                <span
                  class=${`trace__bar trace__bar--llm${step.status === "ERROR" ? " is-error" : ""}`}
                  style=${styleMap(bar(step.startTime, step.endTime) ?? {})}
                ></span>
              </span>
              <span class="trace__dur num" role="gridcell"> ${formatDuration(Date.parse(step.endTime) - Date.parse(step.startTime))} </span>
            </button>
            ${step.actions.map(
              (action) =>
                html`<button
                  type="button"
                  class=${`trace__row trace__row--tool${isSelected ? " is-selected" : ""}`}
                  role="row"
                  @click=${() => onSelect(step.index)}
                >
                  <span class="trace__name trace__name--tool" role="gridcell">
                    ${kindBadge({ kind: "tool" })}
                    <span class="truncate">
                      <strong>${action.name}</strong> <span class="trace__caption">${actionCaption(action)}</span>
                    </span>
                  </span>
                  <span class="trace__lane" role="gridcell">
                    ${gridlines({ ticks, totalMs })}
                    <span
                      class=${`trace__bar trace__bar--tool${action.status === "ERROR" ? " is-error" : ""}`}
                      style=${styleMap(bar(action.startTime, action.endTime) ?? {})}
                    ></span>
                  </span>
                  <span class="trace__dur num" role="gridcell">
                    ${action.startTime && action.endTime ? formatDuration(Date.parse(action.endTime) - Date.parse(action.startTime)) : "–"}
                  </span>
                </button>`,
            )}
          `;
        },
      )}
    </div>
  </section>`;
}

function gridlines({ ticks, totalMs }: { ticks: number[]; totalMs: number }) {
  return html`
    ${ticks.slice(1).map((t) => html`<span class="trace__grid" style=${styleMap({ left: `${((t * 1000) / totalMs) * 100}%` })}></span>`)}
  `;
}

/** 0 plus one to three round ticks within the run's duration (in seconds). */
function axisTicks(totalSeconds: number): number[] {
  const steps = [1, 2, 5, 10, 15, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600];
  const step = steps.find((s) => totalSeconds / s <= 2.5) ?? 3600;
  const ticks: number[] = [];
  for (let t = 0; t <= totalSeconds; t += step) ticks.push(t);
  return ticks;
}
