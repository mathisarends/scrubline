import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { LightElement } from "./elements";

/** One layer for hover and keyboard-focus tooltips on elements with data-tooltip. */
const DELAY_MS = 450;
const WARM_MS = 400;
const GAP = 6;
const MARGIN = 6;

interface Shown {
  label: string;
  keys: string[];
  anchor: DOMRect;
}

@customElement("scrub-tooltip")
class TooltipLayer extends LightElement {
  @state() private shown: Shown | null = null;
  private timer = 0;
  private current: HTMLElement | null = null;
  private closedAt = -Infinity;
  private dismissed: HTMLElement | null = null;

  override connectedCallback() {
    super.connectedCallback();
    document.addEventListener("pointerover", this.onOver);
    document.addEventListener("pointerout", this.onOut);
    document.addEventListener("pointerdown", this.onDown, true);
    document.addEventListener("focusin", this.onFocus);
    document.addEventListener("focusout", this.close);
    document.addEventListener("keydown", this.onKey, true);
    window.addEventListener("scroll", this.close, true);
    window.addEventListener("blur", this.close);
  }

  override disconnectedCallback() {
    document.removeEventListener("pointerover", this.onOver);
    document.removeEventListener("pointerout", this.onOut);
    document.removeEventListener("pointerdown", this.onDown, true);
    document.removeEventListener("focusin", this.onFocus);
    document.removeEventListener("focusout", this.close);
    document.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("scroll", this.close, true);
    window.removeEventListener("blur", this.close);
    this.close();
    super.disconnectedCallback();
  }

  private target(node: EventTarget | null) {
    return node instanceof Element ? node.closest<HTMLElement>("[data-tooltip]") : null;
  }

  private open(el: HTMLElement) {
    const label = el.dataset.tooltip;
    if (!label || !el.isConnected) return;
    this.shown = { label, keys: el.dataset.tooltipKeys?.split(" ") ?? [], anchor: el.getBoundingClientRect() };
  }

  private readonly close = () => {
    window.clearTimeout(this.timer);
    if (this.current) this.closedAt = performance.now();
    this.current = null;
    this.shown = null;
  };

  private readonly onOver = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    const el = this.target(event.target);
    if (el === this.current || (el && el === this.dismissed)) return;
    this.dismissed = null;
    this.close();
    if (!el) return;
    this.current = el;
    const warm = performance.now() - this.closedAt < WARM_MS;
    this.timer = window.setTimeout(() => this.open(el), warm ? 0 : DELAY_MS);
  };

  private readonly onOut = (event: PointerEvent) => {
    if (!event.relatedTarget) this.close();
  };

  private readonly onFocus = (event: FocusEvent) => {
    const el = this.target(event.target);
    if (!el || !(event.target as Element).matches(":focus-visible")) return;
    window.clearTimeout(this.timer);
    this.current = el;
    this.open(el);
  };

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") this.close();
  };

  private readonly onDown = (event: PointerEvent) => {
    this.dismissed = this.target(event.target);
    this.close();
  };

  protected override updated() {
    const el = this.querySelector<HTMLElement>(".tooltip");
    if (!el || !this.shown) return;
    const { anchor } = this.shown;
    const { width, height } = el.getBoundingClientRect();
    const above = anchor.top - GAP - height >= MARGIN;
    const top = above ? anchor.top - GAP - height : anchor.bottom + GAP;
    const left = Math.min(Math.max(MARGIN, anchor.left + anchor.width / 2 - width / 2), window.innerWidth - width - MARGIN);
    Object.assign(el.style, { top: `${top}px`, left: `${left}px`, transformOrigin: above ? "bottom center" : "top center" });
  }

  protected override render() {
    if (!this.shown) return nothing;
    const { label, keys } = this.shown;
    return html`<div class="tooltip" role="tooltip">
      <span>${label}</span>
      ${keys.length ? html`<span class="tooltip__keys">${keys.map((key) => html`<kbd class="kbd">${key}</kbd>`)}</span>` : nothing}
    </div>`;
  }
}
