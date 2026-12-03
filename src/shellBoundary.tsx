import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useSettings } from './context/SettingsContext';

interface BoundaryProps {
  children: ReactNode;
  title: string;
  /** Omitted when classic is already the active style. */
  onSwitchToClassic?: () => void;
}

interface BoundaryState {
  error: Error | null;
}

class Boundary extends Component<BoundaryProps, BoundaryState> {
  public state: BoundaryState = { error: null };

  public static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Shell crashed:', error, info);
  }

  public render() {
    if (!this.state.error) return this.props.children;

    const { onSwitchToClassic } = this.props;
    const buttonStyle = {
      background: 'var(--theme-card)',
      border: '1px solid var(--theme-border)',
      color: 'var(--theme-text-primary)',
    };
    return (
      <div
        role="alert"
        className="w-full h-full flex flex-col items-center justify-center p-6 text-center select-none"
        style={{ background: 'var(--theme-bg)', color: 'var(--theme-text-primary)' }}
      >
        <AlertTriangle className="w-8 h-8 mb-3 text-[#f38ba8]" strokeWidth={2} />
        <h2 className="text-base font-semibold mb-1">{this.props.title}</h2>
        <p
          className="text-xs max-w-sm mb-4 line-clamp-2"
          style={{ color: 'var(--theme-text-secondary)' }}
        >
          {this.state.error.message || 'An unexpected error occurred.'}
        </p>
        <div className="flex items-center gap-2">
          {/* A rejected lazy chunk stays rejected until the page reloads, so retry = reload. */}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={buttonStyle}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reload</span>
          </button>
          {onSwitchToClassic && (
            <button
              type="button"
              onClick={() => {
                onSwitchToClassic();
                this.setState({ error: null });
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{ background: 'var(--theme-accent)', color: 'var(--theme-on-accent)' }}
            >
              Switch to classic style
            </button>
          )}
        </div>
      </div>
    );
  }
}

/**
 * Catches a crashing UI shell or a failed lazy chunk and offers the way out: retry, or fall back
 * to the classic layout (which persists as the user's style).
 */
export const ShellBoundary: React.FC<{ title: string; children: ReactNode }> = ({
  title,
  children,
}) => {
  const { settings, updateSettings } = useSettings();
  const isClassic = (settings.uiStyle ?? 'classic') === 'classic';
  return (
    <Boundary
      title={title}
      onSwitchToClassic={isClassic ? undefined : () => updateSettings({ uiStyle: 'classic' })}
    >
      {children}
    </Boundary>
  );
};
