import { html } from "lit";
import { customElement } from "lit/decorators.js";
import { guard } from "lit/directives/guard.js";
import { keyed } from "lit/directives/keyed.js";
import { Compass, Unplug } from "lucide-static";
import { configQuery } from "./api";
import { LightElement, watch } from "./elements";
import { setFormatLocale } from "./format";
import { translations } from "./i18n";
import "./pages/RunListPage";
import "./pages/RunPage";
import "./pages/SettingsPage";
import { getLocale, getTheme, subscribePreferences } from "./preferences";
import { Query } from "./queries";
import { followLink, location, matchPath, navigate, projectPath, subscribeLocation } from "./router";
import { emptyState, errorState, loading } from "./ui";

@customElement("scrub-app")
class App extends LightElement {
  private readonly config = new Query(this, configQuery);
  private readonly dark = window.matchMedia("(prefers-color-scheme: dark)");

  constructor() {
    super();
    watch(this, subscribeLocation);
    watch(this, subscribePreferences);
  }

  override connectedCallback() {
    super.connectedCallback();
    this.dark.addEventListener("change", this.applyTheme);
  }

  override disconnectedCallback() {
    this.dark.removeEventListener("change", this.applyTheme);
    super.disconnectedCallback();
  }

  private readonly applyTheme = () => {
    const theme = getTheme();
    document.documentElement.dataset.theme = theme === "system" ? (this.dark.matches ? "dark" : "light") : theme;
  };

  protected override willUpdate() {
    const locale = getLocale();
    setFormatLocale(locale);
    document.documentElement.lang = locale;
    this.applyTheme();
  }

  protected override updated() {
    const project = this.config.result.data?.defaultProject;
    if (location().pathname !== "/" || !project) return;
    queueMicrotask(() => {
      if (this.isConnected && location().pathname === "/") navigate(projectPath(project), { replace: true });
    });
  }

  protected override render() {
    const { pathname } = location();
    const locale = getLocale();
    return keyed(
      `${locale}:${pathname}`,
      guard([locale, pathname, this.config.result.error], () => this.renderPage(pathname)),
    );
  }

  private renderPage(pathname: string) {
    const t = translations();
    const run = matchPath("/projects/:project/runs/:traceId", pathname);
    if (run) return html`<scrub-run-page .props=${{ project: run.project, traceId: run.traceId }}></scrub-run-page>`;

    const archive = matchPath("/projects/:project/archive", pathname);
    if (archive) return html`<scrub-run-list-page .props=${{ project: archive.project, archive: true }}></scrub-run-list-page>`;

    const settings = matchPath("/projects/:project/settings", pathname);
    if (settings) return html`<scrub-settings-page .props=${{ project: settings.project }}></scrub-settings-page>`;

    const list = matchPath("/projects/:project", pathname);
    if (list) return html`<scrub-run-list-page .props=${{ project: list.project }}></scrub-run-list-page>`;

    if (pathname === "/") {
      const { error, refetch } = this.config.result;
      return error
        ? errorState({
            fill: "screen",
            icon: Unplug,
            title: t.app.serverDown,
            description: t.app.serverDownDetail,
            message: error.message,
            children: html`<button type="button" class="btn" @click=${() => void refetch()}>${t.common.retry}</button>`,
          })
        : loading({ fill: "screen" });
    }

    return emptyState({
      fill: "screen",
      icon: Compass,
      title: t.app.notFound,
      description: t.app.notFoundDetail,
      detail: pathname,
      children: html`<a href="/" @click=${followLink} class="btn">${t.app.home}</a>`,
    });
  }
}
