import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // Di production bisa kirim ke Sentry/Logtail/dsb.
    console.error('TARU ErrorBoundary:', error, info);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: undefined });
  };

  override render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main
        role="alert"
        aria-live="assertive"
        className="grid min-h-svh place-content-center justify-items-center gap-4 bg-bg p-6 text-center text-ink"
      >
        <h1 className="font-serif text-3xl text-balance">Halaman mengalami gangguan</h1>
        <p className="max-w-sm text-sm opacity-80">
          Ada error sementara saat memuat tampilan. Coba muat ulang halaman.
        </p>
        {import.meta.env.DEV && this.state.error && (
          <pre className="max-w-md overflow-x-auto rounded-xl bg-black/25 px-4 py-2 text-left font-mono text-xs text-accent">
            {this.state.error.message}
          </pre>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={this.handleRetry}
            className="min-h-11 rounded-full border border-current px-6 text-sm font-semibold"
          >
            Coba lagi
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 rounded-full bg-accent px-6 text-sm font-bold text-accent-fg"
          >
            Muat ulang
          </button>
        </div>
      </main>
    );
  }
}
