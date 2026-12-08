import { Calendar, Clock, Coins, ListOrdered, TriangleAlert } from "lucide-static";
import { html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { live } from "lit/directives/live.js";
import { ref } from "lit/directives/ref.js";
import { LightElement } from "../elements";
import { icon } from "../icons";
import { RUN_IMPRESSION, RUN_RATINGS } from "../../shared/annotations";
import type { RunSummary } from "../../shared/summary";
import type { Annotation, AnnotationInput } from "../../shared/types";
import { formatDateTime, formatDuration, formatInt, formatTokens } from "../format";
import { annotationTexts, translations } from "../i18n";
import { outcomeBadge, Popover } from "../ui";

interface RunReviewProps {
  summary: RunSummary;
  runAnnotations: Annotation[];
  onRate: (input: AnnotationInput) => void;
}

export function runHeader({ summary, runAnnotations, onRate }: RunReviewProps) {
  const { run } = summary;
  const t = translations();

  return html`<header class="run-header">
    <div class="run-header__top">
      ${outcomeBadge({ outcome: summary.outcome, icon: true, large: true })}
      <h1 class="run-header__title">${summary.title}</h1>
      <div class="run-header__actions">
        <scrub-run-review .props=${{ summary, runAnnotations, onRate }}></scrub-run-review>
      </div>
    </div>
    <div class="run-header__meta">
      <span>
        ${icon(Clock)}
        <strong class="num">${formatDuration(summary.durationMs)}</strong>
      </span>
      <span>
        ${icon(ListOrdered)}
        <strong class="num">${formatInt(summary.steps.length)}</strong> ${t.run.steps(summary.steps.length)}
      </span>
      ${
        summary.tokens > 0
          ? html`<span>
              ${icon(Coins)}
              <strong class="num">${formatTokens(summary.tokens)}</strong> ${t.run.tokens}
            </span>`
          : null
      }
      <span>
        ${icon(Calendar)}
        <strong class="num">${formatDateTime(run.startTime)}</strong>
      </span>
      ${
        run.status === "ERROR" && run.statusMessage
          ? html`<span class="run-header__error"> ${icon(TriangleAlert)} ${run.statusMessage} </span>`
          : null
      }
    </div>
  </header>`;
}

@customElement("scrub-run-review")
class RunReview extends LightElement {
  @property({ attribute: false }) props!: RunReviewProps;
  @state() private comment = "";
  private savedComment?: string | null;
  private readonly ratingPopover = new Popover(this);

  private human(name: string) {
    return this.props.runAnnotations.find((annotation) => annotation.name === name && annotation.annotatorKind === "HUMAN");
  }

  protected override willUpdate() {
    const explanation = this.human(RUN_IMPRESSION.name)?.explanation;
    if (this.savedComment !== explanation) {
      this.savedComment = explanation;
      this.comment = explanation ?? "";
    }
  }

  protected override render() {
    const { summary, onRate } = this.props;
    const { comment, ratingPopover: popover } = this;
    const t = translations();
    const impression = this.human(RUN_IMPRESSION.name);
    const rated = RUN_RATINGS.filter((d) => this.human(d.name)?.label).length;

    return html`<div class="popover-anchor" ${ref(popover.ref)}>
      <button type="button" class="btn btn--primary" @click=${popover.toggle} aria-expanded=${popover.open}>
        ${rated ? t.review.rated(rated, RUN_RATINGS.length) : t.review.rate}
      </button>
      ${
        popover.open
          ? html`<div class="popover run-review" role="dialog" aria-label=${t.review.rate}>
              ${RUN_RATINGS.map((def) => {
                const current = this.human(def.name);
                const texts = annotationTexts(t, def.name);
                return html`<div class="run-review__row">
                  <p class="run-review__label" data-tooltip=${texts.description}>${texts.title}</p>
                  <div class="segmented segmented--full">
                    ${def.values.map(
                      (v) =>
                        html`<button
                          type="button"
                          aria-pressed=${current?.label === v.label}
                          @click=${() =>
                            current?.label !== v.label &&
                            onRate({
                              name: def.name,
                              label: v.label,
                              score: v.score,
                              explanation: def.name === RUN_IMPRESSION.name ? comment.trim() || null : (current?.explanation ?? null),
                            })}
                        >
                          ${texts.values[v.label] ?? v.label}
                        </button>`,
                    )}
                  </div>
                </div>`;
              })}
              <div class="run-review__row">
                <label class="run-review__label" for="run-comment"> ${t.common.comment} </label>
                <textarea
                  id="run-comment"
                  class="textarea"
                  rows=${3}
                  .value=${live(comment)}
                  placeholder=${t.review.runPlaceholder}
                  @input=${(e: Event) => (this.comment = (e.target as HTMLTextAreaElement).value)}
                ></textarea>
                <div class="review__actions">
                  <span class="muted">${t.findings.count(summary.findingCount)}</span>
                  <button
                    type="button"
                    class="btn btn--sm"
                    ?disabled=${comment.trim() === (impression?.explanation ?? "")}
                    @click=${() => onRate({ name: RUN_IMPRESSION.name, label: impression?.label ?? null, score: impression?.score ?? null, explanation: comment.trim() || null })}
                  >
                    ${t.common.save}
                  </button>
                </div>
              </div>
            </div>`
          : null
      }
    </div>`;
  }
}
