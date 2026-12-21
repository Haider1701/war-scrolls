import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const RELOAD_KEY = "ember:chunk-reload";

/**
 * A screen or panel whose code is fetched the first time it is shown.
 *
 * After a new version is published, an open page may ask for a file that no
 * longer exists. Then we try once more, and if that fails too, reload the page
 * once to pick up the new version (never more than once a minute).
 */
export function loadWithRetry<M>(load: () => Promise<M>): () => Promise<M> {
  return async () => {
    try {
      return await load();
    } catch (first) {
      try {
        return await load();
      } catch {
        if (typeof window !== "undefined" && typeof window.location?.reload === "function") {
          let last = 0;
          try {
            last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0);
          } catch {
            /* blocked */
          }
          if (Date.now() - last > 60_000) {
            try {
              window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
            } catch {
              /* blocked */
            }
            window.location.reload();
            return new Promise<M>(() => {}); // the page is reloading
          }
        }
        throw first;
      }
    }
  };
}

type Comp<T> = T extends ComponentType<infer P> ? LazyExoticComponent<ComponentType<P>> : never;

/** React.lazy for a named export: lazyNamed(() => import("./X"), "X"). */
export function lazyNamed<M, K extends keyof M>(load: () => Promise<M>, name: K): Comp<M[K]> {
  const get = loadWithRetry(load);
  return lazy(async () => ({
    default: (await get())[name] as unknown as ComponentType<unknown>,
  })) as unknown as Comp<M[K]>;
}
