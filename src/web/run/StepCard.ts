import { Pencil } from "lucide-static";
import { html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { live } from "lit/directives/live.js";
import { styleMap } from "lit/directives/style-map.js";
import { LightElement } from "../elements";
import { icon } from "../icons";
import { STEP_PLAUSIBILITY } from "../../shared/annotations";
import type { Annotation, AnnotationInput, Step } from "../../shared/types";
import { formatClock, formatDuration, formatInt, formatScore, prettyJson } from "../format";
import { annotationTexts, translations } from "../i18n";
import { kindBadge } from "../ui";
import { contextView } from "./ContextView";
import type { MarkingState } from "./marking";
import type { StepTiming } from "./timeline";

export type StepTab = "context" | "review" | "attributes";

interface StepCardProps {
  step: Step;
  steps: Step[];
  timings: StepTiming[];
  annotations: Annotation[];
  tab: StepTab;
  marking: MarkingState;
  onTab: (tab: StepTab) => void;
  onToggleMarking: () => void;
  onSelectStep: (index: number) => void;
  onRate: (input: AnnotationInput) => void;
}

export function stepCard({ step, steps, timings, annotations, tab, marking, onTab, onToggleMarking, onSelectStep, onRate }: StepCardProps) {
  const t = translations();
  const timing = timings[step.index - 1]!;
  const modelMs = (timing.llmEnd - timing.start) * 1000;
  const actionMs = Math.max(0, (timing.end - timing.llmEnd) * 1000);
  const total = Math.max(1, modelMs + actionMs);
  const tokens = step.tokens;

  return html`<section class="card step-card" aria-label=${t.step.title(step.index)}>
    <header class="step-card__header">
      <div class="step-card__lead">
        ${kindBadge({ kind: "llm", large: true })}
        <h2 class="step-card__title">${t.step.title(step.index)}</h2>
        <span class="muted num"> ${formatClock(timing.start)} – ${formatClock(timing.end)} </span>
        <span class="step-card__split" aria-hidden="true">
          <span class="step-card__split-llm" style=${styleMap({ flexGrow: modelMs / total })}></span>
          <span class="step-card__split-tool" style=${styleMap({ flexGrow: Math.max(actionMs / total, 0.04) })}></span>
        </span>
        <span class="step-card__times num">
          <span> ${t.step.model} <strong>${formatDuration(modelMs)}</strong> </span>
          <span> ${t.step.action} <strong>${formatDuration(actionMs)}</strong> </span>
        </span>
      </div>
      <div class="step-card__end">
        ${
          tokens?.prompt !== undefined
            ? html`<span class="muted num step-card__tokens" data-tooltip=${t.step.tokensTitle}>
                ${formatInt(tokens.prompt)} → ${formatInt(tokens.completion ?? 0)} ${t.run.tokens}
              </span>`
            : null
        }
        <button
          type="button"
          class=${`btn${marking.active ? " btn--mark" : ""}`}
          @click=${onToggleMarking}
          data-tooltip=${t.step.markTitle}
          data-tooltip-keys=${"M"}
        >
          ${icon(Pencil)} ${marking.active ? t.step.stopMarking : t.step.mark}
        </button>
      </div>
    </header>

    <div class="tabs" role="tablist">
      ${(["context", "review", "attributes"] as const).map(
        (value) =>
          html`<button type="button" role="tab" aria-selected=${tab === value} @click=${() => onTab(value)}>${t.step.tabs[value]}</button>`,
      )}
    </div>

    ${
      marking.active
        ? html`<div class="marking-banner" role="status">
            <span class="marking-banner__dot" aria-hidden="true"></span>
            <p><strong>${t.step.bannerTitle}</strong> ${t.step.banner}</p>
            <button type="button" class="btn btn--sm" @click=${onToggleMarking}>${t.common.done}</button>
          </div>`
        : null
    }

    <div class="step-card__body" role="tabpanel">
      ${tab === "context" ? contextView({ step, steps, timings, marking, onSelectStep }) : null}
      ${tab === "review" ? html`<scrub-step-review .props=${{ step, annotations, onRate }}></scrub-step-review>` : null}
      ${tab === "attributes" ? attributes({ step }) : null}
    </div>
  </section>`;
}

interface StepReviewProps {
  step: Step;
  annotations: Annotation[];
  onRate: (input: AnnotationInput) => void;
}

@customElement("scrub-step-review")
class StepReview extends LightElement {
  @property({ attribute: false }) props!: StepReviewProps;
  @state() private comment = "";
  private savedComment?: string | null;
  private reviewedSpan?: string;

  private get current() {
    return this.props.annotations.find((annotation) => annotation.name === STEP_PLAUSIBILITY.name && annotation.annotatorKind === "HUMAN");
  }

  protected override willUpdate() {
    const span = this.props.step.spanId;
    const explanation = this.current?.explanation;
    if (this.reviewedSpan !== span || this.savedComment !== explanation) {
      this.reviewedSpan = span;
      this.savedComment = explanation;
      this.comment = explanation ?? "";
    }
  }

  protected override render() {
    const { step, annotations, onRate } = this.props;
    const { current, comment } = this;
    const t = translations();
    const texts = annotationTexts(t, STEP_PLAUSIBILITY.name);
    const others = annotations.filter((a) => a.annotatorKind !== "HUMAN");

    const save = (label: string | null, explanation: string) => {
      const value = STEP_PLAUSIBILITY.values.find((v) => v.label === label);
      onRate({ name: STEP_PLAUSIBILITY.name, label, score: value?.score ?? null, explanation: explanation.trim() || null });
    };

    return html`<div class="review">
      <div class="review__block">
        <p class="review__title">${texts.title}</p>
        <p class="muted review__hint">${texts.description}</p>
        <div class="choice-row">
          ${STEP_PLAUSIBILITY.values.map(
            (v, i) =>
              html`<button
                type="button"
                class="choice"
                data-rating=${v.label}
                aria-pressed=${current?.label === v.label}
                @click=${() => save(v.label, comment)}
              >
                <span class="rating-dot" data-rating=${v.label}></span>
                ${texts.values[v.label]}
                <kbd class="kbd">${i + 1}</kbd>
              </button>`,
          )}
        </div>
      </div>
      <div class="review__block">
        <label class="field-label" for=${`comment-${step.spanId}`}> ${t.common.comment} </label>
        <textarea
          id=${`comment-${step.spanId}`}
          class="textarea"
          .value=${live(comment)}
          placeholder=${t.review.stepPlaceholder}
          @input=${(e: Event) => (this.comment = (e.target as HTMLTextAreaElement).value)}
        ></textarea>
        <div class="review__actions">
          <button
            type="button"
            class="btn btn--sm"
            ?disabled=${comment === (current?.explanation ?? "")}
            @click=${() => save(current?.label ?? null, comment)}
          >
            ${t.review.saveComment}
          </button>
        </div>
      </div>
      ${
        others.length > 0
          ? html`<div class="review__block">
              <p class="review__title">${t.review.automated}</p>
              <ul class="auto-annotations">
                ${others.map(
                  (a) =>
                    html`<li>
                      <span class="mono">${a.name}</span>
                      <span class="muted">${a.annotatorKind}</span>
                      <span class="num">${a.score !== null ? formatScore(a.score) : (a.label ?? "–")}</span>
                      ${a.explanation ? html`<p class="muted">${a.explanation}</p>` : null}
                    </li>`,
                )}
              </ul>
            </div>`
          : null
      }
    </div>`;
  }
}

function attributes({ step }: { step: Step }) {
  const rows = Object.entries({ "span.id": step.spanId, "span.name": step.name, ...step.attributes }).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return html`<div class="attributes">
    <table>
      <tbody>
        ${rows.map(
          ([key, value]) =>
            html`<tr>
              <th class="mono">${key}</th>
              <td>
                <pre class="mono">${prettyJson(value)}</pre>
              </td>
            </tr>`,
        )}
      </tbody>
    </table>
  </div>`;
}
