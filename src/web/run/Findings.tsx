import { Plus, Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { FINDING } from "../../shared/annotations";
import type { Finding } from "../../shared/findings";
import { formatInt } from "../format";
import { annotationTexts, locationLabel, useT } from "../i18n";
import { tip } from "../tooltip";
import { useMarking, type Draft } from "./marking";

interface FindingsCardProps {
  findings: Finding[];
  onToggleMarking: () => void;
  onHover: (id: string | null) => void;
  onDelete: (finding: Finding) => void;
}

export function FindingsCard({ findings, onToggleMarking, onHover, onDelete }: FindingsCardProps) {
  const marking = useMarking();
  const t = useT();
  const categories = annotationTexts(t, FINDING.name).values;
  return (
    <section className="card findings" aria-label={t.findings.title}>
      <header className="card__header">
        <h2 className="card__title">{t.findings.title}</h2>
        <span className="card__count">{formatInt(findings.length)}</span>
        <button type="button" className={`btn btn--sm findings__toggle${marking.active ? " btn--mark" : ""}`} onClick={onToggleMarking}>
          {marking.active ? (
            t.common.done
          ) : (
            <>
              <Plus aria-hidden /> {t.step.mark}
            </>
          )}
        </button>
      </header>
      {findings.length === 0 ? (
        <p className="findings__empty muted">{t.findings.empty}</p>
      ) : (
        <ol className="findings__list">
          {findings.map((f) => (
            <li
              key={f.id}
              className={`finding${marking.hot === f.id ? " is-hot" : ""}`}
              onMouseEnter={() => onHover(f.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(f.id)}
              onBlur={() => onHover(null)}
            >
              <button type="button" className="finding__main" onClick={() => marking.reveal(f)}>
                <span className="mark-num">{f.number}</span>
                <span className="finding__text">
                  <span className="finding__head">
                    <strong>{categories[f.category] ?? f.category}</strong>
                    <span className="muted">{locationLabel(t, f.stepIndex, f.location)}</span>
                  </span>
                  {f.explanation && <span className="finding__explanation">{f.explanation}</span>}
                </span>
              </button>
              <button
                type="button"
                className="btn btn--sm btn--icon btn--ghost finding__delete"
                onClick={() => onDelete(f)}
                aria-label={t.findings.deleteLabel(f.number)}
                {...tip(t.common.delete)}
                disabled={f.id.startsWith("pending-")}
              >
                <Trash2 aria-hidden />
              </button>
            </li>
          ))}
        </ol>
      )}
      <footer className="card__footer">
        {t.findings.storedAs(<code>{FINDING.name}</code>, <code>metadata</code>)}
      </footer>
    </section>
  );
}

interface FindingFormProps {
  draft: Draft;
  label: string;
  saving: boolean;
  onSave: (category: string, explanation: string) => void;
  onCancel: () => void;
}

/** Small form that opens where the reviewer marked something. */
export function FindingForm({ draft, label, saving, onSave, onCancel }: FindingFormProps) {
  const t = useT();
  const categories = annotationTexts(t, FINDING.name).values;
  const [category, setCategory] = useState<string | null>(null);
  const [text, setText] = useState("");
  const ref = useRef<HTMLFormElement>(null);
  const [position, setPosition] = useState<CSSProperties>({ left: draft.anchor.x, top: draft.anchor.y, visibility: "hidden" });

  // Next to the pointer, kept inside the viewport.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const margin = 12;
    let left = draft.anchor.x + 12;
    let top = draft.anchor.y + 12;
    if (left + width > window.innerWidth - margin) left = Math.max(margin, draft.anchor.x - width - 12);
    if (top + height > window.innerHeight - margin) top = Math.max(margin, window.innerHeight - height - margin);
    setPosition({ left, top });
  }, [draft.anchor.x, draft.anchor.y]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  const submit = () => {
    if (category && !saving) onSave(category, text.trim());
  };

  return (
    <form
      ref={ref}
      className="finding-form"
      style={position}
      aria-label={t.findings.new}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
      }}
    >
      <p className="finding-form__title">
        <strong>{t.findings.new}</strong>
        <span className="muted">{label}</span>
      </p>
      <div className="finding-form__categories" role="radiogroup" aria-label={t.findings.category}>
        {FINDING.values.map((v, i) => (
          <button
            key={v.label}
            type="button"
            role="radio"
            aria-checked={category === v.label}
            className="choice choice--sm"
            onClick={() => setCategory(v.label)}
            autoFocus={i === 0}
          >
            {categories[v.label] ?? v.label}
          </button>
        ))}
      </div>
      <textarea className="textarea" placeholder={t.findings.commentOptional} value={text} onChange={(e) => setText(e.target.value)} rows={3} />
      <div className="finding-form__actions">
        <span className="muted finding-form__hint">
          <kbd className="kbd">{t.keys.ctrl}</kbd>
          <kbd className="kbd">↵</kbd>
        </span>
        <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
          {t.common.cancel}
        </button>
        <button type="submit" className="btn btn--sm btn--primary" disabled={!category || saving}>
          {t.common.save}
        </button>
      </div>
    </form>
  );
}
