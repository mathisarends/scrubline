import { Archive, Check, ChevronsUpDown, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, SquarePlay } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useHealth, useProjects } from "../api";
import { useT } from "../i18n";
import { useSidebarCollapsed, useTheme } from "../preferences";
import { Link, navigate, useLocation } from "../router";
import { tip } from "../tooltip";
import { Logo, usePopover } from "../ui";

export const projectPath = (project: string) => `/projects/${encodeURIComponent(project)}`;

export function AppShell({ project, breadcrumb, actions, children }: { project: string; breadcrumb: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const t = useT();
  useTheme();
  const toggle = collapsed ? t.shell.expand : t.shell.collapse;

  return (
    <div className={`shell${collapsed ? " shell--collapsed" : ""}`}>
      <Sidebar project={project} />
      <div className="shell__main">
        <header className="topbar">
          <button
            type="button"
            className="btn btn--ghost btn--icon btn--sm topbar__toggle"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={toggle}
            aria-expanded={!collapsed}
            {...tip(toggle)}
          >
            {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
          </button>
          <nav className="breadcrumb" aria-label={t.shell.breadcrumb}>
            {breadcrumb}
          </nav>
          {actions && <div className="topbar__actions">{actions}</div>}
        </header>
        <main className="shell__content">{children}</main>
      </div>
    </div>
  );
}

function Sidebar({ project }: { project: string }) {
  const { pathname } = useLocation();
  const t = useT();
  const [collapsed] = useSidebarCollapsed();
  // Labels are hidden in the collapsed sidebar: tooltips name the icons there.
  const label = (text: string) => (collapsed ? tip(text) : {});
  const base = projectPath(project);
  const section = pathname.startsWith(`${base}/archive`) ? "archive" : pathname.startsWith(`${base}/settings`) ? "settings" : "runs";

  return (
    <aside className="sidebar" aria-label={t.shell.navigation}>
      <div className="sidebar__brand">
        <Logo />
        <span className="sidebar__label">scrubline</span>
      </div>

      <ProjectSwitcher project={project} collapsed={collapsed} />

      <nav className="sidebar__nav">
        <Link to={base} className="nav-item" aria-current={section === "runs" ? "page" : undefined} {...label(t.shell.runs)}>
          <SquarePlay aria-hidden />
          <span className="sidebar__label">{t.shell.runs}</span>
        </Link>
        <Link to={`${base}/archive`} className="nav-item" aria-current={section === "archive" ? "page" : undefined} {...label(t.shell.archive)}>
          <Archive aria-hidden />
          <span className="sidebar__label">{t.shell.archive}</span>
        </Link>
      </nav>

      <div className="sidebar__footer">
        <Link to={`${base}/settings`} className="nav-item" aria-current={section === "settings" ? "page" : undefined} {...label(t.shell.settings)}>
          <SlidersHorizontal aria-hidden />
          <span className="sidebar__label">{t.shell.settings}</span>
        </Link>
        <HealthIndicator collapsed={collapsed} />
      </div>
    </aside>
  );
}

function ProjectSwitcher({ project, collapsed }: { project: string; collapsed: boolean }) {
  const projects = useProjects();
  const popover = usePopover();
  const t = useT();

  return (
    <div className="popover-anchor project-switcher" ref={popover.ref}>
      <button type="button" className="project-card" onClick={popover.toggle} aria-expanded={popover.open} aria-label={t.shell.projectTitle(project)} {...(collapsed ? tip(t.shell.projectTitle(project)) : {})}>
        <ProjectAvatar name={project} />
        <span className="project-card__text sidebar__label">
          <span className="project-card__caption">{t.shell.project}</span>
          <span className="project-card__name truncate">{project}</span>
        </span>
        <ChevronsUpDown className="project-card__chevron sidebar__label" aria-hidden />
      </button>
      {popover.open && (
        <div className="popover popover--left project-menu" role="menu">
          <p className="popover__heading">{t.shell.projects}</p>
          <div className="menu">
            {projects.isLoading && <span className="muted">{t.common.loading}</span>}
            {projects.error && <span className="muted">{t.shell.projectsFailed}</span>}
            {projects.data?.map((p) => (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={p.name === project}
                onClick={() => {
                  popover.setOpen(false);
                  navigate(projectPath(p.name));
                }}
              >
                <ProjectAvatar name={p.name} small />
                <span className="truncate">{p.name}</span>
                {p.name === project && <Check className="menu__check" aria-hidden />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** A letter on a tint picked from the name, so projects are told apart at a glance. */
function ProjectAvatar({ name, small = false }: { name: string; small?: boolean }) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span className={`project-card__avatar${small ? " project-card__avatar--sm" : ""}`} style={{ "--avatar-hue": hash % 360 } as CSSProperties} aria-hidden>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function HealthIndicator({ collapsed }: { collapsed: boolean }) {
  const health = useHealth();
  const t = useT();
  const ok = health.data?.ok === true;
  const version = health.data?.version?.split(".").slice(0, 2).join(".");
  const backend = health.data?.backend ?? "Phoenix";
  const text = health.isLoading ? t.shell.checking(backend) : ok ? t.shell.connected(backend, version) : t.shell.unreachable(backend);
  // Collapsed, the tooltip carries the text; when down, it carries the error.
  const detail = ok ? (collapsed ? text : null) : (health.data?.error ?? health.error?.message ?? (collapsed ? text : null));

  return (
    <div className="health" data-state={health.isLoading ? "pending" : ok ? "ok" : "down"} {...tip(detail)} role="status">
      <span className="health__dot" aria-hidden />
      <span className="sidebar__label truncate">{text}</span>
    </div>
  );
}
