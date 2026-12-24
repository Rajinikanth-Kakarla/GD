import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gd-bg text-gd-text flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-gd-surface border border-gd-border rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-semibold text-gd-text">Something went wrong</h1>
            <p className="text-sm text-gd-text-muted break-words">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-gd-accent text-gd-accent-contrast hover:bg-gd-accent-hover transition-colors"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
