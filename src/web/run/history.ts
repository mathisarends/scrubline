import { isSystemMessage } from "../../shared/steps";
import type { ContentPart, Message, Step } from "../../shared/types";

/**
 * What the agent saw in a step, regrouped the way a reviewer reads it:
 * the system prompt, the task, then one group per earlier step with the
 * state (and screenshot) the agent got and the answer it gave.
 */
export interface History {
  system: Message[];
  /** Messages before the first state message, usually the task. */
  preamble: Message[];
  groups: HistoryGroup[];
  /**
   * True when there is exactly one group per step up to the current one, so
   * group k belongs to step k. Only then can a group be linked to its step's
   * span (time, actions, markings).
   */
  aligned: boolean;
  messageCount: number;
  screenshotCount: number;
}

export interface HistoryGroup {
  /** 1-based; equals the step number when the history is aligned. */
  number: number;
  /** User messages the agent got for this step (state text, screenshot). */
  inputs: Message[];
  /** The agent's answer; for the current step, the step's own output. */
  response: Message | null;
  /** Tool messages answering the response's calls. */
  results: Message[];
}

const hasImage = (m: Message) => m.parts.some((p) => p.type === "image");

export function groupHistory(step: Step): History {
  const system: Message[] = [];
  const preamble: Message[] = [];
  const groups: HistoryGroup[] = [];
  // Agents without screenshots: every user message after the task is a new state.
  const anyImage = step.input.some(hasImage);
  let previousRole: string | null = null;

  for (const message of step.input) {
    if (isSystemMessage(message)) {
      system.push(message);
      continue;
    }
    const current = groups.at(-1);
    if (message.role === "user") {
      const startsGroup =
        hasImage(message) ||
        previousRole === "assistant" ||
        previousRole === "tool" ||
        (!anyImage && preamble.some((m) => m.role === "user"));
      if (startsGroup) groups.push({ number: groups.length + 1, inputs: [message], response: null, results: [] });
      else if (current) current.inputs.push(message);
      else preamble.push(message);
    } else if (message.role === "tool") {
      if (current) current.results.push(message);
      else preamble.push(message);
    } else if (current && !current.response) {
      current.response = message;
    } else if (current) {
      // Further assistant messages in the same turn: keep them visible as inputs of the next state.
      current.results.push(message);
    } else {
      preamble.push(message);
    }
    previousRole = message.role;
  }

  const last = groups.at(-1);
  const answer = step.output.find((m) => m.role === "assistant") ?? step.output[0];
  if (last && !last.response && answer) last.response = { ...answer, role: "assistant" };

  return {
    system,
    preamble,
    groups,
    aligned: groups.length === step.index,
    messageCount: step.input.length,
    screenshotCount: step.input.reduce((n, m) => n + m.parts.filter((p) => p.type === "image").length, 0),
  };
}

export function textOf(message: Message): string {
  return message.parts
    .filter((p): p is Extract<ContentPart, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join("\n\n");
}

export function imagesOf(messages: Message[]): string[] {
  return messages.flatMap((m) => m.parts.flatMap((p) => (p.type === "image" ? [p.url] : [])));
}

const ELEMENT_LINE = /^\s*\[\d+\]/;
const MORE_ELEMENTS = /(\d[\d.]*)\s+weitere/i;
const STATE_HINT = /^\s*(aktuelle url|current url|url)\s*:/im;

/** True for browser-state messages ("Aktuelle URL: …" plus an element list). */
export function isStateText(text: string): boolean {
  return STATE_HINT.test(text);
}

/** Interactive elements listed in a state message, including "… N weitere". */
export function countElements(text: string): number {
  let count = 0;
  for (const line of text.split("\n")) {
    if (ELEMENT_LINE.test(line)) count++;
    const more = MORE_ELEMENTS.exec(line);
    if (more) count += Number(more[1]!.replace(/\./g, ""));
  }
  return count;
}

export function reasoningOf(message: Message): string {
  return message.parts
    .filter((p): p is Extract<ContentPart, { type: "reasoning" }> => p.type === "reasoning")
    .map((p) => p.text)
    .join("\n\n");
}

/** Rough token estimate for texts without a count (≈ 4 characters per token). */
export function estimateTokens(text: string): number {
  return Math.round(text.length / 4);
}
