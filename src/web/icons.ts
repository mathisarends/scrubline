import { html } from "lit";
import { unsafeSVG } from "lit/directives/unsafe-svg.js";

/** The SVG paths come from the installed Lucide icon set. */
export function icon(markup: string, className = "") {
  const name = markup.match(/class="([^"]+)"/)?.[1];
  const paths = markup.slice(markup.indexOf(">", markup.indexOf("<svg")) + 1, markup.lastIndexOf("</svg>"));
  return html`<svg
    class=${className ? `${name} ${className}` : name}
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    ${unsafeSVG(paths)}
  </svg>`;
}
