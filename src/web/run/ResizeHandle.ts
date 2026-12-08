import { html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import type { Ref } from "lit/directives/ref.js";
import { LightElement } from "../elements";
import { translations } from "../i18n";

export interface ResizeHandleProps {
  label: string;
  /** The panel this handle resizes. */
  panel: Ref<HTMLElement>;
  /** Which edge of the panel the handle sits on: dragging away from the panel widens it. */
  edge: "end" | "start";
  min: number;
  /** Largest width that still leaves the other panels their minimum. */
  max: () => number;
  /** Previews the width directly during the drag. */
  onPreview: (width: number) => void;
  /** The final width, or null to go back to the default (double-click). */
  onCommit: (width: number | null) => void;
  className?: string;
}

/** A vertical splitter between two panels: drag, arrow keys (Shift: bigger steps), double-click resets. */
@customElement("scrub-resize-handle")
class ResizeHandle extends LightElement {
  @property({ attribute: false }) props!: ResizeHandleProps;
  @state() private current: number | undefined;
  @state() private active = false;
  private drag: { x: number; start: number; width: number } | null = null;
  private observer?: ResizeObserver;

  override connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) this.observePanel();
  }

  override disconnectedCallback() {
    this.observer?.disconnect();
    this.clearDrag();
    super.disconnectedCallback();
  }

  protected override firstUpdated() {
    this.observePanel();
  }

  private observePanel() {
    const panel = this.props.panel.value;
    if (!panel) return;
    this.observer = new ResizeObserver(([entry]) => {
      if (entry) this.current = Math.round(entry.borderBoxSize[0]?.inlineSize ?? entry.contentRect.width);
    });
    this.observer.observe(panel);
  }

  private clearDrag() {
    if (!this.drag) return;
    this.drag = null;
    this.active = false;
    document.documentElement.classList.remove("is-resizing");
  }

  protected override render() {
    const { label, panel, edge, min, max, onPreview, onCommit, className = "" } = this.props;
    const t = translations();
    const measure = () => Math.round(panel.value?.getBoundingClientRect().width ?? min);
    const clamp = (w: number) => Math.round(Math.min(Math.max(min, w), Math.max(min, max())));
    const direction = edge === "end" ? 1 : -1;

    const end = () => {
      const d = this.drag;
      if (!d) return;
      this.clearDrag();
      if (d.width !== d.start) onCommit(d.width);
    };

    return html`<div
      role="separator"
      aria-orientation="vertical"
      aria-label=${label}
      aria-valuenow=${ifDefined(this.current)}
      aria-valuemin=${min}
      tabindex=${0}
      data-tooltip=${t.run.resizeHint(label)}
      class=${`resize-handle ${className}${this.active ? " is-active" : ""}`}
      @pointerdown=${(e: PointerEvent) => {
        if (e.button !== 0) return;
        e.preventDefault();
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        const start = measure();
        this.drag = { x: e.clientX, start, width: start };
        this.active = true;
        document.documentElement.classList.add("is-resizing");
      }}
      @pointermove=${(e: PointerEvent) => {
        const d = this.drag;
        if (!d) return;
        const next = clamp(d.start + (e.clientX - d.x) * direction);
        if (next === d.width) return;
        d.width = next;
        onPreview(next);
      }}
      @pointerup=${end}
      @pointercancel=${end}
      @lostpointercapture=${end}
      @dblclick=${() => onCommit(null)}
      @keydown=${(e: KeyboardEvent) => {
        const sign = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        if (!sign) return;
        // Arrows resize here instead of switching steps.
        e.preventDefault();
        onCommit(clamp(measure() + sign * direction * (e.shiftKey ? 80 : 20)));
      }}
    ></div>`;
  }
}
