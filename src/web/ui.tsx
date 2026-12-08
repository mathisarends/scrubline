import { Archive, ArchiveRestore, Check, CircleAlert, LoaderCircle, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RunOutcome } from "../shared/summary";
import { useT } from "./i18n";
import { tip } from "./tooltip";

const OUTCOME_TONES: Record<RunOutcome, string> = { success: "success", wrong: "danger", aborted: "warning" };

export function OutcomeBadge({ outcome, icon = false, large = false }: { outcome: RunOutcome; icon?: boolean; large?: boolean }) {
  const t = useT();
  const Icon = outcome === "success" ? Check : outcome === "wrong" ? X : CircleAlert;
  return (
    <span className={`badge badge--${OUTCOME_TONES[outcome]}${large ? " badge--lg" : ""}`}>
      {icon && <Icon aria-hidden />}
      {t.outcome[outcome]}
    </span>
  );
}

export type SpanKind = "agent" | "llm" | "tool";
const KIND_LETTERS: Record<SpanKind, string> = { agent: "A", llm: "L", tool: "T" };

export function KindBadge({ kind, large = false }: { kind: SpanKind; large?: boolean }) {
  const t = useT();
  return (
    <span className={`kind kind--${kind}${large ? " kind--lg" : ""}`} {...tip(t.spanKind[kind])}>
      {KIND_LETTERS[kind]}
    </span>
  );
}

export function Logo() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path d="M2 9h7" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.5 3v12" stroke="var(--text-primary)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Loading({ label, fill }: { label?: string; fill?: "screen" | "main" }) {
  const t = useT();
  return (
    <div className={`state${fill ? ` empty--${fill}` : ""}`} role="status">
      <LoaderCircle className="spinner" aria-hidden />
      <span>{label ?? t.common.loading}</span>
    </div>
  );
}

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string | undefined;
  /** Technical detail such as an error message or a path, set in mono. */
  detail?: string | undefined;
  tone?: "danger";
  role?: "alert" | "status";
  /** "screen" centers in the window (no app shell), "main" in the area below the top bar. */
  fill?: "screen" | "main";
  children?: ReactNode;
}

/** A centered icon tile, title, description and actions for empty and error pages. */
export function EmptyState({ icon: Icon, title, description, detail, tone, role, fill, children }: EmptyStateProps) {
  return (
    <div className={`empty${fill ? ` empty--${fill}` : ""}`} role={role}>
      <div className={`empty__media${tone ? ` empty__media--${tone}` : ""}`} aria-hidden>
        <span className="empty__tile empty__tile--back" />
        <span className="empty__tile empty__tile--back" />
        <span className="empty__tile">
          <Icon />
        </span>
      </div>
      <p className="empty__title">{title}</p>
      {description && <p className="empty__description">{description}</p>}
      {detail && <code className="empty__detail">{detail}</code>}
      {children && <div className="empty__actions">{children}</div>}
    </div>
  );
}

type ErrorStateProps = Omit<EmptyStateProps, "icon" | "detail" | "tone" | "role"> & { icon?: LucideIcon | undefined; message?: string | undefined };

export function ErrorState({ icon = CircleAlert, message, ...props }: ErrorStateProps) {
  return <EmptyState {...props} icon={icon} detail={message} tone="danger" role="alert" />;
}

/** Open state for a popover that closes on outside click and Escape. */
export function usePopover<T extends HTMLElement = HTMLDivElement>() {
  const [open, setOpen] = useState(false);
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return { open, setOpen, toggle: () => setOpen((v) => !v), ref };
}

/** True when a key event comes from a place where the user is typing. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Archive toggle in a run list row. */
export function ArchiveButton({ archived, onToggle }: { archived: boolean; onToggle: () => void }) {
  const t = useT();
  const Icon = archived ? ArchiveRestore : Archive;
  const action = archived ? t.archive.restore : t.archive.archive;
  return (
    <button type="button" className="btn btn--sm btn--icon btn--ghost archive-button" aria-pressed={archived} aria-label={action} {...tip(action)} onClick={onToggle}>
      <Icon aria-hidden />
    </button>
  );
}
