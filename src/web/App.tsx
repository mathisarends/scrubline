import { useEffect } from "react";
import { useConfig } from "./api";
import { useT } from "./i18n";
import { RunListPage } from "./pages/RunListPage";
import { RunPage } from "./pages/RunPage";
import { SettingsPage } from "./pages/SettingsPage";
import { matchPath, navigate, useLocation } from "./router";
import { projectPath } from "./shell/AppShell";
import { ErrorState, Loading } from "./ui";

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

  if (pathname === "/") return <Home defaultProject={config.data?.defaultProject} error={config.error} />;
  return <ErrorState title={t.app.notFound} message={pathname} />;
}

function Home({ defaultProject, error }: { defaultProject: string | undefined; error: Error | null }) {
  const t = useT();
  useEffect(() => {
    if (defaultProject) navigate(projectPath(defaultProject), { replace: true });
  }, [defaultProject]);
  if (error) return <ErrorState title={t.app.serverDown} message={error.message} />;
  return <Loading />;
}
