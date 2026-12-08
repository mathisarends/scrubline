import { Archive, ArchiveRestore, Check, CircleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RunOutcome } from "../shared/summary";

export const OUTCOME_TITLES: Record<RunOutcome, string> = { success: "Erfolg", wrong: "Falsch", aborted: "Abbruch" };
const OUTCOME_TONES: Record<RunOutcome, string> = { success: "success", wrong: "danger", aborted: "warning" };

export function OutcomeBadge({ outcome, icon = false, large = false }: { outcome: RunOutcome; icon?: boolean; large?: boolean }) {
  const Icon = outcome === "success" ? Check : outcome === "wrong" ? X : CircleAlert;
  return (
    <span className={`badge badge--${OUTCOME_TONES[outcome]}${large ? " badge--lg" : ""}`}>
      {icon && <Icon aria-hidden />}
      {OUTCOME_TITLES[outcome]}
    </span>
  );
}

export type SpanKind = "agent" | "llm" | "tool";
const KIND_LETTERS: Record<SpanKind, string> = { agent: "A", llm: "L", tool: "T" };
const KIND_TITLES: Record<SpanKind, string> = { agent: "Agent-Span", llm: "LLM-Span", tool: "Tool-Span" };

export function KindBadge({ kind, large = false }: { kind: SpanKind; large?: boolean }) {
  return (
    <span className={`kind kind--${kind}${large ? " kind--lg" : ""}`} title={KIND_TITLES[kind]}>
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

export function Loading({ label = "Lädt …" }: { label?: string }) {
  return (
    <div className="state" role="status">
      <div className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ title, message, children }: { title: string; message?: string | undefined; children?: ReactNode }) {
  return (
    <div className="state" role="alert">
      <div>
        <p className="state__title">{title}</p>
        {message && <p className="muted">{message}</p>}
      </div>
      {children}
    </div>
  );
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
  const Icon = archived ? ArchiveRestore : Archive;
  const action = archived ? "Aus dem Archiv nehmen" : "Archivieren";
  return (
    <button type="button" className="btn btn--sm btn--icon btn--ghost archive-button" aria-pressed={archived} aria-label={action} title={action} onClick={onToggle}>
      <Icon aria-hidden />
    </button>
  );
}
