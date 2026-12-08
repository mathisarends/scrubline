import { html } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import type { FindingLocation } from "../../shared/findings";
import type { Message, ToolCall } from "../../shared/types";
import { formatArgValue } from "../format";
import { translations } from "../i18n";
import { kindBadge } from "../ui";
import { reasoningOf, textOf } from "./history";
import { highlightClass, markNumber, type Highlight } from "./marking";

interface ResponseProps {
  message: Message;
  hot: string | null;
  highlights: Highlight[];
  onMark?: ((location: FindingLocation, anchor: { x: number; y: number }) => void) | undefined;
}

/** The agent's answer in a step: its thought and the tool calls it made. */
export function response({ message, hot, highlights, onMark }: ResponseProps) {
  const t = translations();
  const text = textOf(message);
  const reasoning = reasoningOf(message);
  const calls = message.toolCalls.length ? message.toolCalls : message.parts.flatMap((p) => (p.type === "tool_use" ? [p.toolCall] : []));
  const thoughtMarks = highlights.filter((h) => h.location.kind === "thought");
  const hotThought = thoughtMarks.find((h) => h.id === hot) ?? thoughtMarks[0];

  return html`<div class="response">
    ${
      reasoning
        ? html`<details class="response__reasoning">
            <summary>${t.context.reasoning}</summary>
            <p>${reasoning}</p>
          </details>`
        : null
    }
    ${
      text
        ? html`<p
            class=${`thought${hotThought ? ` ${highlightClass(hot, hotThought)}` : ""}${onMark ? " is-markable" : ""}`}
            data-finding=${ifDefined(thoughtMarks[0]?.id)}
            @click=${onMark && ((e: MouseEvent) => onMark({ kind: "thought" }, { x: e.clientX, y: e.clientY }))}
          >
            <span class="thought__text">${text}</span>
            ${
              thoughtMarks.length > 0
                ? html`<span class="thought__marks"> ${thoughtMarks.map((h) => markNumber({ highlight: h }))} </span>`
                : null
            }
          </p>`
        : null
    }
    ${
      calls.length > 0
        ? html`<div class="toolcalls">
            <span class="toolcalls__label">${t.context.toolCalls(calls.length)}</span>
            ${calls.map((call, index) => toolCallRow({ call, index, hot, highlights, onMark }))}
          </div>`
        : null
    }
    ${!text && calls.length === 0 && !reasoning ? html`<p class="muted">${t.context.emptyResponse}</p>` : null}
  </div>`;
}

function toolCallRow({
  call,
  index,
  hot,
  highlights,
  onMark,
}: {
  call: ToolCall;
  index: number;
  hot: string | null;
  highlights: Highlight[];
  onMark: ResponseProps["onMark"];
}) {
  const mine = highlights.filter((h) => h.location.kind === "tool_call" && h.location.callIndex === index);
  const whole = mine.filter((h) => h.location.kind === "tool_call" && !h.location.param);
  const params =
    call.arguments && typeof call.arguments === "object" && !Array.isArray(call.arguments)
      ? Object.entries(call.arguments as Record<string, unknown>)
      : null;
  const mark = (param: string | undefined) =>
    onMark &&
    ((e: { clientX: number; clientY: number; stopPropagation(): void }) => {
      e.stopPropagation();
      onMark(
        { kind: "tool_call", callIndex: index, name: call.name, ...(call.id ? { toolCallId: call.id } : {}), ...(param ? { param } : {}) },
        { x: e.clientX, y: e.clientY },
      );
    });

  return html`<div
    class=${`toolcall${whole[0] ? ` ${highlightClass(hot, whole.find((h) => h.id === hot) ?? whole[0])}` : ""}${onMark ? " is-markable" : ""}`}
    data-finding=${ifDefined(whole[0]?.id)}
  >
    ${kindBadge({ kind: "tool" })}
    <button type="button" class="toolcall__name mono" @click=${mark(undefined)} ?disabled=${!onMark} tabindex=${onMark ? 0 : -1}>
      ${call.name}
    </button>
    ${
      params
        ? params.map(([key, value]) => {
            const pm = mine.filter((h) => h.location.kind === "tool_call" && h.location.param === key);
            return html`<button
              type="button"
              class=${`toolcall__param mono${pm[0] ? ` ${highlightClass(hot, pm.find((h) => h.id === hot) ?? pm[0])}` : ""}`}
              @click=${mark(key)}
              ?disabled=${!onMark}
              tabindex=${onMark ? 0 : -1}
              data-finding=${ifDefined(pm[0]?.id)}
            >
              <span class="toolcall__key">${key}</span> <span class="toolcall__value">${formatArgValue(value)}</span>
              ${pm.map((h) => markNumber({ highlight: h, small: true }))}
            </button>`;
          })
        : html`<span class="toolcall__param mono">${formatArgValue(call.arguments)}</span>`
    }
    ${whole.length > 0 ? html`<span class="toolcall__marks"> ${whole.map((h) => markNumber({ highlight: h, small: true }))} </span>` : null}
  </div>`;
}
