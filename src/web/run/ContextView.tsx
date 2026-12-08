import { ArrowRight, ChevronDown, ChevronRight, Crosshair } from "lucide-react";
import { useMemo, useState } from "react";
import type { FindingLocation } from "../../shared/findings";
import type { Message, Step } from "../../shared/types";
import { formatClock } from "../format";
import { useT } from "../i18n";
import { countElements, estimateTokens, groupHistory, imagesOf, isStateText, textOf, type HistoryGroup } from "./history";
import { highlightsFor, useMarking } from "./marking";
import { Response } from "./Response";
import { Screenshot } from "./Screenshot";
import { StateBlock } from "./StateBlock";
import type { StepTiming } from "./timeline";

interface ContextViewProps {
  step: Step;
  steps: Step[];
  timings: StepTiming[];
  onSelectStep: (index: number) => void;
}

/** "Was der Agent in Step N gesehen hat": the step's full input, regrouped per earlier step. */
export function ContextView({ step, steps, timings, onSelectStep }: ContextViewProps) {
  const history = useMemo(() => groupHistory(step), [step]);
  const marking = useMarking();
  const t = useT();

  return (
    <div className="context">
      <p className="context__intro">
        <strong>{t.context.title(step.index)}</strong>
        <span className="muted">
          {t.context.messages(history.messageCount)} · {t.context.screenshots(history.screenshotCount)}
        </span>
      </p>
      {marking.active && !history.aligned && (
        <p className="context__note">{t.context.unaligned}</p>
      )}

      <ol className="context__timeline">
        {history.system.map((m, i) => (
          <SystemPrompt key={`s${i}`} message={m} />
        ))}
        {history.preamble.map((m, i) => (
          <li key={`p${i}`} className="ctx-item">
            <span className="ctx-item__badge">{m.role === "user" ? "U" : m.role.charAt(0).toUpperCase()}</span>
            <div className="ctx-item__body">
              <p className="ctx-item__head">
                <strong>{i === 0 && m.role === "user" ? t.context.task : t.context.message}</strong>
                <span className="muted">{m.role}</span>
              </p>
              <p className="ctx-text">{textOf(m)}</p>
            </div>
          </li>
        ))}
        {history.groups.map((group) => {
          const owner = history.aligned ? steps[group.number - 1] : undefined;
          return (
            <GroupItem
              key={group.number}
              group={group}
              owner={owner}
              timing={owner ? timings[owner.index - 1] : undefined}
              isCurrent={group.number === step.index && history.aligned}
              onSelectStep={onSelectStep}
            />
          );
        })}
      </ol>
    </div>
  );
}

function SystemPrompt({ message }: { message: Message }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const text = textOf(message);
  return (
    <li className="ctx-item">
      <span className="ctx-item__badge">S</span>
      <div className="ctx-item__body">
        <button type="button" className="ctx-item__head ctx-item__toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <strong>{t.context.systemPrompt}</strong>
          <span className="muted">system · {t.context.approxTokens(estimateTokens(text))}</span>
          {open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
        </button>
        {open && <pre className="ctx-pre">{text}</pre>}
      </div>
    </li>
  );
}

interface GroupItemProps {
  group: HistoryGroup;
  /** The step this group belongs to, when the history is aligned. */
  owner: Step | undefined;
  timing: StepTiming | undefined;
  isCurrent: boolean;
  onSelectStep: (index: number) => void;
}

function GroupItem({ group, owner, timing, isCurrent, onSelectStep }: GroupItemProps) {
  const marking = useMarking();
  const t = useT();
  const highlights = owner ? highlightsFor(marking, owner.index) : [];
  const saved = owner ? (marking.byStep.get(owner.index)?.length ?? 0) : 0;
  const images = imagesOf(group.inputs);
  const canMark = marking.active && owner !== undefined;

  const mark = canMark ? (location: FindingLocation, anchor: { x: number; y: number }) => marking.start({ stepIndex: owner.index, spanId: owner.spanId, location, anchor }) : undefined;
  const stateMessages = group.inputs.filter((m) => isStateText(textOf(m)));
  const firstState = stateMessages[0];

  return (
    <li className={`ctx-item ctx-group${isCurrent ? " is-current" : ""}`} data-step={group.number}>
      <span className="ctx-item__badge ctx-item__badge--num">{group.number}</span>
      <div className="ctx-item__body">
        <div className="ctx-group__head">
          <strong>{t.step.title(group.number)}</strong>
          {timing && <span className="muted num">{formatClock(timing.start)}</span>}
          {saved > 0 && <span className="mark-pill">{t.findings.count(saved)}</span>}
          {canMark && (
            <button type="button" className="btn btn--sm btn--ghost ctx-group__mark" onClick={(e) => mark!({ kind: "step" }, { x: e.clientX, y: e.clientY })}>
              <Crosshair aria-hidden /> {t.context.markStep}
            </button>
          )}
          {owner && !isCurrent && (
            <button type="button" className="ctx-group__goto" onClick={() => onSelectStep(owner.index)}>
              {t.context.goTo(owner.index)} <ArrowRight aria-hidden />
            </button>
          )}
          {isCurrent && <span className="ctx-group__current">{t.context.current}</span>}
        </div>

        <div className={`ctx-group__grid${images.length ? "" : " ctx-group__grid--text"}`}>
          {images.length > 0 && (
            <div className="ctx-group__shots">
              {images.map((url) => (
                <Screenshot
                  key={url}
                  url={url}
                  actions={owner?.actions ?? []}
                  highlights={highlights.filter((h) => h.location.kind === "screenshot" && (h.location.imageUrl === url || images.length === 1))}
                  onMark={mark && ((rect, anchor) => mark({ kind: "screenshot", imageUrl: url, rect }, anchor))}
                />
              ))}
            </div>
          )}
          <div className="ctx-group__messages">
            {group.inputs.map((m, i) => {
              const text = textOf(m);
              if (!text) return null;
              const state = isStateText(text);
              const elements = state ? countElements(text) : 0;
              return (
                <div key={i} className="ctx-msg">
                  <p className="ctx-msg__head">
                    <strong>{m.role}</strong>
                    <span className="muted">{state ? t.context.state(elements) : t.context.message}</span>
                  </p>
                  {state ? (
                    <StateBlock
                      text={text}
                      highlights={m === firstState ? highlights.filter((h) => h.location.kind === "state") : []}
                      onMark={m === firstState && mark ? (lines, anchor) => mark({ kind: "state", lines }, anchor) : undefined}
                    />
                  ) : (
                    <p className="ctx-text ctx-text--boxed">{text}</p>
                  )}
                </div>
              );
            })}
            {group.response && (
              <div className="ctx-msg">
                <p className="ctx-msg__head">
                  <strong>assistant</strong>
                  <span className="muted">{t.context.responseFrom(group.number)}</span>
                </p>
                <Response message={group.response} highlights={highlights} onMark={mark} />
              </div>
            )}
            {group.results.map((m, i) => (
              <div key={`r${i}`} className="ctx-msg">
                <p className="ctx-msg__head">
                  <strong>{m.role}</strong>
                  <span className="muted">{m.role === "tool" ? t.context.result : t.context.message}</span>
                </p>
                <p className="ctx-text ctx-text--boxed mono">{textOf(m)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </li>
  );
}
