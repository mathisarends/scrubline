import { Check, Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Action } from "../../shared/types";
import { mediaSrc } from "../api";
import { fileName } from "../format";
import { useT, type Messages } from "../i18n";
import { tip } from "../tooltip";
import { highlightClass, MarkNumber, useMarking, type Highlight } from "./marking";

type Rect = { x: number; y: number; w: number; h: number };

interface ScreenshotProps {
  url: string;
  /** Actions of the step this screenshot belongs to: their targets are drawn as rings. */
  actions: Action[];
  highlights: Highlight[];
  /** Set when markings can be drawn on this screenshot. */
  onMark?: ((rect: Rect, anchor: { x: number; y: number }) => void) | undefined;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mediaName = (url: string, t: Messages) => fileName(url) ?? t.screenshot.embedded;

export function Screenshot({ url, actions, highlights, onMark }: ScreenshotProps) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const marking = useMarking();
  const t = useT();

  const point = (event: PointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: clamp((event.clientX - r.left) / r.width), y: clamp((event.clientY - r.top) / r.height) };
  };

  const dragRect = drag && { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) };

  return (
    <figure className="shot">
      <div
        ref={frame}
        className={`shot__frame${onMark ? " shot__frame--marking" : ""}`}
        style={size ? ({ aspectRatio: `${size.w} / ${size.h}` } as CSSProperties) : undefined}
        onPointerDown={
          onMark &&
          ((e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            const p = point(e);
            setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
          })
        }
        onPointerMove={(e) => {
          if (!drag) return;
          const p = point(e);
          setDrag({ ...drag, x1: p.x, y1: p.y });
        }}
        onPointerUp={(e) => {
          if (!drag || !dragRect) return;
          setDrag(null);
          // A click without dragging marks a small area around the point.
          const rect = dragRect.w < 0.01 || dragRect.h < 0.01 ? { x: clamp(drag.x0 - 0.05), y: clamp(drag.y0 - 0.04), w: 0.1, h: 0.08 } : dragRect;
          onMark?.({ ...rect, w: Math.min(rect.w, 1 - rect.x), h: Math.min(rect.h, 1 - rect.y) }, { x: e.clientX, y: e.clientY });
        }}
        onPointerCancel={() => setDrag(null)}
      >
        {failed ? (
          <div className="shot__missing muted">{t.screenshot.unavailable}</div>
        ) : (
          <img
            src={mediaSrc(url)}
            alt=""
            loading="lazy"
            draggable={false}
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => setFailed(true)}
          />
        )}
        <Overlays actions={actions} highlights={highlights} hot={marking.hot} />
        {dragRect && <span className="shot__drag" style={rectStyle(dragRect)} />}
      </div>
      <figcaption className="shot__caption">
        <span className="shot__file mono truncate" {...tip(url.startsWith("data:") ? null : url)}>
          {!failed && <Check aria-hidden />}
          {mediaName(url, t)}
        </span>
        {size && (
          <span className="num muted">
            {size.w} × {size.h}
          </span>
        )}
        <button type="button" className="btn btn--sm btn--icon" onClick={() => setOpen(true)} aria-label={t.screenshot.enlargeLabel} {...tip(t.screenshot.enlarge)}>
          <Maximize2 aria-hidden />
        </button>
      </figcaption>
      {open && <Lightbox url={url} actions={actions} highlights={highlights} onClose={() => setOpen(false)} />}
    </figure>
  );
}

const rectStyle = (r: Rect): CSSProperties => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

function Overlays({ actions, highlights, hot }: { actions: Action[]; highlights: Highlight[]; hot: string | null }) {
  const marking = useMarking();
  return (
    <>
      {actions
        .filter((a) => a.target)
        .map((a, i) => (
          <span key={i} className="target-ring target-ring--sm" style={{ left: `${a.target!.x * 100}%`, top: `${a.target!.y * 100}%` }} {...tip(`${a.name} ${a.targetLabel ?? ""}`.trim())} />
        ))}
      {highlights.map((h) =>
        h.location.kind === "screenshot" ? (
          <span key={h.id} className={`shot__mark ${highlightClass({ ...marking, hot }, h)}`} style={rectStyle(h.location.rect)} data-finding={h.id}>
            <MarkNumber highlight={h} small />
          </span>
        ) : null,
      )}
    </>
  );
}

function Lightbox({ url, actions, highlights, onClose }: ScreenshotProps & { onClose: () => void }) {
  const marking = useMarking();
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="lightbox" role="dialog" aria-modal aria-label={mediaName(url, t)} onClick={onClose}>
      <div className="lightbox__body" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox__frame">
          <img src={mediaSrc(url)} alt="" />
          <Overlays actions={actions} highlights={highlights} hot={marking.hot} />
        </div>
        <div className="lightbox__bar">
          <span className="mono">{mediaName(url, t)}</span>
          <a className="link-quiet" href={mediaSrc(url)} target="_blank" rel="noreferrer">
            {t.screenshot.openOriginal}
          </a>
          <button type="button" className="btn btn--sm btn--icon" onClick={onClose} aria-label={t.common.close} autoFocus>
            <X aria-hidden />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
