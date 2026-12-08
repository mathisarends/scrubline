import { Compass, Unplug } from "lucide-react";
import { useEffect } from "react";
import { useConfig } from "./api";
import { useT } from "./i18n";
import { RunListPage } from "./pages/RunListPage";
import { RunPage } from "./pages/RunPage";
import { SettingsPage } from "./pages/SettingsPage";
import { Link, matchPath, navigate, useLocation } from "./router";
import { projectPath } from "./shell/AppShell";
import { EmptyState, ErrorState, Loading } from "./ui";

export function App() {
  const { pathname } = useLocation();
  const config = useConfig();
  const t = useT();

  const run = matchPath("/projects/:project/runs/:traceId", pathname);
  if (run) return <RunPage key={`${run.project}/${run.traceId}`} project={run.project!} traceId={run.traceId!} />;

  const archive = matchPath("/projects/:project/archive", pathname);
  if (archive) return <RunListPage key={`${archive.project}/archive`} project={archive.project!} archive />;

  const settings = matchPath("/projects/:project/settings", pathname);
  if (settings) return <SettingsPage project={settings.project!} />;

  const list = matchPath("/projects/:project", pathname);
  if (list) return <RunListPage key={list.project} project={list.project!} />;

  if (pathname === "/") return <Home defaultProject={config.data?.defaultProject} error={config.error} onRetry={() => void config.refetch()} />;
  return (
    <EmptyState fill="screen" icon={Compass} title={t.app.notFound} description={t.app.notFoundDetail} detail={pathname}>
      <Link to="/" className="btn">
        {t.app.home}
      </Link>
    </EmptyState>
  );
}

function Home({ defaultProject, error, onRetry }: { defaultProject: string | undefined; error: Error | null; onRetry: () => void }) {
  const t = useT();
  useEffect(() => {
    if (defaultProject) navigate(projectPath(defaultProject), { replace: true });
  }, [defaultProject]);
  if (error) {
    return (
      <ErrorState fill="screen" icon={Unplug} title={t.app.serverDown} description={t.app.serverDownDetail} message={error.message}>
        <button type="button" className="btn" onClick={onRetry}>
          {t.common.retry}
        </button>
      </ErrorState>
    );
  }
  return <Loading fill="screen" />;
}
