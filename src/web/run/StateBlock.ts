import { ChevronDown, ChevronUp } from "lucide-static";
import { html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { LightElement } from "../elements";
import { icon } from "../icons";
import { translations } from "../i18n";
import { highlightClass, markNumber, type Highlight } from "./marking";

const COLLAPSED_LINES = 5;

export interface StateBlockProps {
  hot: string | null;
  text: string;
  /** Highlights with a state location (line numbers are 1-based). */
  highlights: Highlight[];
  onMark?: ((lines: [number, number], anchor: { x: number; y: number }) => void) | undefined;
}

/** A browser-state message: monospace lines, collapsible, with markable line ranges. */
@customElement("scrub-state-block")
class StateBlock extends LightElement {
  @property({ attribute: false }) props!: StateBlockProps;
  @state() private expanded = false;
  @state() private drag: { from: number; to: number; pointerId: number } | null = null;
  private hadHiddenMark = false;

  override disconnectedCallback() {
    this.stopDrag();
    super.disconnectedCallback();
  }

  protected override willUpdate() {
    const hiddenMark = this.props.highlights.some((h) => h.location.kind === "state" && h.location.lines[1] > COLLAPSED_LINES);
    if (hiddenMark && !this.hadHiddenMark) this.expanded = true;
    this.hadHiddenMark = hiddenMark;
  }

  private readonly finishDrag = (event: PointerEvent) => {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.stopDrag();
    if (event.type === "pointercancel") return;
    const range: [number, number] = [Math.min(drag.from, drag.to), Math.max(drag.from, drag.to)];
    this.props.onMark?.(range, { x: event.clientX, y: event.clientY });
  };

  private stopDrag() {
    document.removeEventListener("pointerup", this.finishDrag);
    document.removeEventListener("pointercancel", this.finishDrag);
    this.drag = null;
  }

  protected override render() {
    const { text, hot, highlights, onMark } = this.props;
    const { expanded, drag } = this;
    const lines = text.split("\n");
    const t = translations();
    const ranges = highlights.flatMap((h) =>
      h.location.kind === "state" ? [{ h, from: h.location.lines[0], to: h.location.lines[1] }] : [],
    );
    const collapsible = lines.length > COLLAPSED_LINES + 1;
    const showAll = expanded || !collapsible || drag !== null;
    const visible = showAll ? lines : lines.slice(0, COLLAPSED_LINES);
    const dragFrom = drag ? Math.min(drag.from, drag.to) : 0;
    const dragTo = drag ? Math.max(drag.from, drag.to) : -1;

    return html`<div class="state-block">
      <div class=${`state-block__code${showAll ? "" : " is-collapsed"}${onMark ? " is-markable" : ""}`}>
        ${visible.map((line, i) => {
          const n = i + 1;
          const covering = ranges.filter((r) => n >= r.from && n <= r.to);
          const starts = ranges.filter((r) => r.from === n);
          const hovered = covering.find((r) => hot === r.h.id);
          const cls = ["state-line"];
          if (covering.length) cls.push(highlightClass(hot, (hovered ?? covering[0]!).h));
          if (n >= dragFrom && n <= dragTo) cls.push("is-selecting");
          return html`<div
            class=${cls.join(" ")}
            data-finding=${ifDefined(starts[0]?.h.id)}
            @pointerdown=${
              onMark &&
              ((e: PointerEvent) => {
                if (e.button !== 0) return;
                e.preventDefault();
                this.drag = { from: n, to: n, pointerId: e.pointerId };
                document.addEventListener("pointerup", this.finishDrag);
                document.addEventListener("pointercancel", this.finishDrag);
              })
            }
            @pointerenter=${(e: PointerEvent) => {
              if (this.drag?.pointerId === e.pointerId) this.drag = { ...this.drag, to: n };
            }}
          >
            <span class="state-line__text">${line || " "}</span>
            ${starts.map((r) => markNumber({ highlight: r.h, small: true }))}
          </div>`;
        })}
      </div>
      ${
        collapsible
          ? html`<button type="button" class="state-block__toggle" @click=${() => (this.expanded = !expanded)}>
              ${
                expanded
                  ? html` ${t.context.collapse} ${icon(ChevronUp)} `
                  : html` ${t.context.showLines(lines.length)} ${icon(ChevronDown)} `
              }
            </button>`
          : null
      }
    </div>`;
  }
}
