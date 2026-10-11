// React Error Boundary — architecture.md §8.
//
// Boundaries catch RENDER errors only; async/data errors come from TanStack
// Query's isError and are handled by StateWrapper. Wrapping each role layout
// and each heavy section means a crash shows a recoverable message, never a
// white screen.
//
// Two things the first version missed (audit CL-002 / CL-003 / GE-010):
//  - `resetKey`: the boundary clears itself when the key changes (a layout
//    passes the pathname), so one crashed page does not poison every page
//    behind it in the sidebar.
//  - a page whose code could not be downloaded (a deploy replaced the files,
//    or the connection dropped) is NOT fixed by re-rendering: React.lazy keeps
//    the failed promise. For that case the only recovery is a full reload, so
//    that is the button the user gets.

import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { Button } from "./Button";

interface Props {
  children: ReactNode;
  /** Shown instead of the default panel, if provided. */
  fallback?: ReactNode;
  /** Name of the area, used in the message ("the pipeline board"). */
  area?: string;
  /** When this value changes the boundary tries its children again. */
  resetKey?: unknown;
  /** The boundary sits above everything (no layout around it): the panel is
   *  centred on its own page. */
  fullPage?: boolean;
}

interface State {
  hasError: boolean;
  error: unknown;
}

/** True when a lazy page's JavaScript file could not be fetched or parsed. */
export function isChunkLoadError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return /dynamically imported module|importing a module script failed|loading chunk|loading css chunk|ChunkLoadError/i.test(
    text
  );
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // In the backend phase this goes to an error reporting service.
    console.error("[HireLens] Render error:", error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.hasError && prev.resetKey !== this.props.resetKey) this.reset();
  }

  reset = () => this.setState({ hasError: false, error: null });

  render() {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    const stale = isChunkLoadError(this.state.error);
    const area = this.props.area ?? "this section";

    const panel = (
      <div
        role="alert"
        className={
          this.props.fullPage
            ? "flex w-full max-w-md flex-col items-center gap-3 rounded-2xl bg-white px-6 py-10 text-center shadow-xl"
            : "glass-subtle flex flex-col items-center gap-3 px-6 py-10 text-center"
        }
      >
        <span
          className="grid h-11 w-11 place-items-center rounded-xl"
          style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
          aria-hidden
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M12 9v4M12 17v.01" />
            <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          </svg>
        </span>
        <div>
          {stale ? (
            <>
              <p className="text-base font-semibold text-[var(--ink)]">This page couldn't be loaded.</p>
              <p className="mt-1 text-sm text-[var(--ink-2)]">
                HireLens was probably updated while this tab was open, or your connection dropped. Reload the
                page to get the latest version — nothing you saved is lost.
              </p>
            </>
          ) : (
            <>
              <p className="text-base font-semibold text-[var(--ink)]">
                {area.charAt(0).toUpperCase() + area.slice(1)} stopped responding.
              </p>
              <p className="mt-1 text-sm text-[var(--ink-2)]">
                {this.props.fullPage
                  ? "Reloading the page usually fixes it."
                  : "The rest of the page still works. Reloading this section usually fixes it."}
              </p>
            </>
          )}
        </div>
        {stale || this.props.fullPage ? (
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Reload the page
          </Button>
        ) : (
          <Button variant="secondary" onClick={this.reset}>
            Reload section
          </Button>
        )}
      </div>
    );

    if (!this.props.fullPage) return panel;
    return (
      <div className="hl-app grid min-h-screen place-items-center bg-[#050816] p-6">{panel}</div>
    );
  }
}
