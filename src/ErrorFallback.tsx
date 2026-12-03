import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export default class ErrorFallback extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
    this.setState({
      error,
      errorInfo
    });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#121417] text-white p-6 flex items-center justify-center font-sans">
          <div className="max-w-xl w-full bg-[#1e2226] border border-[#2c3137] rounded-2xl p-6 space-y-4 shadow-xl">
            <h1 className="text-xl font-bold text-red-400">Something went wrong.</h1>
            <p className="text-sm text-[#a1aab5]">
              An unexpected error occurred while rendering AuraMD. Reload the workspace to recover.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-cyan-500 hover:bg-cyan-600 text-white rounded-xl text-xs font-bold transition-colors"
            >
              Reload Workspace
            </button>
            <details className="whitespace-pre-wrap bg-[#121417] border border-[#2c3137] p-4 rounded-xl text-xs text-[#d1d6dc]">
              <summary className="cursor-pointer font-semibold text-[#a1aab5] mb-2">
                Show Error Details
              </summary>
              {this.state.error && this.state.error.toString()}
              {this.state.errorInfo?.componentStack && (
                <>
                  <br />
                  {this.state.errorInfo.componentStack}
                </>
              )}
            </details>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
