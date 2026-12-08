import { Calendar, Clock, Coins, ListOrdered, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { RUN_IMPRESSION, RUN_RATINGS } from "../../shared/annotations";
import type { RunSummary } from "../../shared/summary";
import type { Annotation, AnnotationInput } from "../../shared/types";
import { formatDateTime, formatDuration, formatInt, formatTokens, plural } from "../format";
import { OutcomeBadge, usePopover } from "../ui";

interface RunReviewProps {
  summary: RunSummary;
  runAnnotations: Annotation[];
  onRate: (input: AnnotationInput) => void;
}

export function RunHeader({ summary, runAnnotations, onRate }: RunReviewProps) {
  const { run } = summary;

  return (
    <header className="run-header">
      <div className="run-header__top">
        <OutcomeBadge outcome={summary.outcome} icon large />
        <h1 className="run-header__title">{summary.title}</h1>
        <div className="run-header__actions">
          <RunReview summary={summary} runAnnotations={runAnnotations} onRate={onRate} />
        </div>
      </div>
      <div className="run-header__meta">
        <span>
          <Clock aria-hidden />
          <strong className="num">{formatDuration(summary.durationMs)}</strong>
        </span>
        <span>
          <ListOrdered aria-hidden />
          <strong className="num">{formatInt(summary.steps.length)}</strong> Steps
        </span>
        {summary.tokens > 0 && (
          <span>
            <Coins aria-hidden />
            <strong className="num">{formatTokens(summary.tokens)}</strong> Tokens
          </span>
        )}
        <span>
          <Calendar aria-hidden />
          <strong className="num">{formatDateTime(run.startTime)}</strong>
        </span>
        {run.status === "ERROR" && run.statusMessage && (
          <span className="run-header__error">
            <TriangleAlert aria-hidden />
            {run.statusMessage}
          </span>
        )}
      </div>
    </header>
  );
}

function RunReview({ summary, runAnnotations, onRate }: RunReviewProps) {
  const popover = usePopover();
  const human = (name: string) => runAnnotations.find((a) => a.name === name && a.annotatorKind === "HUMAN");
  const impression = human(RUN_IMPRESSION.name);
  const [comment, setComment] = useState(impression?.explanation ?? "");
  useEffect(() => setComment(impression?.explanation ?? ""), [impression?.explanation]);
  const rated = RUN_RATINGS.filter((d) => human(d.name)?.label).length;

  return (
    <div className="popover-anchor" ref={popover.ref}>
      <button type="button" className="btn btn--primary" onClick={popover.toggle} aria-expanded={popover.open}>
        {rated ? `Bewertet · ${rated}/${RUN_RATINGS.length}` : "Run bewerten"}
      </button>
      {popover.open && (
        <div className="popover run-review" role="dialog" aria-label="Run bewerten">
          {RUN_RATINGS.map((def) => {
            const current = human(def.name);
            return (
              <div key={def.name} className="run-review__row">
                <p className="run-review__label" title={def.description}>
                  {def.title}
                </p>
                <div className="segmented segmented--full">
                  {def.values.map((v) => (
                    <button
                      key={v.label}
                      type="button"
                      aria-pressed={current?.label === v.label}
                      onClick={() =>
                        current?.label !== v.label &&
                        onRate({
                          name: def.name,
                          label: v.label,
                          score: v.score,
                          explanation: def.name === RUN_IMPRESSION.name ? comment.trim() || null : (current?.explanation ?? null),
                        })
                      }
                    >
                      {v.title}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="run-review__row">
            <label className="run-review__label" htmlFor="run-comment">
              Kommentar
            </label>
            <textarea id="run-comment" className="textarea" rows={3} value={comment} placeholder="Gesamteindruck, Auffälligkeiten …" onChange={(e) => setComment(e.target.value)} />
            <div className="review__actions">
              <span className="muted">{plural(summary.findingCount, "Markierung", "Markierungen")}</span>
              <button
                type="button"
                className="btn btn--sm"
                disabled={comment.trim() === (impression?.explanation ?? "")}
                onClick={() => onRate({ name: RUN_IMPRESSION.name, label: impression?.label ?? null, score: impression?.score ?? null, explanation: comment.trim() || null })}
              >
                Speichern
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
