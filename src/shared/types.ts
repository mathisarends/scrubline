/**
 * The scrubline domain model. The adapter turns backend data (Phoenix spans,
 * annotations) into these shapes; the frontend only ever sees these.
 *
 * Terms (see spec): a Run is one agent execution (a trace), a Step is one
 * pass through the agent loop (one LLM span), an Action is one tool call.
 */

export type SpanStatus = "OK" | "ERROR" | "UNSET";

export interface ToolCall {
  id?: string;
  name: string;
  /** Parsed JSON when the arguments were valid JSON, otherwise the raw string. */
  arguments: unknown;
}

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image"; url: string }
  | { type: "reasoning"; text: string }
  | { type: "tool_use"; toolCall: ToolCall }
  | { type: "unknown"; kind: string; data: Record<string, unknown> };

export interface Message {
  role: string;
  name?: string;
  parts: ContentPart[];
  toolCalls: ToolCall[];
  /** Set on tool-result messages: the id of the call this message answers. */
  toolCallId?: string;
}

/** Where an action acted on the page, relative to the viewport (0–1). */
export interface ActionTarget {
  x: number;
  y: number;
}

export interface Action {
  id?: string;
  name: string;
  arguments: unknown;
  target?: ActionTarget;
  /** Human-readable element the action acted on, e.g. "Preis aufsteigend". */
  targetLabel?: string;
  /** Tool output as reported by the tool span, if there is one. */
  result?: string;
  status: SpanStatus;
  statusMessage?: string;
  /** Present when the action has its own tool span. */
  spanId?: string;
  startTime?: string;
  endTime?: string;
}

export interface VideoRef {
  url: string;
  /** ISO time of the video's first frame. */
  start: string;
}

export interface Run {
  project: string;
  traceId: string;
  spanId: string;
  name: string;
  kind: string;
  startTime: string;
  endTime: string;
  status: SpanStatus;
  statusMessage?: string;
  sessionId?: string;
  input?: string;
  output?: string;
  video?: VideoRef;
  metadata: Record<string, unknown>;
}

export interface TokenCounts {
  prompt?: number;
  completion?: number;
  total?: number;
}

export interface Step {
  /** 1-based position in the run. */
  index: number;
  spanId: string;
  name: string;
  startTime: string;
  endTime: string;
  status: SpanStatus;
  statusMessage?: string;
  model?: string;
  tokens?: TokenCounts;
  /** Page the agent was on when the step started. */
  pageUrl?: string;
  input: Message[];
  output: Message[];
  actions: Action[];
  /** The LLM span's attributes, flat, without the (large) message attributes. */
  attributes: Record<string, unknown>;
}

export type AnnotatorKind = "HUMAN" | "LLM" | "CODE" | "DECISION" | "AGENT";

export interface Annotation {
  id: string;
  name: string;
  annotatorKind: AnnotatorKind;
  label: string | null;
  score: number | null;
  explanation: string | null;
  identifier: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  /** Span id for step annotations, trace id for run annotations. */
  targetId: string;
}

export interface AnnotationInput {
  name: string;
  label: string | null;
  score: number | null;
  explanation: string | null;
}

export interface RunAnnotations {
  run: Annotation[];
  /** Keyed by step span id. */
  steps: Record<string, Annotation[]>;
}

export interface ProjectSummary {
  id: string;
  name: string;
}
