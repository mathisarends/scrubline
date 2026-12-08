import type { Message, Step, VideoRef } from "./types";

export interface IndexedMessage {
  /** Position in the step's full input. */
  index: number;
  message: Message;
}

const SYSTEM_ROLES = new Set(["system", "developer"]);

export function isSystemMessage(message: Message): boolean {
  return SYSTEM_ROLES.has(message.role);
}

function messageKey(message: Message): string {
  return JSON.stringify(message);
}

/**
 * "New in this step": the input messages of the current step minus those of
 * the previous one, as a multiset difference so repeated identical messages
 * are counted. System messages are shown separately and never count as new.
 */
export function newMessages(previous: Message[] | undefined, current: Message[]): IndexedMessage[] {
  const remaining = new Map<string, number>();
  for (const message of previous ?? []) {
    const key = messageKey(message);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const result: IndexedMessage[] = [];
  current.forEach((message, index) => {
    if (isSystemMessage(message)) return;
    const key = messageKey(message);
    const left = remaining.get(key) ?? 0;
    if (left > 0) {
      remaining.set(key, left - 1);
      return;
    }
    result.push({ index, message });
  });
  return result;
}

/** True when `message` repeats one of the previous step's responses (it is history, not news). */
export function isPreviousResponse(message: Message, previous: Step | undefined): boolean {
  if (!previous || message.role !== "assistant") return false;
  const key = messageKey(message);
  return previous.output.some((m) => messageKey({ ...m, role: "assistant" }) === key);
}

export function sameMessage(a: Message, b: Message): boolean {
  return messageKey(a) === messageKey(b);
}

/** Wall-clock end of a step: the LLM call or its last action, whichever ends later. */
export function stepEnd(step: Step): string {
  let end = Date.parse(step.endTime);
  for (const action of step.actions) {
    if (action.endTime) end = Math.max(end, Date.parse(action.endTime));
  }
  return new Date(end).toISOString();
}

export interface VideoSegment {
  /** Seconds from the first video frame. */
  start: number;
  end: number;
}

/** Where a step sits in the run video, from span times relative to the video start. */
export function videoSegment(step: Step, video: VideoRef): VideoSegment {
  const origin = Date.parse(video.start);
  const start = Math.max(0, (Date.parse(step.startTime) - origin) / 1000);
  const end = Math.max(start, (Date.parse(stepEnd(step)) - origin) / 1000);
  return { start, end };
}

export function durationMs(start: string, end: string): number {
  return Math.max(0, Date.parse(end) - Date.parse(start));
}
