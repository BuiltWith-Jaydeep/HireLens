// React Error Boundary — architecture.md §8.
//
// Boundaries catch RENDER errors only; async/data errors come from TanStack
// Query's isError and are handled by StateWrapper. Wrapping each role layout
// and each heavy section means a crash shows a recoverable message, never a
// white screen.

import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { Button } from "./Button";

interface Props {
  children: ReactNode;
  /** Shown instead of the default panel, if provided. */
  fallback?: ReactNode;
  /** Name of the area, used in the message ("the pipeline board"). */
  area?: string;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // In the backend phase this goes to an error reporting service.
    console.error("[HireLens] Render error:", error, info.componentStack);
  }

  reset = () => this.setState({ hasError: false });

  render() {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    const area = this.props.area ?? "this section";

    return (
      <div
        role="alert"
        className="glass-subtle flex flex-col items-center gap-3 px-6 py-10 text-center"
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
          <p className="text-base font-semibold text-[var(--ink)]">
            {area.charAt(0).toUpperCase() + area.slice(1)} stopped responding.
          </p>
          <p className="mt-1 text-sm text-[var(--ink-2)]">
            The rest of the page still works. Reloading this section usually
            fixes it.
          </p>
        </div>
        <Button variant="secondary" onClick={this.reset}>
          Reload section
        </Button>
      </div>
    );
  }
}
