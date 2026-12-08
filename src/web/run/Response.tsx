import type { FindingLocation } from "../../shared/findings";
import type { Message, ToolCall } from "../../shared/types";
import { formatArgValue } from "../format";
import { useT } from "../i18n";
import { KindBadge } from "../ui";
import { reasoningOf, textOf } from "./history";
import { highlightClass, MarkNumber, useMarking, type Highlight } from "./marking";

interface ResponseProps {
  message: Message;
  highlights: Highlight[];
  onMark?: ((location: FindingLocation, anchor: { x: number; y: number }) => void) | undefined;
}

/** The agent's answer in a step: its thought and the tool calls it made. */
export function Response({ message, highlights, onMark }: ResponseProps) {
  const marking = useMarking();
  const t = useT();
  const text = textOf(message);
  const reasoning = reasoningOf(message);
  const calls = message.toolCalls.length ? message.toolCalls : message.parts.flatMap((p) => (p.type === "tool_use" ? [p.toolCall] : []));
  const thoughtMarks = highlights.filter((h) => h.location.kind === "thought");
  const hotThought = thoughtMarks.find((h) => h.id === marking.hot) ?? thoughtMarks[0];

  return (
    <div className="response">
      {reasoning && (
        <details className="response__reasoning">
          <summary>{t.context.reasoning}</summary>
          <p>{reasoning}</p>
        </details>
      )}
      {text && (
        <p
          className={`thought${hotThought ? ` ${highlightClass(marking, hotThought)}` : ""}${onMark ? " is-markable" : ""}`}
          data-finding={thoughtMarks[0]?.id}
          onClick={onMark && ((e) => onMark({ kind: "thought" }, { x: e.clientX, y: e.clientY }))}
        >
          <span className="thought__text">{text}</span>
          {thoughtMarks.length > 0 && (
            <span className="thought__marks">
              {thoughtMarks.map((h) => (
                <MarkNumber key={h.id} highlight={h} />
              ))}
            </span>
          )}
        </p>
      )}
      {calls.length > 0 && (
        <div className="toolcalls">
          <span className="toolcalls__label">{t.context.toolCalls(calls.length)}</span>
          {calls.map((call, i) => (
            <ToolCallRow key={call.id ?? i} call={call} index={i} highlights={highlights} onMark={onMark} />
          ))}
        </div>
      )}
      {!text && calls.length === 0 && !reasoning && <p className="muted">{t.context.emptyResponse}</p>}
    </div>
  );
}

function ToolCallRow({ call, index, highlights, onMark }: { call: ToolCall; index: number; highlights: Highlight[]; onMark: ResponseProps["onMark"] }) {
  const marking = useMarking();
  const mine = highlights.filter((h) => h.location.kind === "tool_call" && h.location.callIndex === index);
  const whole = mine.filter((h) => h.location.kind === "tool_call" && !h.location.param);
  const params = call.arguments && typeof call.arguments === "object" && !Array.isArray(call.arguments) ? Object.entries(call.arguments as Record<string, unknown>) : null;
  const mark = (param: string | undefined) =>
    onMark &&
    ((e: { clientX: number; clientY: number; stopPropagation(): void }) => {
      e.stopPropagation();
      onMark({ kind: "tool_call", callIndex: index, name: call.name, ...(call.id ? { toolCallId: call.id } : {}), ...(param ? { param } : {}) }, { x: e.clientX, y: e.clientY });
    });

  return (
    <div className={`toolcall${whole[0] ? ` ${highlightClass(marking, whole.find((h) => h.id === marking.hot) ?? whole[0])}` : ""}${onMark ? " is-markable" : ""}`} data-finding={whole[0]?.id}>
      <KindBadge kind="tool" />
      <button type="button" className="toolcall__name mono" onClick={mark(undefined)} disabled={!onMark} tabIndex={onMark ? 0 : -1}>
        {call.name}
      </button>
      {params ? (
        params.map(([key, value]) => {
          const pm = mine.filter((h) => h.location.kind === "tool_call" && h.location.param === key);
          return (
            <button
              key={key}
              type="button"
              className={`toolcall__param mono${pm[0] ? ` ${highlightClass(marking, pm.find((h) => h.id === marking.hot) ?? pm[0])}` : ""}`}
              onClick={mark(key)}
              disabled={!onMark}
              tabIndex={onMark ? 0 : -1}
              data-finding={pm[0]?.id}
            >
              <span className="toolcall__key">{key}</span> <span className="toolcall__value">{formatArgValue(value)}</span>
              {pm.map((h) => (
                <MarkNumber key={h.id} highlight={h} small />
              ))}
            </button>
          );
        })
      ) : (
        <span className="toolcall__param mono">{formatArgValue(call.arguments)}</span>
      )}
      {whole.length > 0 && (
        <span className="toolcall__marks">
          {whole.map((h) => (
            <MarkNumber key={h.id} highlight={h} small />
          ))}
        </span>
      )}
    </div>
  );
}
