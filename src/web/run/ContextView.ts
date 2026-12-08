import { ArrowRight, ChevronDown, ChevronRight, Crosshair } from "lucide-static";
import { html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { FindingLocation } from "../../shared/findings";
import type { Message, Step } from "../../shared/types";
import { formatClock } from "../format";
import { LightElement } from "../elements";
import { translations } from "../i18n";
import { icon } from "../icons";
import { countElements, estimateTokens, groupHistory, imagesOf, isStateText, textOf, type HistoryGroup } from "./history";
import { highlightsFor, type MarkingState } from "./marking";
import { response } from "./Response";
import "./Screenshot";
import type { ScreenshotProps } from "./Screenshot";
import "./StateBlock";
import type { StateBlockProps } from "./StateBlock";
import type { StepTiming } from "./timeline";

interface ContextViewProps {
  step: Step;
  steps: Step[];
  timings: StepTiming[];
  marking: MarkingState;
  onSelectStep: (index: number) => void;
}

/** "Was der Agent in Step N gesehen hat": the step's full input, regrouped per earlier step. */
export function contextView({ step, steps, timings, marking, onSelectStep }: ContextViewProps) {
  const history = groupHistory(step);
  const t = translations();

  return html`<div class="context">
    <p class="context__intro">
      <strong>${t.context.title(step.index)}</strong>
      <span class="muted"> ${t.context.messages(history.messageCount)} · ${t.context.screenshots(history.screenshotCount)} </span>
    </p>
    ${marking.active && !history.aligned ? html`<p class="context__note">${t.context.unaligned}</p>` : null}

    <ol class="context__timeline">
      ${history.system.map((m) => html`<scrub-system-prompt .props=${{ message: m }}></scrub-system-prompt>`)}
      ${history.preamble.map(
        (m, i) =>
          html`<li class="ctx-item">
            <span class="ctx-item__badge">${m.role === "user" ? "U" : m.role.charAt(0).toUpperCase()}</span>
            <div class="ctx-item__body">
              <p class="ctx-item__head">
                <strong>${i === 0 && m.role === "user" ? t.context.task : t.context.message}</strong>
                <span class="muted">${m.role}</span>
              </p>
              <p class="ctx-text">${textOf(m)}</p>
            </div>
          </li>`,
      )}
      ${repeat(
        history.groups,
        (group) => group.number,
        (group) => {
          const owner = history.aligned ? steps[group.number - 1] : undefined;
          return groupItem({
            group,
            owner,
            timing: owner ? timings[owner.index - 1] : undefined,
            isCurrent: group.number === step.index && history.aligned,
            marking,
            onSelectStep,
          });
        },
      )}
    </ol>
  </div>`;
}

@customElement("scrub-system-prompt")
class SystemPrompt extends LightElement {
  @property({ attribute: false }) props!: { message: Message };
  @state() private open = false;

  protected override render() {
    const { message } = this.props;
    const { open } = this;
    const t = translations();
    const text = textOf(message);
    return html`<li class="ctx-item">
      <span class="ctx-item__badge">S</span>
      <div class="ctx-item__body">
        <button type="button" class="ctx-item__head ctx-item__toggle" @click=${() => (this.open = !open)} aria-expanded=${open}>
          <strong>${t.context.systemPrompt}</strong>
          <span class="muted">system · ${t.context.approxTokens(estimateTokens(text))}</span>
          ${open ? icon(ChevronDown) : icon(ChevronRight)}
        </button>
        ${open ? html`<pre class="ctx-pre">${text}</pre>` : null}
      </div>
    </li>`;
  }
}

interface GroupItemProps {
  group: HistoryGroup;
  /** The step this group belongs to, when the history is aligned. */
  owner: Step | undefined;
  timing: StepTiming | undefined;
  isCurrent: boolean;
  marking: MarkingState;
  onSelectStep: (index: number) => void;
}

function groupItem({ group, owner, timing, isCurrent, marking, onSelectStep }: GroupItemProps) {
  const t = translations();
  const highlights = owner ? highlightsFor(marking, owner.index) : [];
  const saved = owner ? (marking.byStep.get(owner.index)?.length ?? 0) : 0;
  const images = imagesOf(group.inputs);
  const canMark = marking.active && owner !== undefined;

  const mark = canMark
    ? (location: FindingLocation, anchor: { x: number; y: number }) =>
        marking.start({ stepIndex: owner.index, spanId: owner.spanId, location, anchor })
    : undefined;
  const stateMessages = group.inputs.filter((m) => isStateText(textOf(m)));
  const firstState = stateMessages[0];

  return html`<li class=${`ctx-item ctx-group${isCurrent ? " is-current" : ""}`} data-step=${group.number}>
    <span class="ctx-item__badge ctx-item__badge--num">${group.number}</span>
    <div class="ctx-item__body">
      <div class="ctx-group__head">
        <strong>${t.step.title(group.number)}</strong>
        ${timing ? html`<span class="muted num">${formatClock(timing.start)}</span>` : null}
        ${saved > 0 ? html`<span class="mark-pill">${t.findings.count(saved)}</span>` : null}
        ${
          canMark
            ? html`<button
                type="button"
                class="btn btn--sm btn--ghost ctx-group__mark"
                @click=${(e: MouseEvent) => mark!({ kind: "step" }, { x: e.clientX, y: e.clientY })}
              >
                ${icon(Crosshair)} ${t.context.markStep}
              </button>`
            : null
        }
        ${
          owner && !isCurrent
            ? html`<button type="button" class="ctx-group__goto" @click=${() => onSelectStep(owner.index)}>
                ${t.context.goTo(owner.index)} ${icon(ArrowRight)}
              </button>`
            : null
        }
        ${isCurrent ? html`<span class="ctx-group__current">${t.context.current}</span>` : null}
      </div>

      <div class=${`ctx-group__grid${images.length ? "" : " ctx-group__grid--text"}`}>
        ${
          images.length > 0
            ? html`<div class="ctx-group__shots">
                ${repeat(
                  images,
                  (url, index) => index + ":" + url,
                  (url) =>
                    html`<scrub-screenshot
                      .props=${{ url, hot: marking.hot, actions: owner?.actions ?? [], highlights: highlights.filter((h) => h.location.kind === "screenshot" && (h.location.imageUrl === url || images.length === 1)), onMark: mark && ((rect, anchor) => mark({ kind: "screenshot", imageUrl: url, rect }, anchor)) } satisfies ScreenshotProps}
                    ></scrub-screenshot>`,
                )}
              </div>`
            : null
        }
        <div class="ctx-group__messages">
          ${group.inputs.map((m) => {
            const text = textOf(m);
            if (!text) return null;
            const state = isStateText(text);
            const elements = state ? countElements(text) : 0;
            return html`<div class="ctx-msg">
              <p class="ctx-msg__head">
                <strong>${m.role}</strong>
                <span class="muted">${state ? t.context.state(elements) : t.context.message}</span>
              </p>
              ${state ? html`<scrub-state-block .props=${{ text, hot: marking.hot, highlights: m === firstState ? highlights.filter((h) => h.location.kind === "state") : [], onMark: m === firstState && mark ? (lines, anchor) => mark({ kind: "state", lines }, anchor) : undefined } satisfies StateBlockProps}></scrub-state-block>` : html`<p class="ctx-text ctx-text--boxed">${text}</p>`}
            </div>`;
          })}
          ${
            group.response
              ? html`<div class="ctx-msg">
                  <p class="ctx-msg__head">
                    <strong>assistant</strong>
                    <span class="muted">${t.context.responseFrom(group.number)}</span>
                  </p>
                  ${response({ message: group.response, highlights, hot: marking.hot, onMark: mark })}
                </div>`
              : null
          }
          ${group.results.map(
            (m) =>
              html`<div class="ctx-msg">
                <p class="ctx-msg__head">
                  <strong>${m.role}</strong>
                  <span class="muted">${m.role === "tool" ? t.context.result : t.context.message}</span>
                </p>
                <p class="ctx-text ctx-text--boxed mono">${textOf(m)}</p>
              </div>`,
          )}
        </div>
      </div>
    </div>
  </li>`;
}
