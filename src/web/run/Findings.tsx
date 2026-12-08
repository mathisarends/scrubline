import { Plus, Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { FINDING } from "../../shared/annotations";
import { locationLabel, type Finding } from "../../shared/findings";
import { formatInt } from "../format";
import { useMarking, type Draft } from "./marking";

interface FindingsCardProps {
  findings: Finding[];
  onToggleMarking: () => void;
  onHover: (id: string | null) => void;
  onDelete: (finding: Finding) => void;
}

export function FindingsCard({ findings, onToggleMarking, onHover, onDelete }: FindingsCardProps) {
  const marking = useMarking();
  return (
    <section className="card findings" aria-label="Markierungen">
      <header className="card__header">
        <h2 className="card__title">Markierungen</h2>
        <span className="card__count">{formatInt(findings.length)}</span>
        <button type="button" className={`btn btn--sm findings__toggle${marking.active ? " btn--mark" : ""}`} onClick={onToggleMarking}>
          {marking.active ? (
            "Fertig"
          ) : (
            <>
              <Plus aria-hidden /> Markieren
            </>
          )}
        </button>
      </header>
      {findings.length === 0 ? (
        <p className="findings__empty muted">
          Noch keine Markierungen. Starte den Markier-Modus und hefte Anmerkungen an Screenshots, Zustandszeilen, Gedanken oder Tool-Calls.
        </p>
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
                    <strong>{f.title}</strong>
                    <span className="muted">{locationLabel(f)}</span>
                  </span>
                  {f.explanation && <span className="finding__explanation">{f.explanation}</span>}
                </span>
              </button>
              <button
                type="button"
                className="btn btn--sm btn--icon btn--ghost finding__delete"
                onClick={() => onDelete(f)}
                aria-label={`Markierung ${f.number} löschen`}
                title="Löschen"
                disabled={f.id.startsWith("pending-")}
              >
                <Trash2 aria-hidden />
              </button>
            </li>
          ))}
        </ol>
      )}
      <footer className="card__footer">
        Gespeichert als Span-Annotation <code>{FINDING.name}</code>, Ort in <code>metadata</code>.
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
      aria-label="Neue Markierung"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
      }}
    >
      <p className="finding-form__title">
        <strong>Neue Markierung</strong>
        <span className="muted">{label}</span>
      </p>
      <div className="finding-form__categories" role="radiogroup" aria-label="Kategorie">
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
            {v.title}
          </button>
        ))}
      </div>
      <textarea className="textarea" placeholder="Kommentar (optional)" value={text} onChange={(e) => setText(e.target.value)} rows={3} />
      <div className="finding-form__actions">
        <span className="muted finding-form__hint">
          <kbd className="kbd">Strg</kbd>
          <kbd className="kbd">↵</kbd>
        </span>
        <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
          Abbrechen
        </button>
        <button type="submit" className="btn btn--sm btn--primary" disabled={!category || saving}>
          Speichern
        </button>
      </div>
    </form>
  );
}
