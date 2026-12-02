import { Component, type ReactNode } from 'react';

/** Keeps one failing screen from blanking the whole app; offers recovery without losing saved data. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="m-6 max-w-xl rounded-lg border border-error/40 bg-error-bg p-4 text-[13px]">
        <p className="font-semibold text-error">This screen ran into a problem.</p>
        <p className="mt-1 text-muted">Your programs are saved locally and are not affected. Try again, or go to another screen.</p>
        <details className="mt-2 text-faint">
          <summary className="cursor-pointer">Technical details</summary>
          <pre className="mt-1 font-mono text-[11px] whitespace-pre-wrap">{this.state.error.message}</pre>
        </details>
        <button type="button" className="mt-3 rounded-md border border-line bg-surface px-3 py-1.5" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}
