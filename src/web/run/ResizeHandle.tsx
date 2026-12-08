import { useEffect, useRef, useState, type RefObject } from "react";
import { useT } from "../i18n";
import { tip } from "../tooltip";

interface ResizeHandleProps {
  label: string;
  /** The panel this handle resizes. */
  panel: RefObject<HTMLElement | null>;
  /** Which edge of the panel the handle sits on: dragging away from the panel widens it. */
  edge: "end" | "start";
  min: number;
  /** Largest width that still leaves the other panels their minimum. */
  max: () => number;
  /** Called on every pointer move; should restyle without a React render. */
  onPreview: (width: number) => void;
  /** The final width, or null to go back to the default (double-click). */
  onCommit: (width: number | null) => void;
  className?: string;
}

/** A vertical splitter between two panels: drag, arrow keys (Shift: bigger steps), double-click resets. */
export function ResizeHandle({ label, panel, edge, min, max, onPreview, onCommit, className = "" }: ResizeHandleProps) {
  const t = useT();
  const drag = useRef<{ x: number; start: number; width: number } | null>(null);
  const [active, setActive] = useState(false);
  const current = usePanelWidth(panel);

  const measure = () => Math.round(panel.current?.getBoundingClientRect().width ?? min);
  const clamp = (w: number) => Math.round(Math.min(Math.max(min, w), Math.max(min, max())));
  const direction = edge === "end" ? 1 : -1;

  const end = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setActive(false);
    document.documentElement.classList.remove("is-resizing");
    if (d.width !== d.start) onCommit(d.width);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={current}
      aria-valuemin={min}
      tabIndex={0}
      {...tip(t.run.resizeHint(label))}
      className={`resize-handle ${className}${active ? " is-active" : ""}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const start = measure();
        drag.current = { x: e.clientX, start, width: start };
        setActive(true);
        document.documentElement.classList.add("is-resizing");
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const next = clamp(d.start + (e.clientX - d.x) * direction);
        if (next === d.width) return;
        d.width = next;
        onPreview(next);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={() => onCommit(null)}
      onKeyDown={(e) => {
        const sign = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        if (!sign) return;
        // Arrows resize here instead of switching steps.
        e.preventDefault();
        onCommit(clamp(measure() + sign * direction * (e.shiftKey ? 80 : 20)));
      }}
    />
  );
}

function usePanelWidth(panel: RefObject<HTMLElement | null>): number | undefined {
  const [width, setWidth] = useState<number>();
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.borderBoxSize[0]?.inlineSize ?? entry!.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [panel]);
  return width;
}
