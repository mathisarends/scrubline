import { describe, expect, it } from "vitest";
import { get, unflatten } from "./attributes";
import { parseMessages, structuredActionsOf } from "./messages";
import { buildRun, buildSteps, type SpanRecord } from "./steps";

function span(overrides: Partial<SpanRecord> & Pick<SpanRecord, "spanId" | "kind">): SpanRecord {
  return {
    traceId: "t1",
    parentId: "root",
    name: overrides.kind.toLowerCase(),
    startTime: "2026-12-07T10:00:00.000Z",
    endTime: "2026-12-07T10:00:01.000Z",
    status: "OK",
    attributes: {},
    ...overrides,
  };
}

describe("unflatten", () => {
  it("turns flat dotted keys with numeric segments into arrays", () => {
    const nested = unflatten({
      "llm.input_messages.1.message.role": "user",
      "llm.input_messages.0.message.role": "system",
      "llm.model_name": "m",
    });

    expect(get(nested, "llm.input_messages.0.message.role")).toBe("system");
    expect(get(nested, "llm.input_messages.1.message.role")).toBe("user");
    expect(Array.isArray(get(nested, "llm.input_messages"))).toBe(true);
  });

  it("accepts partly nested attributes the same as flat ones", () => {
    const flat = unflatten({ "llm.input_messages.0.message.role": "user" });
    const nested = unflatten({ llm: { input_messages: [{ "message.role": "user" }] } });

    expect(nested).toEqual(flat);
  });

  it("keeps arrays of primitives as leaf values", () => {
    expect(get(unflatten({ "tag.tags": ["a", "b"] }), "tag.tags")).toEqual(["a", "b"]);
  });
});

describe("parseMessages", () => {
  const attributes = unflatten({
    "llm.input_messages.0.message.role": "system",
    "llm.input_messages.0.message.content": "You are an agent.",
    "llm.input_messages.1.message.role": "user",
    "llm.input_messages.1.message.contents.0.message_content.type": "text",
    "llm.input_messages.1.message.contents.0.message_content.text": "Step 1",
    "llm.input_messages.1.message.contents.1.message_content.type": "image",
    "llm.input_messages.1.message.contents.1.message_content.image.image.url": "s3://shots/1.png",
    "llm.input_messages.2.message.role": "tool",
    "llm.input_messages.2.message.tool_call_id": "call_1",
    "llm.input_messages.2.message.content": "Clicked.",
    "llm.output_messages.0.message.role": "assistant",
    "llm.output_messages.0.message.contents.0.message_content.type": "reasoning",
    "llm.output_messages.0.message.contents.0.message_content.text": "I should click.",
    "llm.output_messages.0.message.tool_calls.0.tool_call.id": "call_2",
    "llm.output_messages.0.message.tool_calls.0.tool_call.function.name": "click",
    "llm.output_messages.0.message.tool_calls.0.tool_call.function.arguments": '{"index": 4}',
  });

  it("reads text, images and tool results from input messages", () => {
    const input = parseMessages(attributes, "input_messages");

    expect(input.map((m) => m.role)).toEqual(["system", "user", "tool"]);
    expect(input[0]!.parts).toEqual([{ type: "text", text: "You are an agent." }]);
    expect(input[1]!.parts).toEqual([
      { type: "text", text: "Step 1" },
      { type: "image", url: "s3://shots/1.png" },
    ]);
    expect(input[2]!.toolCallId).toBe("call_1");
  });

  it("reads reasoning and parses tool call arguments as JSON", () => {
    const [output] = parseMessages(attributes, "output_messages");

    expect(output!.parts).toEqual([{ type: "reasoning", text: "I should click." }]);
    expect(output!.toolCalls).toEqual([{ id: "call_2", name: "click", arguments: { index: 4 } }]);
  });

  it("returns no messages when the attribute is missing", () => {
    expect(parseMessages({}, "input_messages")).toEqual([]);
  });
});

describe("structuredActionsOf", () => {
  it("extracts Browser-Use style actions from JSON text output", () => {
    const calls = structuredActionsOf([
      {
        role: "assistant",
        parts: [{ type: "text", text: '{"next_goal": "x", "action": [{"click_element_by_index": {"index": 7}}, {"done": {"success": true}}]}' }],
        toolCalls: [],
      },
    ]);

    expect(calls).toEqual([
      { name: "click_element_by_index", arguments: { index: 7 } },
      { name: "done", arguments: { success: true } },
    ]);
  });
});

describe("buildSteps", () => {
  const llmAttributes = (callId: string, name: string) => ({
    "llm.output_messages.0.message.role": "assistant",
    "llm.output_messages.0.message.tool_calls.0.tool_call.id": callId,
    "llm.output_messages.0.message.tool_calls.0.tool_call.function.name": name,
    "llm.output_messages.0.message.tool_calls.0.tool_call.function.arguments": "{}",
  });

  it("orders steps by start time and attaches child tool spans as actions", () => {
    const steps = buildSteps([
      span({ spanId: "root", parentId: null, kind: "AGENT" }),
      span({ spanId: "llm2", kind: "LLM", startTime: "2026-12-07T10:00:05.000Z", attributes: llmAttributes("c2", "go_back") }),
      span({ spanId: "llm1", kind: "LLM", startTime: "2026-12-07T10:00:00.000Z", attributes: llmAttributes("c1", "click") }),
      span({
        spanId: "tool1",
        parentId: "llm1",
        kind: "TOOL",
        startTime: "2026-12-07T10:00:02.000Z",
        endTime: "2026-12-07T10:00:03.000Z",
        attributes: { "tool.name": "click", "tool_call.id": "c1", "output.value": "Clicked." },
      }),
    ]);

    expect(steps.map((s) => [s.index, s.spanId])).toEqual([
      [1, "llm1"],
      [2, "llm2"],
    ]);
    expect(steps[0]!.actions).toMatchObject([{ id: "c1", name: "click", result: "Clicked.", spanId: "tool1", status: "OK" }]);
    expect(steps[1]!.actions).toMatchObject([{ id: "c2", name: "go_back", status: "UNSET" }]);
  });

  it("assigns sibling tool spans to the latest step that started before them", () => {
    const steps = buildSteps([
      span({ spanId: "llm1", kind: "LLM", startTime: "2026-12-07T10:00:00.000Z" }),
      span({ spanId: "llm2", kind: "LLM", startTime: "2026-12-07T10:00:05.000Z" }),
      span({ spanId: "toolA", kind: "TOOL", startTime: "2026-12-07T10:00:02.000Z", attributes: { "tool.name": "scroll" } }),
      span({ spanId: "toolB", kind: "TOOL", startTime: "2026-12-07T10:00:06.000Z", attributes: { "tool.name": "done" } }),
    ]);

    expect(steps.map((s) => s.actions.map((a) => a.name))).toEqual([["scroll"], ["done"]]);
  });

  it("does not count LLM calls made inside a tool as steps", () => {
    const steps = buildSteps([
      span({ spanId: "llm1", kind: "LLM" }),
      span({ spanId: "tool1", parentId: "llm1", kind: "TOOL", attributes: { "tool.name": "extract" } }),
      span({ spanId: "inner", parentId: "tool1", kind: "LLM" }),
    ]);

    expect(steps.map((s) => s.spanId)).toEqual(["llm1"]);
  });
});

describe("buildRun", () => {
  it("reads task, result, metadata and the video reference from the root span", () => {
    const run = buildRun(
      "demo",
      span({
        spanId: "root",
        parentId: null,
        kind: "AGENT",
        attributes: {
          "input.value": "Buy shoes",
          "output.value": "Done",
          metadata: '{"persona": "budget"}',
          "scrubline.video_url": "s3://videos/run.mp4",
          "scrubline.video_start": "2026-12-07T09:59:59.500Z",
        },
      }),
    );

    expect(run).toMatchObject({
      project: "demo",
      input: "Buy shoes",
      output: "Done",
      metadata: { persona: "budget" },
      video: { url: "s3://videos/run.mp4", start: "2026-12-07T09:59:59.500Z" },
    });
  });

  it("falls back to the run start when the video start is missing", () => {
    const run = buildRun("demo", span({ spanId: "root", kind: "AGENT", attributes: { "scrubline.video_url": "https://x/v.mp4" } }));

    expect(run.video).toEqual({ url: "https://x/v.mp4", start: "2026-12-07T10:00:00.000Z" });
  });
});
