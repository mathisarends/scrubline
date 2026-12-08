/**
 * Helpers for OpenInference span attributes. Phoenix returns attributes flat
 * ("llm.input_messages.3.message.contents.0.message_content.text"); other
 * backends may return them nested. Everything is normalised to one nested
 * shape first so the parsers below only deal with one form.
 */

export type Attributes = Record<string, unknown>;

/** Custom attributes scrubline reads (all optional). */
export const SCRUBLINE_ATTRIBUTES = {
  /** Root span: URL of the run's screencast. */
  videoUrl: "scrubline.video_url",
  /** Root span: ISO time of the video's first frame. */
  videoStart: "scrubline.video_start",
  /** LLM span: page the agent was on when the step started. */
  pageUrl: "scrubline.page_url",
  /** Tool span: where the action acted, relative to the viewport (0–1). */
  targetX: "scrubline.target.x",
  targetY: "scrubline.target.y",
  /** Tool span: human-readable element, e.g. "Preis aufsteigend". */
  targetLabel: "scrubline.target.label",
} as const;

const LEAF = "__value";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function flattenInto(out: Attributes, prefix: string, value: unknown): void {
  if (Array.isArray(value)) {
    if (value.every((v) => !isPlainObject(v) && !Array.isArray(v))) {
      // Arrays of primitives (e.g. tag.tags) are leaf values.
      out[prefix] = value;
      return;
    }
    value.forEach((v, i) => flattenInto(out, `${prefix}.${i}`, v));
    return;
  }
  if (isPlainObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      flattenInto(out, prefix ? `${prefix}.${k}` : k, v);
    }
    return;
  }
  out[prefix] = value;
}

function arrayify(node: unknown): unknown {
  if (!isPlainObject(node)) return node;
  const keys = Object.keys(node);
  for (const k of keys) node[k] = arrayify(node[k]);
  if (keys.length > 0 && keys.every((k) => /^\d+$/.test(k))) {
    return keys
      .map(Number)
      .sort((a, b) => a - b)
      .map((k) => node[String(k)]);
  }
  return node;
}

/** Fully flat form of (possibly nested) attributes. */
export function flatten(attributes: Attributes): Attributes {
  const flat: Attributes = {};
  flattenInto(flat, "", attributes);
  return flat;
}

/** Turns flat or partly nested dotted attributes into one nested structure. */
export function unflatten(attributes: Attributes): Attributes {
  const flat = flatten(attributes);
  const root: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split(".");
    let node: Record<string, unknown> = root;
    for (const part of parts.slice(0, -1)) {
      const existing = node[part];
      if (!isPlainObject(existing)) {
        node[part] = existing === undefined ? {} : { [LEAF]: existing };
      }
      node = node[part] as Record<string, unknown>;
    }
    const last = parts[parts.length - 1]!;
    if (isPlainObject(node[last])) {
      (node[last] as Record<string, unknown>)[LEAF] = value;
    } else {
      node[last] = value;
    }
  }
  return arrayify(root) as Attributes;
}

export function get(obj: unknown, path: string): unknown {
  let node: unknown = obj;
  for (const part of path.split(".")) {
    if (node === null || node === undefined) return undefined;
    if (Array.isArray(node)) {
      node = node[Number(part)];
    } else if (typeof node === "object") {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  if (isPlainObject(node) && LEAF in node && Object.keys(node).length === 1) {
    return node[LEAF];
  }
  return node;
}

export function str(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value;
  if (isPlainObject(value) && LEAF in value) return str(value[LEAF]);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function num(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** Parses JSON-looking strings into objects/arrays; leaves everything else as is. */
export function parseJsonish(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  const parsed = parseJsonish(value);
  return isPlainObject(parsed) ? parsed : {};
}
