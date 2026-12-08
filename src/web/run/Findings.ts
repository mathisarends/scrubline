import { Plus, Trash2 } from "lucide-static";
import { html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { LightElement } from "../elements";
import { icon } from "../icons";
import { FINDING } from "../../shared/annotations";
import type { Finding } from "../../shared/findings";
import { formatInt } from "../format";
import { annotationTexts, locationLabel, translations } from "../i18n";
import type { Draft, MarkingState } from "./marking";

interface FindingsCardProps {
  findings: Finding[];
  marking: MarkingState;
  onToggleMarking: () => void;
  onHover: (id: string | null) => void;
  onDelete: (finding: Finding) => void;
}

export function findingsCard({ findings, marking, onToggleMarking, onHover, onDelete }: FindingsCardProps) {
  const t = translations();
  const categories = annotationTexts(t, FINDING.name).values;
  return html`<section class="card findings" aria-label=${t.findings.title}>
    <header class="card__header">
      <h2 class="card__title">${t.findings.title}</h2>
      <span class="card__count">${formatInt(findings.length)}</span>
      <button type="button" class=${`btn btn--sm findings__toggle${marking.active ? " btn--mark" : ""}`} @click=${onToggleMarking}>
        ${marking.active ? t.common.done : html` ${icon(Plus)} ${t.step.mark} `}
      </button>
    </header>
    ${
      findings.length === 0
        ? html`<p class="findings__empty muted">${t.findings.empty}</p>`
        : html`<ol class="findings__list">
            ${repeat(
              findings,
              (f) => f.id,
              (f) =>
                html`<li
                  class=${`finding${marking.hot === f.id ? " is-hot" : ""}`}
                  @mouseenter=${() => onHover(f.id)}
                  @mouseleave=${() => onHover(null)}
                  @focusin=${() => onHover(f.id)}
                  @focusout=${() => onHover(null)}
                >
                  <button type="button" class="finding__main" @click=${() => marking.reveal(f)}>
                    <span class="mark-num">${f.number}</span>
                    <span class="finding__text">
                      <span class="finding__head">
                        <strong>${categories[f.category] ?? f.category}</strong>
                        <span class="muted">${locationLabel(t, f.stepIndex, f.location)}</span>
                      </span>
                      ${f.explanation ? html`<span class="finding__explanation">${f.explanation}</span>` : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    class="btn btn--sm btn--icon btn--ghost finding__delete"
                    @click=${() => onDelete(f)}
                    aria-label=${t.findings.deleteLabel(f.number)}
                    data-tooltip=${t.common.delete}
                    ?disabled=${f.id.startsWith("pending-")}
                  >
                    ${icon(Trash2)}
                  </button>
                </li>`,
            )}
          </ol>`
    }
    <footer class="card__footer">${t.findings.storedAs(html`<code>${FINDING.name}</code>`, html`<code>metadata</code>`)}</footer>
  </section>`;
}

interface FindingFormProps {
  draft: Draft;
  label: string;
  saving: boolean;
  onSave: (category: string, explanation: string) => void;
  onCancel: () => void;
}

/** Small form that opens where the reviewer marked something. */
@customElement("scrub-finding-form")
class FindingForm extends LightElement {
  @property({ attribute: false }) props!: FindingFormProps;
  @state() private category: string | null = null;
  @state() private text = "";

  override connectedCallback() {
    super.connectedCallback();
    document.addEventListener("keydown", this.onKey, true);
  }

  override disconnectedCallback() {
    document.removeEventListener("keydown", this.onKey, true);
    super.disconnectedCallback();
  }

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      this.props.onCancel();
    }
  };

  protected override firstUpdated() {
    const form = this.querySelector("form")!;
    const { width, height } = form.getBoundingClientRect();
    const { x, y } = this.props.draft.anchor;
    const margin = 12;
    const left = x + 12 + width > window.innerWidth - margin ? Math.max(margin, x - width - 12) : x + 12;
    const top = y + 12 + height > window.innerHeight - margin ? Math.max(margin, window.innerHeight - height - margin) : y + 12;
    Object.assign(form.style, { left: left + "px", top: top + "px" });
    form.querySelector("button")?.focus({ preventScroll: true });
  }

  protected override render() {
    const { label, saving, onSave, onCancel } = this.props;
    const { category, text } = this;
    const t = translations();
    const categories = annotationTexts(t, FINDING.name).values;
    const submit = () => {
      if (category && !saving) onSave(category, text.trim());
    };

    return html`<form
      class="finding-form"
      aria-label=${t.findings.new}
      @submit=${(e: Event) => {
        e.preventDefault();
        submit();
      }}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
      }}
    >
      <p class="finding-form__title">
        <strong>${t.findings.new}</strong>
        <span class="muted">${label}</span>
      </p>
      <div class="finding-form__categories" role="radiogroup" aria-label=${t.findings.category}>
        ${FINDING.values.map(
          (v) =>
            html`<button
              type="button"
              role="radio"
              aria-checked=${category === v.label}
              class="choice choice--sm"
              @click=${() => (this.category = v.label)}
            >
              ${categories[v.label] ?? v.label}
            </button>`,
        )}
      </div>
      <textarea
        class="textarea"
        placeholder=${t.findings.commentOptional}
        .value=${text}
        @input=${(e: Event) => (this.text = (e.target as HTMLTextAreaElement).value)}
        rows=${3}
      ></textarea>
      <div class="finding-form__actions">
        <span class="muted finding-form__hint">
          <kbd class="kbd">${t.keys.ctrl}</kbd>
          <kbd class="kbd">↵</kbd>
        </span>
        <button type="button" class="btn btn--sm btn--ghost" @click=${onCancel}>${t.common.cancel}</button>
        <button type="submit" class="btn btn--sm btn--primary" ?disabled=${!category || saving}>${t.common.save}</button>
      </div>
    </form>`;
  }
}
