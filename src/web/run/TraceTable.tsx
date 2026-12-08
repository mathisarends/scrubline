import { Fragment, useMemo } from "react";
import type { Run, Step } from "../../shared/types";
import { formatDuration, formatInt, shortId } from "../format";
import { useT } from "../i18n";
import { tip } from "../tooltip";
import { KindBadge } from "../ui";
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
export function TraceTable({ run, steps, selected, ratings, findingCounts, onSelect }: TraceTableProps) {
  const t = useT();
  const start = Date.parse(run.startTime);
  const totalMs = Math.max(1, Date.parse(run.endTime) - start, ...steps.flatMap((s) => s.actions.map((a) => (a.endTime ? Date.parse(a.endTime) - start : 0))));
  const ticks = useMemo(() => axisTicks(totalMs / 1000), [totalMs]);
  const spanCount = 1 + steps.length + steps.reduce((n, s) => n + s.actions.filter((a) => a.spanId).length, 0);

  const bar = (from: string | undefined, to: string | undefined) => {
    if (!from || !to) return null;
    const left = ((Date.parse(from) - start) / totalMs) * 100;
    const width = ((Date.parse(to) - Date.parse(from)) / totalMs) * 100;
    return { left: `${Math.max(0, left)}%`, width: `max(4px, ${Math.max(0, width)}%)` };
  };

  return (
    <section className="card trace" aria-label="Trace">
      <header className="card__header">
        <h2 className="card__title">Trace</h2>
        <span className="card__count">{t.trace.spans(spanCount)}</span>
      </header>
      <div className="trace__table" role="grid" aria-rowcount={spanCount}>
        <div className="trace__row trace__row--head" role="row">
          <span role="columnheader">{t.trace.span}</span>
          <span role="columnheader" className="trace__axis">
            {ticks.map((tick) => (
              <span key={tick} className="trace__tick num" style={{ left: `${((tick * 1000) / totalMs) * 100}%` }}>
                {tick === 0 ? "0 s" : formatInt(tick)}
              </span>
            ))}
          </span>
          <span role="columnheader" className="trace__dur">
            {t.runList.duration}
          </span>
        </div>

        <div className="trace__row" role="row">
          <span className="trace__name" role="gridcell">
            <KindBadge kind="agent" />
            <span className="truncate">
              <strong>run</strong> <span className="muted">{shortId(run.traceId)}</span>
            </span>
          </span>
          <span className="trace__lane" role="gridcell">
            <Gridlines ticks={ticks} totalMs={totalMs} />
            <span className="trace__bar trace__bar--agent" style={bar(run.startTime, run.endTime) ?? undefined} />
          </span>
          <span className="trace__dur num" role="gridcell">
            {formatDuration(Date.parse(run.endTime) - start)}
          </span>
        </div>

        {steps.map((step) => {
          const isSelected = step.index === selected;
          const marks = findingCounts.get(step.index) ?? 0;
          return (
            <Fragment key={step.spanId}>
              <button
                type="button"
                className={`trace__row trace__row--step${isSelected ? " is-selected" : ""}`}
                role="row"
                aria-selected={isSelected}
                onClick={() => onSelect(step.index)}
              >
                <span className="trace__name trace__name--step" role="gridcell">
                  <KindBadge kind="llm" />
                  <strong>{t.step.title(step.index)}</strong>
                  <span className="rating-dot" data-rating={ratings.get(step.spanId)} {...tip(ratings.get(step.spanId) ? t.trace.rated : t.trace.unrated)} />
                  {marks > 0 && <span className="mark-num mark-num--sm">{marks}</span>}
                </span>
                <span className="trace__lane" role="gridcell">
                  <Gridlines ticks={ticks} totalMs={totalMs} />
                  <span className={`trace__bar trace__bar--llm${step.status === "ERROR" ? " is-error" : ""}`} style={bar(step.startTime, step.endTime) ?? undefined} />
                </span>
                <span className="trace__dur num" role="gridcell">
                  {formatDuration(Date.parse(step.endTime) - Date.parse(step.startTime))}
                </span>
              </button>
              {step.actions.map((action, k) => (
                <button
                  key={action.spanId ?? k}
                  type="button"
                  className={`trace__row trace__row--tool${isSelected ? " is-selected" : ""}`}
                  role="row"
                  onClick={() => onSelect(step.index)}
                >
                  <span className="trace__name trace__name--tool" role="gridcell">
                    <KindBadge kind="tool" />
                    <span className="truncate">
                      <strong>{action.name}</strong> <span className="trace__caption">{actionCaption(action)}</span>
                    </span>
                  </span>
                  <span className="trace__lane" role="gridcell">
                    <Gridlines ticks={ticks} totalMs={totalMs} />
                    <span className={`trace__bar trace__bar--tool${action.status === "ERROR" ? " is-error" : ""}`} style={bar(action.startTime, action.endTime) ?? undefined} />
                  </span>
                  <span className="trace__dur num" role="gridcell">
                    {action.startTime && action.endTime ? formatDuration(Date.parse(action.endTime) - Date.parse(action.startTime)) : "–"}
                  </span>
                </button>
              ))}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}

function Gridlines({ ticks, totalMs }: { ticks: number[]; totalMs: number }) {
  return (
    <>
      {ticks.slice(1).map((t) => (
        <span key={t} className="trace__grid" style={{ left: `${((t * 1000) / totalMs) * 100}%` }} />
      ))}
    </>
  );
}

/** 0 plus one to three round ticks within the run's duration (in seconds). */
function axisTicks(totalSeconds: number): number[] {
  const steps = [1, 2, 5, 10, 15, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600];
  const step = steps.find((s) => totalSeconds / s <= 2.5) ?? 3600;
  const ticks: number[] = [];
  for (let t = 0; t <= totalSeconds; t += step) ticks.push(t);
  return ticks;
}
