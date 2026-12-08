import { Check, Maximize2, X } from "lucide-static";
import { html, render } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { styleMap } from "lit/directives/style-map.js";
import { LightElement } from "../elements";
import { icon } from "../icons";
import type { Action } from "../../shared/types";
import { mediaSrc } from "../api";
import { fileName } from "../format";
import { translations, type Messages } from "../i18n";
import { highlightClass, markNumber, type Highlight } from "./marking";

type Rect = { x: number; y: number; w: number; h: number };

export interface ScreenshotProps {
  hot: string | null;
  url: string;
  /** Actions of the step this screenshot belongs to: their targets are drawn as rings. */
  actions: Action[];
  highlights: Highlight[];
  /** Set when markings can be drawn on this screenshot. */
  onMark?: ((rect: Rect, anchor: { x: number; y: number }) => void) | undefined;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mediaName = (url: string, t: Messages) => fileName(url) ?? t.screenshot.embedded;

function rectangle(drag: { x0: number; y0: number; x1: number; y1: number }): Rect {
  return {
    x: Math.min(drag.x0, drag.x1),
    y: Math.min(drag.y0, drag.y1),
    w: Math.abs(drag.x1 - drag.x0),
    h: Math.abs(drag.y1 - drag.y0),
  };
}

@customElement("scrub-screenshot")
class Screenshot extends LightElement {
  @property({ attribute: false }) props!: ScreenshotProps;
  @state() private size: { w: number; h: number } | null = null;
  @state() private failed = false;
  @state() private open = false;
  @state() private drag: { x0: number; y0: number; x1: number; y1: number } | null = null;
  private overlay?: HTMLDivElement;

  override disconnectedCallback() {
    this.closeLightbox();
    super.disconnectedCallback();
  }

  private readonly closeLightbox = () => {
    document.removeEventListener("keydown", this.onKey, true);
    this.overlay?.remove();
    this.overlay = undefined;
    this.open = false;
  };

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      this.closeLightbox();
    }
  };

  protected override updated() {
    if (!this.open) return;
    const mounted = this.overlay !== undefined;
    if (!this.overlay) {
      this.overlay = document.createElement("div");
      document.body.append(this.overlay);
      document.addEventListener("keydown", this.onKey, true);
    }
    render(lightbox(this.props, this.closeLightbox), this.overlay);
    if (!mounted) this.overlay.querySelector("button")?.focus({ preventScroll: true });
  }

  protected override render() {
    const { url, actions, highlights, onMark, hot } = this.props;
    const { size, failed, drag } = this;
    const t = translations();
    const dragRect = drag && rectangle(drag);

    return html`<figure class="shot">
      <div
        class=${`shot__frame${onMark ? " shot__frame--marking" : ""}`}
        style=${styleMap({ aspectRatio: size ? `${size.w} / ${size.h}` : undefined })}
        @pointerdown=${
          onMark &&
          ((e: PointerEvent) => {
            if (e.button !== 0) return;
            e.preventDefault();
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            const p = point(e);
            this.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
          })
        }
        @pointermove=${(e: PointerEvent) => {
          if (!this.drag) return;
          const p = point(e);
          this.drag = { ...this.drag, x1: p.x, y1: p.y };
        }}
        @pointerup=${(e: PointerEvent) => {
          const selection = this.drag;
          if (!selection || !onMark) return;
          this.drag = null;
          const end = point(e);
          const bounds = rectangle({ ...selection, x1: end.x, y1: end.y });
          // A click without dragging marks a small area around the point.
          const rect =
            bounds.w < 0.01 || bounds.h < 0.01 ? { x: clamp(selection.x0 - 0.05), y: clamp(selection.y0 - 0.04), w: 0.1, h: 0.08 } : bounds;
          onMark({ ...rect, w: Math.min(rect.w, 1 - rect.x), h: Math.min(rect.h, 1 - rect.y) }, { x: e.clientX, y: e.clientY });
        }}
        @pointercancel=${() => (this.drag = null)}
        @lostpointercapture=${() => (this.drag = null)}
      >
        ${
          failed
            ? html`<div class="shot__missing muted">${t.screenshot.unavailable}</div>`
            : html`<img
                src=${mediaSrc(url)}
                alt=""
                loading="lazy"
                draggable=${false}
                @load=${(e: Event) => (this.size = { w: (e.currentTarget as HTMLImageElement).naturalWidth, h: (e.currentTarget as HTMLImageElement).naturalHeight })}
                @error=${() => (this.failed = true)}
              />`
        }
        ${overlays({ actions, highlights, hot })}
        ${dragRect ? html`<span class="shot__drag" style=${styleMap(rectStyle(dragRect))}></span>` : null}
      </div>
      <figcaption class="shot__caption">
        <span class="shot__file mono truncate" data-tooltip=${ifDefined(url.startsWith("data:") ? undefined : url)}>
          ${!failed ? icon(Check) : null} ${mediaName(url, t)}
        </span>
        ${size ? html`<span class="num muted"> ${size.w} × ${size.h} </span>` : null}
        <button
          type="button"
          class="btn btn--sm btn--icon"
          @click=${() => (this.open = true)}
          aria-label=${t.screenshot.enlargeLabel}
          data-tooltip=${t.screenshot.enlarge}
        >
          ${icon(Maximize2)}
        </button>
      </figcaption>
    </figure>`;
  }
}

function point(event: PointerEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
}

const rectStyle = (r: Rect) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

function overlays({ actions, highlights, hot }: { actions: Action[]; highlights: Highlight[]; hot: string | null }) {
  return html`
    ${actions
      .filter((a) => a.target)
      .map(
        (a) =>
          html`<span
            class="target-ring target-ring--sm"
            style=${styleMap({ left: `${a.target!.x * 100}%`, top: `${a.target!.y * 100}%` })}
            data-tooltip=${`${a.name} ${a.targetLabel ?? ""}`.trim()}
          ></span>`,
      )}
    ${highlights.map((h) =>
      h.location.kind === "screenshot"
        ? html`<span class=${`shot__mark ${highlightClass(hot, h)}`} style=${styleMap(rectStyle(h.location.rect))} data-finding=${h.id}>
            ${markNumber({ highlight: h, small: true })}
          </span>`
        : null,
    )}
  `;
}

function lightbox({ url, actions, highlights, hot }: ScreenshotProps, onClose: () => void) {
  const t = translations();
  return html`<div class="lightbox" role="dialog" aria-modal="true" aria-label=${mediaName(url, t)} @click=${onClose}>
    <div class="lightbox__body" @click=${(e: MouseEvent) => e.stopPropagation()}>
      <div class="lightbox__frame">
        <img src=${mediaSrc(url)} alt="" />
        ${overlays({ actions, highlights, hot })}
      </div>
      <div class="lightbox__bar">
        <span class="mono">${mediaName(url, t)}</span>
        <a class="link-quiet" href=${mediaSrc(url)} target="_blank" rel="noreferrer"> ${t.screenshot.openOriginal} </a>
        <button type="button" class="btn btn--sm btn--icon" @click=${onClose} aria-label=${t.common.close}>${icon(X)}</button>
      </div>
    </div>
  </div>`;
}
