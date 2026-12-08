import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

/**
 * Tooltips for any element with `data-tooltip` (and optionally
 * `data-tooltip-keys`, space separated). One listener for the whole page:
 * they appear after a short rest, at once while moving between controls,
 * and immediately on keyboard focus. Use `tip()` to set the attributes.
 */

const DELAY_MS = 450;
/** After a tooltip closed, the next one opens without delay for this long. */
const WARM_MS = 400;
const GAP = 6;
const MARGIN = 6;

export function tip(label: string | null | undefined, keys?: string[]): Record<string, string> {
  if (!label) return {};
  return keys?.length ? { "data-tooltip": label, "data-tooltip-keys": keys.join(" ") } : { "data-tooltip": label };
}

interface Shown {
  label: string;
  keys: string[];
  anchor: DOMRect;
}

export function TooltipLayer() {
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    let timer = 0;
    let current: HTMLElement | null = null;
    let closedAt = -Infinity;
    // A click dismisses the tooltip until the pointer leaves that control.
    let dismissed: HTMLElement | null = null;

    const open = (el: HTMLElement) => {
      const label = el.dataset.tooltip;
      if (!label || !el.isConnected) return;
      setShown({ label, keys: el.dataset.tooltipKeys?.split(" ") ?? [], anchor: el.getBoundingClientRect() });
    };
    const close = () => {
      window.clearTimeout(timer);
      if (current) closedAt = performance.now();
      current = null;
      setShown(null);
    };
    const target = (node: EventTarget | null) => (node instanceof Element ? node.closest<HTMLElement>("[data-tooltip]") : null);

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = target(e.target);
      if (el === current || (el && el === dismissed)) return;
      dismissed = null;
      close();
      if (!el) return;
      current = el;
      const warm = performance.now() - closedAt < WARM_MS;
      timer = window.setTimeout(() => open(el), warm ? 0 : DELAY_MS);
    };
    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) close();
    };
    const onFocus = (e: FocusEvent) => {
      const el = target(e.target);
      if (!el || !(e.target as Element).matches(":focus-visible")) return;
      window.clearTimeout(timer);
      current = el;
      open(el);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const onDown = (e: PointerEvent) => {
      dismissed = target(e.target);
      close();
    };

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", close);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("blur", close);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", close);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("blur", close);
    };
  }, []);

  return shown ? createPortal(<Tooltip {...shown} />, document.body) : null;
}

/** Above the anchor, below when there is no room; kept inside the viewport. */
function Tooltip({ label, keys, anchor }: Shown) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const above = anchor.top - GAP - height >= MARGIN;
    const top = above ? anchor.top - GAP - height : anchor.bottom + GAP;
    const left = Math.min(Math.max(MARGIN, anchor.left + anchor.width / 2 - width / 2), window.innerWidth - width - MARGIN);
    setStyle({ top, left, transformOrigin: above ? "bottom center" : "top center" });
  }, [anchor, label]);

  return (
    <div ref={ref} className="tooltip" role="tooltip" style={style}>
      <span>{label}</span>
      {keys.length > 0 && (
        <span className="tooltip__keys">
          {keys.map((key) => (
            <kbd key={key} className="kbd">
              {key}
            </kbd>
          ))}
        </span>
      )}
    </div>
  );
}
