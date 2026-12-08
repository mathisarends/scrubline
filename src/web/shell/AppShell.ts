import { Archive, Check, ChevronsUpDown, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, SquarePlay } from "lucide-static";
import { html, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { ref } from "lit/directives/ref.js";
import { styleMap } from "lit/directives/style-map.js";
import type { QueryObserverResult } from "@tanstack/query-core";
import { healthQuery, projectsQuery, type Health } from "../api";
import { LightElement, watch } from "../elements";
import { translations } from "../i18n";
import { icon } from "../icons";
import { getSidebarCollapsed, setSidebarCollapsed, subscribePreferences } from "../preferences";
import { Query } from "../queries";
import { followLink, location, navigate, projectPath } from "../router";
import { logo, Popover } from "../ui";

interface ShellProps {
  project: string;
  breadcrumb: TemplateResult;
  actions?: TemplateResult;
  children: TemplateResult;
}

@customElement("scrub-app-shell")
class AppShell extends LightElement {
  @property({ attribute: false }) props!: ShellProps;
  private readonly health = new Query(this, healthQuery);
  private readonly projects = new Query(this, projectsQuery);
  private readonly projectMenu = new Popover(this);

  constructor() {
    super();
    watch(this, subscribePreferences);
  }

  protected override render() {
    const { project, breadcrumb, actions, children } = this.props;
    const collapsed = getSidebarCollapsed();
    const t = translations();
    const toggle = collapsed ? t.shell.expand : t.shell.collapse;

    return html`<div class=${`shell${collapsed ? " shell--collapsed" : ""}`}>
      ${this.sidebar(project, collapsed)}
      <div class="shell__main">
        <header class="topbar">
          <button
            type="button"
            class="btn btn--ghost btn--icon btn--sm topbar__toggle"
            @click=${() => setSidebarCollapsed(!collapsed)}
            aria-label=${toggle}
            aria-expanded=${!collapsed}
            data-tooltip=${toggle}
          >
            ${collapsed ? icon(PanelLeftOpen) : icon(PanelLeftClose)}
          </button>
          <nav class="breadcrumb" aria-label=${t.shell.breadcrumb}>${breadcrumb}</nav>
          ${actions ? html`<div class="topbar__actions">${actions}</div>` : null}
        </header>
        <main class="shell__content">${children}</main>
      </div>
    </div>`;
  }

  private sidebar(project: string, collapsed: boolean) {
    const { pathname } = location();
    const t = translations();
    const base = projectPath(project);
    const section = pathname.startsWith(`${base}/archive`) ? "archive" : pathname.startsWith(`${base}/settings`) ? "settings" : "runs";

    return html`<aside class="sidebar" aria-label=${t.shell.navigation}>
      <div class="sidebar__brand">
        ${logo()}
        <span class="sidebar__label">scrubline</span>
      </div>

      ${this.projectSwitcher(project, collapsed)}

      <nav class="sidebar__nav">
        <a
          href=${base}
          @click=${followLink}
          class="nav-item"
          aria-current=${ifDefined(section === "runs" ? "page" : undefined)}
          data-tooltip=${ifDefined(collapsed ? t.shell.runs : undefined)}
        >
          ${icon(SquarePlay)}
          <span class="sidebar__label">${t.shell.runs}</span>
        </a>
        <a
          href=${`${base}/archive`}
          @click=${followLink}
          class="nav-item"
          aria-current=${ifDefined(section === "archive" ? "page" : undefined)}
          data-tooltip=${ifDefined(collapsed ? t.shell.archive : undefined)}
        >
          ${icon(Archive)}
          <span class="sidebar__label">${t.shell.archive}</span>
        </a>
      </nav>

      <div class="sidebar__footer">
        <a
          href=${`${base}/settings`}
          @click=${followLink}
          class="nav-item"
          aria-current=${ifDefined(section === "settings" ? "page" : undefined)}
          data-tooltip=${ifDefined(collapsed ? t.shell.settings : undefined)}
        >
          ${icon(SlidersHorizontal)}
          <span class="sidebar__label">${t.shell.settings}</span>
        </a>
        ${healthIndicator(this.health.result, collapsed)}
      </div>
    </aside>`;
  }

  private projectSwitcher(project: string, collapsed: boolean) {
    const projects = this.projects.result;
    const popover = this.projectMenu;
    const t = translations();

    return html`<div class="popover-anchor project-switcher" ${ref(popover.ref)}>
      <button
        type="button"
        class="project-card"
        @click=${popover.toggle}
        aria-expanded=${popover.open}
        aria-label=${t.shell.projectTitle(project)}
        data-tooltip=${ifDefined(collapsed ? t.shell.projectTitle(project) : undefined)}
      >
        ${projectAvatar({ name: project })}
        <span class="project-card__text sidebar__label">
          <span class="project-card__caption">${t.shell.project}</span>
          <span class="project-card__name truncate">${project}</span>
        </span>
        ${icon(ChevronsUpDown, "project-card__chevron sidebar__label")}
      </button>
      ${
        popover.open
          ? html`<div class="popover popover--left project-menu" role="menu">
              <p class="popover__heading">${t.shell.projects}</p>
              <div class="menu">
                ${projects.isLoading ? html`<span class="muted">${t.common.loading}</span>` : null}
                ${projects.error ? html`<span class="muted">${t.shell.projectsFailed}</span>` : null}
                ${projects.data?.map(
                  (p) =>
                    html`<button
                      type="button"
                      role="menuitemradio"
                      aria-checked=${p.name === project}
                      @click=${() => {
                        popover.setOpen(false);
                        navigate(projectPath(p.name));
                      }}
                    >
                      ${projectAvatar({ name: p.name, small: true })}
                      <span class="truncate">${p.name}</span>
                      ${p.name === project ? icon(Check, "menu__check") : null}
                    </button>`,
                )}
              </div>
            </div>`
          : null
      }
    </div>`;
  }
}

/** A letter on a tint picked from the name, so projects are told apart at a glance. */
function projectAvatar({ name, small = false }: { name: string; small?: boolean }) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return html`<span
    class=${`project-card__avatar${small ? " project-card__avatar--sm" : ""}`}
    style=${styleMap({ "--avatar-hue": hash % 360 })}
    aria-hidden="true"
  >
    ${name.charAt(0).toUpperCase()}
  </span>`;
}

function healthIndicator(health: QueryObserverResult<Health>, collapsed: boolean) {
  const t = translations();
  const ok = health.data?.ok === true;
  const version = health.data?.version?.split(".").slice(0, 2).join(".");
  const backend = health.data?.backend ?? "Phoenix";
  const text = health.isLoading ? t.shell.checking(backend) : ok ? t.shell.connected(backend, version) : t.shell.unreachable(backend);
  // Collapsed, the tooltip carries the text; when down, it carries the error.
  const detail = ok ? (collapsed ? text : null) : (health.data?.error ?? health.error?.message ?? (collapsed ? text : null));

  return html`<div
    class="health"
    data-state=${health.isLoading ? "pending" : ok ? "ok" : "down"}
    data-tooltip=${ifDefined(detail)}
    role="status"
  >
    <span class="health__dot" aria-hidden="true"></span>
    <span class="sidebar__label truncate">${text}</span>
  </div>`;
}
