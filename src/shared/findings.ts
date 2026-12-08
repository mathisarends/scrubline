import { FINDING, valueTitle } from "./annotations";
import type { Annotation, RunAnnotations, Step } from "./types";

/**
 * Where a marking points to, always relative to the content of the step it is
 * attached to: that step's screenshot, its browser-state message, its thought
 * (response text) or one of its tool calls. Stored in the annotation metadata.
 */
export type FindingLocation =
  | { kind: "step" }
  | { kind: "screenshot"; imageUrl: string; rect: { x: number; y: number; w: number; h: number } }
  | { kind: "state"; lines: [number, number] }
  | { kind: "thought" }
  | { kind: "tool_call"; callIndex: number; name: string; toolCallId?: string; param?: string };

export interface FindingInput {
  category: string;
  explanation: string | null;
  location: FindingLocation;
}

export interface Finding {
  /** The annotation identifier: unique per marking. */
  id: string;
  number: number;
  spanId: string;
  stepIndex: number;
  category: string;
  title: string;
  explanation: string | null;
  location: FindingLocation;
  createdAt: string;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const unit = (v: unknown): v is number => isNum(v) && v >= 0 && v <= 1;

/** Validates untrusted location data (request bodies, stored metadata). */
export function parseFindingLocation(value: unknown): FindingLocation | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  switch (v.kind) {
    case "step":
    case "thought":
      return { kind: v.kind };
    case "screenshot": {
      const rect = v.rect as Record<string, unknown> | undefined;
      if (typeof v.imageUrl !== "string" || !rect || !unit(rect.x) || !unit(rect.y) || !unit(rect.w) || !unit(rect.h)) return null;
      return { kind: "screenshot", imageUrl: v.imageUrl, rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h } };
    }
    case "state": {
      const lines = v.lines;
      if (!Array.isArray(lines) || lines.length !== 2 || !lines.every((n) => Number.isInteger(n) && n >= 1)) return null;
      const [a, b] = lines as [number, number];
      return { kind: "state", lines: [Math.min(a, b), Math.max(a, b)] };
    }
    case "tool_call": {
      if (!Number.isInteger(v.callIndex) || (v.callIndex as number) < 0 || typeof v.name !== "string") return null;
      return {
        kind: "tool_call",
        callIndex: v.callIndex as number,
        name: v.name,
        ...(typeof v.toolCallId === "string" ? { toolCallId: v.toolCallId } : {}),
        ...(typeof v.param === "string" ? { param: v.param } : {}),
      };
    }
    default:
      return null;
  }
}

/** All markings of a run, ordered by step and creation time, numbered from 1. */
export function collectFindings(steps: Step[], annotations: RunAnnotations | undefined): Finding[] {
  if (!annotations) return [];
  const rows: Omit<Finding, "number">[] = [];
  for (const step of steps) {
    for (const a of annotations.steps[step.spanId] ?? []) {
      if (a.name !== FINDING.name) continue;
      const location = parseFindingLocation(a.metadata.location) ?? { kind: "step" as const };
      rows.push({
        id: a.identifier || a.id,
        spanId: step.spanId,
        stepIndex: step.index,
        category: a.label ?? "other",
        title: valueTitle(FINDING, a.label) ?? a.label ?? "Markierung",
        explanation: a.explanation,
        location,
        createdAt: a.createdAt,
      });
    }
  }
  rows.sort((a, b) => a.stepIndex - b.stepIndex || a.createdAt.localeCompare(b.createdAt));
  return rows.map((row, i) => ({ ...row, number: i + 1 }));
}

export function locationLabel(finding: Finding): string {
  const step = `Step ${finding.stepIndex}`;
  const l = finding.location;
  switch (l.kind) {
    case "step":
      return step;
    case "screenshot":
      return `${step} · Screenshot`;
    case "thought":
      return `${step} · Gedanke`;
    case "state":
      return l.lines[0] === l.lines[1] ? `${step} · Zustand · Zeile ${l.lines[0]}` : `${step} · Zustand · Zeilen ${l.lines[0]}–${l.lines[1]}`;
    case "tool_call":
      return l.param ? `${step} · Tool-Call · ${l.param}` : `${step} · Tool-Call · ${l.name}`;
  }
}

export function isFinding(annotation: Annotation): boolean {
  return annotation.name === FINDING.name;
}
