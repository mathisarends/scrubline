import { Archive, ArchiveRestore, Check, CircleAlert, LoaderCircle, X } from "lucide-static";
import { html, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { createRef } from "lit/directives/ref.js";
import type { RunOutcome } from "../shared/summary";
import { translations } from "./i18n";
import { icon as renderIcon } from "./icons";

const OUTCOME_TONES: Record<RunOutcome, string> = { success: "success", wrong: "danger", aborted: "warning" };

export function outcomeBadge({ outcome, icon = false, large = false }: { outcome: RunOutcome; icon?: boolean; large?: boolean }) {
  const t = translations();
  const Icon = outcome === "success" ? Check : outcome === "wrong" ? X : CircleAlert;
  return html`<span class=${`badge badge--${OUTCOME_TONES[outcome]}${large ? " badge--lg" : ""}`}>
    ${icon ? renderIcon(Icon) : null} ${t.outcome[outcome]}
  </span>`;
}

export type SpanKind = "agent" | "llm" | "tool";
const KIND_LETTERS: Record<SpanKind, string> = { agent: "A", llm: "L", tool: "T" };

export function kindBadge({ kind, large = false }: { kind: SpanKind; large?: boolean }) {
  const t = translations();
  return html`<span class=${`kind kind--${kind}${large ? " kind--lg" : ""}`} data-tooltip=${t.spanKind[kind]}>
    ${KIND_LETTERS[kind]}
  </span>`;
}

export function logo() {
  return html`<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M2 9h7" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" />
    <path d="M12.5 3v12" stroke="var(--text-primary)" stroke-width="2" stroke-linecap="round" />
  </svg>`;
}

export function loading({ label, fill }: { label?: string; fill?: "screen" | "main" }) {
  const t = translations();
  return html`<div class=${`state${fill ? ` empty--${fill}` : ""}`} role="status">
    ${renderIcon(LoaderCircle, "spinner")}
    <span>${label ?? t.common.loading}</span>
  </div>`;
}

interface EmptyStateProps {
  icon: string;
  title: string;
  description?: string | undefined;
  /** Technical detail such as an error message or a path, set in mono. */
  detail?: string | undefined;
  tone?: "danger";
  role?: "alert" | "status";
  /** "screen" centers in the window (no app shell), "main" in the area below the top bar. */
  fill?: "screen" | "main";
  children?: TemplateResult;
}

/** A centered icon tile, title, description and actions for empty and error pages. */
export function emptyState({ icon: Icon, title, description, detail, tone, role, fill, children }: EmptyStateProps) {
  return html`<div class=${`empty${fill ? ` empty--${fill}` : ""}`} role=${ifDefined(role)}>
    <div class=${`empty__media${tone ? ` empty__media--${tone}` : ""}`} aria-hidden="true">
      <span class="empty__tile empty__tile--back"></span>
      <span class="empty__tile empty__tile--back"></span>
      <span class="empty__tile"> ${renderIcon(Icon)} </span>
    </div>
    <p class="empty__title">${title}</p>
    ${description ? html`<p class="empty__description">${description}</p>` : null}
    ${detail ? html`<code class="empty__detail">${detail}</code>` : null}
    ${children ? html`<div class="empty__actions">${children}</div>` : null}
  </div>`;
}

type ErrorStateProps = Omit<EmptyStateProps, "icon" | "detail" | "tone" | "role"> & {
  icon?: string | undefined;
  message?: string | undefined;
};

export function errorState({ icon = CircleAlert, message, ...props }: ErrorStateProps) {
  return emptyState({ ...props, icon, detail: message, tone: "danger", role: "alert" });
}

/** Open state for a popover that closes on outside click and Escape. */
export class Popover implements ReactiveController {
  readonly ref = createRef<HTMLElement>();
  open = false;

  constructor(private readonly host: ReactiveControllerHost) {
    host.addController(this);
  }

  readonly toggle = () => this.setOpen(!this.open);

  setOpen(open: boolean) {
    if (this.open === open) return;
    this.open = open;
    if (open) {
      document.addEventListener("pointerdown", this.onPointer);
      document.addEventListener("keydown", this.onKey, true);
    } else {
      this.removeListeners();
    }
    this.host.requestUpdate();
  }

  hostDisconnected() {
    this.removeListeners();
    this.open = false;
  }

  private readonly onPointer = (event: PointerEvent) => {
    if (!this.ref.value?.contains(event.target as Node)) this.setOpen(false);
  };

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      this.setOpen(false);
    }
  };

  private removeListeners() {
    document.removeEventListener("pointerdown", this.onPointer);
    document.removeEventListener("keydown", this.onKey, true);
  }
}

/** True when a key event comes from a place where the user is typing. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Archive toggle in a run list row. */
export function archiveButton({ archived, onToggle }: { archived: boolean; onToggle: () => void }) {
  const t = translations();
  const Icon = archived ? ArchiveRestore : Archive;
  const action = archived ? t.archive.restore : t.archive.archive;
  return html`<button
    type="button"
    class="btn btn--sm btn--icon btn--ghost archive-button"
    aria-pressed=${archived}
    aria-label=${action}
    data-tooltip=${action}
    @click=${onToggle}
  >
    ${renderIcon(Icon)}
  </button>`;
}
