import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(
      `[ErrorBoundary] ${this.props.fallbackTitle ?? 'view'} crashed:`,
      error,
      errorInfo.componentStack,
    );
  }

  public render() {
    if (this.state.hasError) {
      const title = this.props.fallbackTitle;
      return (
        <div
          role="alert"
          className="w-full h-full flex flex-col items-center justify-center p-6 text-center select-none"
          style={{
            background: 'var(--theme-bg)',
            color: 'var(--theme-text-primary)',
          }}
        >
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4"
            style={{
              background: 'var(--theme-danger-soft)',
              border: '1px solid var(--theme-danger)',
            }}
          >
            <AlertTriangle
              className="w-6 h-6"
              style={{ color: 'var(--theme-danger)' }}
              strokeWidth={2}
              aria-hidden="true"
            />
          </div>
          <h2 className="text-base font-semibold mb-1">
            {title ? `Something went wrong in ${title}` : 'Something went wrong'}
          </h2>
          <p
            className="text-xs max-w-sm mb-4 line-clamp-2"
            style={{ color: 'var(--theme-text-secondary)' }}
          >
            {this.state.error?.message || 'An unexpected rendering error occurred in this view.'}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              this.props.onReset?.();
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            style={{
              background: 'var(--theme-accent)',
              color: 'var(--theme-on-accent)',
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
