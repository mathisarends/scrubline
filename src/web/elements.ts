import { LitElement, type ReactiveControllerHost } from "lit";

/** Render in the document so the shared styles and layout apply across components. */
export class LightElement extends LitElement {
  protected override createRenderRoot() {
    return this;
  }
}

export function watch(host: ReactiveControllerHost, subscribe: (listener: () => void) => () => void) {
  let unsubscribe: (() => void) | undefined;
  host.addController({
    hostConnected() {
      unsubscribe = subscribe(() => host.requestUpdate());
    },
    hostDisconnected() {
      unsubscribe?.();
    },
  });
}
