/** A tiny history router for the three page types. */
const listeners = new Set<() => void>();

export function subscribeLocation(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export const location = () => new URL(window.location.href);

export function navigate(to: string, { replace = false } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  if (replace) window.history.replaceState(null, "", to);
  else window.history.pushState(null, "", to);
  listeners.forEach((listener) => listener());
}

export function setSearchParam(key: string, value: string, fallback: string) {
  const { pathname, searchParams } = location();
  if (value === fallback) searchParams.delete(key);
  else searchParams.set(key, value);
  const search = searchParams.toString();
  navigate(`${pathname}${search ? `?${search}` : ""}`, { replace: true });
}

export function matchPath(pattern: string, pathname: string): Record<string, string> | null {
  const p = pattern.split("/").filter(Boolean);
  const s = pathname.split("/").filter(Boolean);
  if (p.length !== s.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i]!.startsWith(":")) {
      try {
        params[p[i]!.slice(1)] = decodeURIComponent(s[i]!);
      } catch {
        return null;
      }
    } else if (p[i] !== s[i]) return null;
  }
  return params;
}

export function followLink(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const to = (event.currentTarget as HTMLAnchorElement).getAttribute("href");
  if (!to) return;
  event.preventDefault();
  navigate(to);
}

export const projectPath = (project: string) => `/projects/${encodeURIComponent(project)}`;
export const runPath = (project: string, traceId: string) => `${projectPath(project)}/runs/${encodeURIComponent(traceId)}`;
