// A screen that threw while drawing: a plain line, Reload, and the error folded away, instead of
// a white page. One wraps the whole app; one wraps a product's view, so a broken board leaves the
// shell (the product menu, the home) working. `resetKey` clears it when you move somewhere else.

import { Component, type ErrorInfo, type ReactNode } from "react";
import { ErrorState } from "./ErrorState";

type Props = { children: ReactNode; message?: string; resetKey?: string };
type State = { error: Error | null; key: string | undefined };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Tract: a screen failed to draw", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-background">
        <ErrorState
          message={this.props.message ?? "This screen hit a problem and stopped drawing. Your work is saved; reloading usually brings it back."}
          retry="Reload"
          onRetry={() => window.location.reload()}
          detail={`${error.message}${error.stack ? `\n\n${error.stack}` : ""}`}
        />
      </div>
    );
  }
}
