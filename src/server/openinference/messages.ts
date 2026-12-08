import type { ContentPart, Message, ToolCall } from "../../shared/types";
import { get, parseJsonish, str, type Attributes } from "./attributes";

function parseToolCall(node: unknown): ToolCall | undefined {
  const call = get(node, "tool_call") ?? node;
  const name = str(get(call, "function.name"));
  if (!name) return undefined;
  const id = str(get(call, "id"));
  return {
    ...(id ? { id } : {}),
    name,
    arguments: parseJsonish(get(call, "function.arguments") ?? {}),
  };
}

function parseContentPart(node: unknown): ContentPart | undefined {
  const content = get(node, "message_content");
  if (content === undefined) {
    // Ordered provider-native tool use sits next to message_content.
    const toolCall = parseToolCall(node);
    return toolCall ? { type: "tool_use", toolCall } : undefined;
  }
  const declared = str(get(content, "type"));
  const imageUrl = str(get(content, "image.image.url")) ?? str(get(content, "image.url"));
  const type = declared ?? (imageUrl ? "image" : "text");

  switch (type) {
    case "text":
      return { type: "text", text: str(get(content, "text")) ?? "" };
    case "image":
      return imageUrl ? { type: "image", url: imageUrl } : undefined;
    case "reasoning":
      return { type: "reasoning", text: str(get(content, "text")) ?? "" };
    case "tool_use": {
      const toolCall = parseToolCall(node);
      return toolCall ? { type: "tool_use", toolCall } : undefined;
    }
    default:
      return {
        type: "unknown",
        kind: type,
        data: typeof content === "object" && content !== null ? (content as Record<string, unknown>) : { value: content },
      };
  }
}

function parseMessage(node: unknown): Message {
  const message = get(node, "message") ?? node;
  const parts: ContentPart[] = [];

  const text = str(get(message, "content"));
  if (text !== undefined && text !== "") parts.push({ type: "text", text });

  const contents = get(message, "contents");
  if (Array.isArray(contents)) {
    for (const item of contents) {
      const part = parseContentPart(item);
      if (part) parts.push(part);
    }
  }

  const toolCalls: ToolCall[] = [];
  const rawCalls = get(message, "tool_calls");
  if (Array.isArray(rawCalls)) {
    for (const raw of rawCalls) {
      const call = parseToolCall(raw);
      if (call) toolCalls.push(call);
    }
  }

  const name = str(get(message, "name"));
  const toolCallId = str(get(message, "tool_call_id"));
  return {
    role: str(get(message, "role")) ?? "unknown",
    ...(name ? { name } : {}),
    parts,
    toolCalls,
    ...(toolCallId ? { toolCallId } : {}),
  };
}

/** Reads `llm.input_messages` or `llm.output_messages` from unflattened attributes. */
export function parseMessages(attributes: Attributes, which: "input_messages" | "output_messages"): Message[] {
  const list = get(attributes, `llm.${which}`);
  if (!Array.isArray(list)) return [];
  return list.map(parseMessage);
}

/** All tool calls a response asked for, in order, from tool_calls and ordered tool_use parts. */
export function toolCallsOf(messages: Message[]): ToolCall[] {
  return messages.flatMap((m) => [
    ...m.toolCalls,
    ...m.parts.flatMap((p) => (p.type === "tool_use" ? [p.toolCall] : [])),
  ]);
}

/**
 * Fallback for agents that return actions as structured JSON text instead of
 * tool calls, e.g. Browser Use: {"thinking": "...", "action": [{"click": {"index": 3}}]}.
 */
export function structuredActionsOf(messages: Message[]): ToolCall[] {
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "text") continue;
      const parsed = parseJsonish(part.text);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) continue;
      const record = parsed as Record<string, unknown>;
      const list = record.action ?? record.actions;
      if (!Array.isArray(list)) continue;
      const calls: ToolCall[] = [];
      for (const entry of list) {
        if (typeof entry !== "object" || entry === null) continue;
        const e = entry as Record<string, unknown>;
        if (typeof e.name === "string") {
          calls.push({ name: e.name, arguments: e.arguments ?? e.args ?? e.params ?? {} });
          continue;
        }
        const keys = Object.keys(e);
        if (keys.length === 1) calls.push({ name: keys[0]!, arguments: e[keys[0]!] ?? {} });
      }
      if (calls.length > 0) return calls;
    }
  }
  return [];
}
