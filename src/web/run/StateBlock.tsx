import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../i18n";
import { highlightClass, MarkNumber, useMarking, type Highlight } from "./marking";

const COLLAPSED_LINES = 5;

interface StateBlockProps {
  text: string;
  /** Highlights with a state location (line numbers are 1-based). */
  highlights: Highlight[];
  onMark?: ((lines: [number, number], anchor: { x: number; y: number }) => void) | undefined;
}

/** A browser-state message: monospace lines, collapsible, with markable line ranges. */
export function StateBlock({ text, highlights, onMark }: StateBlockProps) {
  const lines = text.split("\n");
  const marking = useMarking();
  const t = useT();
  const ranges = highlights.flatMap((h) => (h.location.kind === "state" ? [{ h, from: h.location.lines[0], to: h.location.lines[1] }] : []));
  const needsAll = ranges.some((r) => r.to > COLLAPSED_LINES);
  const [expanded, setExpanded] = useState(needsAll);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const collapsible = lines.length > COLLAPSED_LINES + 1;
  const showAll = expanded || !collapsible || drag !== null;

  // Open the block when a marking further down appears (saved or revealed).
  useEffect(() => {
    if (needsAll) setExpanded(true);
  }, [needsAll]);

  useEffect(() => {
    if (!drag) return;
    const finish = (e: PointerEvent) => {
      const range: [number, number] = [Math.min(drag.from, drag.to), Math.max(drag.from, drag.to)];
      setDrag(null);
      onMark?.(range, { x: e.clientX, y: e.clientY });
    };
    document.addEventListener("pointerup", finish, { once: true });
    return () => document.removeEventListener("pointerup", finish);
  }, [drag, onMark]);

  const visible = showAll ? lines : lines.slice(0, COLLAPSED_LINES);
  const dragFrom = drag ? Math.min(drag.from, drag.to) : 0;
  const dragTo = drag ? Math.max(drag.from, drag.to) : -1;

  return (
    <div className="state-block">
      <div className={`state-block__code${showAll ? "" : " is-collapsed"}${onMark ? " is-markable" : ""}`}>
        {visible.map((line, i) => {
          const n = i + 1;
          const covering = ranges.filter((r) => n >= r.from && n <= r.to);
          const starts = ranges.filter((r) => r.from === n);
          const hot = covering.find((r) => marking.hot === r.h.id);
          const cls = ["state-line"];
          if (covering.length) cls.push(highlightClass(marking, (hot ?? covering[0]!).h));
          if (n >= dragFrom && n <= dragTo) cls.push("is-selecting");
          return (
            <div
              key={i}
              className={cls.join(" ")}
              data-finding={starts[0]?.h.id}
              onPointerDown={
                onMark &&
                ((e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  setDrag({ from: n, to: n });
                })
              }
              onPointerEnter={() => drag && setDrag({ ...drag, to: n })}
            >
              <span className="state-line__text">{line || " "}</span>
              {starts.map((r) => (
                <MarkNumber key={r.h.id} highlight={r.h} small />
              ))}
            </div>
          );
        })}
      </div>
      {collapsible && (
        <button type="button" className="state-block__toggle" onClick={() => setExpanded(!expanded)}>
          {expanded ? (
            <>
              {t.context.collapse} <ChevronUp aria-hidden />
            </>
          ) : (
            <>
              {t.context.showLines(lines.length)} <ChevronDown aria-hidden />
            </>
          )}
        </button>
      )}
    </div>
  );
}
