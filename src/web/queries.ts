import { MutationObserver, QueryClient, QueryObserver, type QueryObserverOptions } from "@tanstack/query-core";
import type { ReactiveController, ReactiveControllerHost } from "lit";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

export class Query<T> implements ReactiveController {
  private observer!: QueryObserver<T>;
  private unsubscribe?: () => void;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly options: () => QueryObserverOptions<T>,
  ) {
    host.addController(this);
  }

  hostConnected() {
    this.observer = new QueryObserver(queryClient, this.options());
    this.unsubscribe = this.observer.subscribe(() => this.host.requestUpdate());
    this.host.requestUpdate();
  }

  hostUpdate() {
    this.observer.setOptions(this.options());
  }

  hostDisconnected() {
    this.unsubscribe?.();
  }

  get result() {
    return this.observer.getCurrentResult();
  }
}

export class Mutation<TData, TVariables, TContext> implements ReactiveController {
  private observer!: MutationObserver<TData, Error, TVariables, TContext>;
  private unsubscribe?: () => void;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly createObserver: () => MutationObserver<TData, Error, TVariables, TContext>,
  ) {
    host.addController(this);
  }

  hostConnected() {
    this.observer = this.createObserver();
    this.unsubscribe = this.observer.subscribe(() => this.host.requestUpdate());
    this.host.requestUpdate();
  }

  hostDisconnected() {
    this.unsubscribe?.();
  }

  get result() {
    return this.observer.getCurrentResult();
  }

  mutate(variables: TVariables) {
    // The observer exposes the error to the view.
    void this.observer.mutate(variables).catch(() => {});
  }
}
