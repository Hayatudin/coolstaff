'use client';

import React from 'react';
import ErrorFallback from './ErrorFallback';

interface ClientErrorBoundaryProps {
  children: React.ReactNode;
  context?: 'root' | 'dashboard';
}

interface ClientErrorBoundaryState {
  error: Error | null;
}

/**
 * Class-based React ErrorBoundary so unexpected runtime rendering exceptions
 * inside client components render a helpful recovery screen instead of a blank page.
 */
export default class ClientErrorBoundary extends React.Component<
  ClientErrorBoundaryProps,
  ClientErrorBoundaryState
> {
  constructor(props: ClientErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ClientErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ClientErrorBoundary]', error, info?.componentStack);
  }

  reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <ErrorFallback
          error={this.state.error}
          reset={this.reset}
          context={this.props.context}
        />
      );
    }

    return this.props.children;
  }
}
