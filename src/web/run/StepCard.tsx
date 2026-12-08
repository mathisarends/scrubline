import { Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { STEP_PLAUSIBILITY } from "../../shared/annotations";
import type { Annotation, AnnotationInput, Step } from "../../shared/types";
import { formatClock, formatDuration, formatInt, formatScore, prettyJson } from "../format";
import { KindBadge } from "../ui";
import { ContextView } from "./ContextView";
import { useMarking } from "./marking";
import type { StepTiming } from "./timeline";

export type StepTab = "context" | "review" | "attributes";

interface StepCardProps {
  step: Step;
  steps: Step[];
  timings: StepTiming[];
  annotations: Annotation[];
  tab: StepTab;
  onTab: (tab: StepTab) => void;
  onToggleMarking: () => void;
  onSelectStep: (index: number) => void;
  onRate: (input: AnnotationInput) => void;
}

export function StepCard({ step, steps, timings, annotations, tab, onTab, onToggleMarking, onSelectStep, onRate }: StepCardProps) {
  const marking = useMarking();
  const timing = timings[step.index - 1]!;
  const modelMs = (timing.llmEnd - timing.start) * 1000;
  const actionMs = Math.max(0, (timing.end - timing.llmEnd) * 1000);
  const total = Math.max(1, modelMs + actionMs);
  const tokens = step.tokens;

  return (
    <section className="card step-card" aria-label={`Step ${step.index}`}>
      <header className="step-card__header">
        <div className="step-card__lead">
          <KindBadge kind="llm" large />
          <h2 className="step-card__title">Step {step.index}</h2>
          <span className="muted num">
            {formatClock(timing.start)} – {formatClock(timing.end)}
          </span>
          <span className="step-card__split" aria-hidden>
            <span className="step-card__split-llm" style={{ flexGrow: modelMs / total }} />
            <span className="step-card__split-tool" style={{ flexGrow: Math.max(actionMs / total, 0.04) }} />
          </span>
          <span className="step-card__times num">
            <span>
              Modell <strong>{formatDuration(modelMs)}</strong>
            </span>
            <span>
              Aktion <strong>{formatDuration(actionMs)}</strong>
            </span>
          </span>
        </div>
        <div className="step-card__end">
          {tokens?.prompt !== undefined && (
            <span className="muted num step-card__tokens" title="Prompt → Antwort">
              {formatInt(tokens.prompt)} → {formatInt(tokens.completion ?? 0)} Tokens
            </span>
          )}
          <button type="button" className={`btn${marking.active ? " btn--mark" : ""}`} onClick={onToggleMarking} title="Markier-Modus (M)">
            <Pencil aria-hidden />
            {marking.active ? "Markieren beenden" : "Markieren"}
          </button>
        </div>
      </header>

      <div className="tabs" role="tablist">
        {(
          [
            ["context", "Kontext"],
            ["review", "Bewertung"],
            ["attributes", "Attribute"],
          ] as const
        ).map(([value, title]) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => onTab(value)}>
            {title}
          </button>
        ))}
      </div>

      {marking.active && (
        <div className="marking-banner" role="status">
          <span className="marking-banner__dot" aria-hidden />
          <p>
            <strong>Markier-Modus.</strong> Bereich im Screenshot aufziehen, über Zeilen der Zustandsnachricht ziehen, oder Gedanke bzw. Tool-Parameter anklicken.
          </p>
          <button type="button" className="btn btn--sm" onClick={onToggleMarking}>
            Fertig
          </button>
        </div>
      )}

      <div className="step-card__body" role="tabpanel">
        {tab === "context" && <ContextView step={step} steps={steps} timings={timings} onSelectStep={onSelectStep} />}
        {tab === "review" && <StepReview step={step} annotations={annotations} onRate={onRate} />}
        {tab === "attributes" && <Attributes step={step} />}
      </div>
    </section>
  );
}

function StepReview({ step, annotations, onRate }: { step: Step; annotations: Annotation[]; onRate: (input: AnnotationInput) => void }) {
  const current = annotations.find((a) => a.name === STEP_PLAUSIBILITY.name && a.annotatorKind === "HUMAN");
  const [comment, setComment] = useState(current?.explanation ?? "");
  useEffect(() => setComment(current?.explanation ?? ""), [current?.explanation, step.spanId]);
  const others = annotations.filter((a) => a.annotatorKind !== "HUMAN");

  const save = (label: string | null, explanation: string) => {
    const value = STEP_PLAUSIBILITY.values.find((v) => v.label === label);
    onRate({ name: STEP_PLAUSIBILITY.name, label, score: value?.score ?? null, explanation: explanation.trim() || null });
  };

  return (
    <div className="review">
      <div className="review__block">
        <p className="review__title">{STEP_PLAUSIBILITY.title}</p>
        <p className="muted review__hint">{STEP_PLAUSIBILITY.description}</p>
        <div className="choice-row">
          {STEP_PLAUSIBILITY.values.map((v, i) => (
            <button key={v.label} type="button" className="choice" data-rating={v.label} aria-pressed={current?.label === v.label} onClick={() => save(v.label, comment)}>
              <span className="rating-dot" data-rating={v.label} />
              {v.title}
              <kbd className="kbd">{i + 1}</kbd>
            </button>
          ))}
        </div>
      </div>
      <div className="review__block">
        <label className="field-label" htmlFor={`comment-${step.spanId}`}>
          Kommentar
        </label>
        <textarea
          id={`comment-${step.spanId}`}
          className="textarea"
          value={comment}
          placeholder="Warum ist der Step (un)plausibel?"
          onChange={(e) => setComment(e.target.value)}
        />
        <div className="review__actions">
          <button type="button" className="btn btn--sm" disabled={comment === (current?.explanation ?? "")} onClick={() => save(current?.label ?? null, comment)}>
            Kommentar speichern
          </button>
        </div>
      </div>
      {others.length > 0 && (
        <div className="review__block">
          <p className="review__title">Automatische Bewertungen</p>
          <ul className="auto-annotations">
            {others.map((a) => (
              <li key={a.id}>
                <span className="mono">{a.name}</span>
                <span className="muted">{a.annotatorKind}</span>
                <span className="num">{a.score !== null ? formatScore(a.score) : (a.label ?? "–")}</span>
                {a.explanation && <p className="muted">{a.explanation}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Attributes({ step }: { step: Step }) {
  const rows = Object.entries({ "span.id": step.spanId, "span.name": step.name, ...step.attributes }).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="attributes">
      <table>
        <tbody>
          {rows.map(([key, value]) => (
            <tr key={key}>
              <th className="mono">{key}</th>
              <td>
                <pre className="mono">{prettyJson(value)}</pre>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
