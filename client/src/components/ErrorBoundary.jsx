import React from 'react';
import * as Sentry from '@sentry/browser';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.VITE_SENTRY_DSN?.trim()) {
      Sentry.captureException(error, { extra: { componentStack: info?.componentStack } });
    }
    console.error('ErrorBoundary caught error:', error, info?.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    } else {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-2xl border border-accentRed/40 bg-surface p-8 text-center max-w-lg mx-auto my-10 shadow-xl space-y-4"
        >
          <div className="mx-auto h-12 w-12 rounded-xl bg-accentRed/10 border border-accentRed/30 flex items-center justify-center text-accentRed">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="font-heading text-lg font-black uppercase tracking-wide text-textMain">
            {this.props.title || 'Something went wrong'}
          </h2>
          <p className="text-xs text-mutedMain leading-relaxed">
            {this.props.description ||
              'We hit an unexpected issue displaying this section. Reload to recover safely.'}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accentCyan text-background font-heading text-xs font-black uppercase tracking-wider hover:opacity-90 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{this.props.resetLabel || 'Reload Page'}</span>
            </button>
            <a
              href="https://github.com/tejaspatel2255/CodeLens-AI/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-mutedMain hover:text-textMain"
            >
              Report Issue
            </a>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
