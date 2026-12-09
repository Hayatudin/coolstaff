'use client';

import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ClientErrorBoundaryProps {
  children: React.ReactNode;
  context?: 'root' | 'dashboard';
}

interface ClientErrorBoundaryState {
  hasError: boolean;
}

/**
 * Keeps the surrounding layout intact and shows a simple production alert
 * if a child component fails unexpectedly.
 */
export default class ClientErrorBoundary extends React.Component<
  ClientErrorBoundaryProps,
  ClientErrorBoundaryState
> {
  constructor(props: ClientErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ClientErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ClientErrorBoundary]', error, info?.componentStack);
  }

  reset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-6 max-w-xl rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-rose-900 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle size={20} className="shrink-0 text-rose-600" />
              <div>
                <p className="text-sm font-bold text-rose-950">Something went wrong</p>
                <p className="text-xs text-rose-700 mt-0.5">
                  Please try again or refresh the page.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={this.reset}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 transition-colors cursor-pointer"
              >
                <RefreshCw size={13} />
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100/60 transition-colors cursor-pointer"
              >
                Refresh
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
