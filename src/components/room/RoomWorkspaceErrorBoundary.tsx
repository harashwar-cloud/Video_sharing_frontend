import React from 'react';
import { AlertTriangle, Film, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';

interface RoomWorkspaceErrorBoundaryProps {
  children: React.ReactNode;
  workspaceLabel?: string;
  onRetry?: () => void;
  onSwitchToVideo?: () => void;
}

interface RoomWorkspaceErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
}

function detectChunkError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    msg
  );
}

/**
 * Isolates runtime and lazy-chunk errors inside optional Watch Room panels
 * (Online Movies, YouTube, Chrome Sync) so the room shell never collapses to a
 * blank screen and users can recover cleanly without losing their room session.
 */
export class RoomWorkspaceErrorBoundary extends React.Component<
  RoomWorkspaceErrorBoundaryProps,
  RoomWorkspaceErrorBoundaryState
> {
  constructor(props: RoomWorkspaceErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isChunkError: false,
    };
  }

  static getDerivedStateFromError(error: unknown): RoomWorkspaceErrorBoundaryState {
    const rawMessage = error instanceof Error ? error.message : String(error ?? '');
    const isChunkError = detectChunkError(error);
    return {
      hasError: true,
      isChunkError,
      errorMessage: rawMessage || 'Unexpected workspace rendering error.',
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[RoomWorkspaceErrorBoundary] Workspace render failure:', error, info.componentStack);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '', isChunkError: false });
    this.props.onRetry?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const label = this.props.workspaceLabel || 'Room Workspace';

    return (
      <section
        role="alert"
        aria-live="assertive"
        data-testid="room-workspace-error-fallback"
        className="flex-1 min-h-[260px] flex flex-col items-center justify-center rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 sm:p-8 text-center"
      >
        <div className="w-12 h-12 rounded-2xl bg-[var(--mb-error-muted)] text-[var(--mb-error)] flex items-center justify-center mb-4">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <h3 className="text-base sm:text-lg font-semibold text-[var(--mb-text-primary)] mb-1.5">
          {label} encountered a display issue
        </h3>
        <p className="text-xs sm:text-sm text-[var(--mb-text-secondary)] max-w-md mb-5">
          {this.state.isChunkError
            ? 'A page update or temporary network hiccup prevented this workspace module from loading. Reload the workspace to restore it.'
            : 'The room connection is still active, but this panel hit an unexpected error. Try reloading the workspace.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={this.handleRetry}
            data-testid="room-workspace-retry-button"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reload {label}</span>
          </Button>
          {this.state.isChunkError && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => window.location.reload()}
              data-testid="room-workspace-refresh-page-button"
            >
              <span>Refresh Page</span>
            </Button>
          )}
          {this.props.onSwitchToVideo && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={this.props.onSwitchToVideo}
              data-testid="room-workspace-fallback-video-button"
            >
              <Film className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Switch to Watch Video</span>
            </Button>
          )}
        </div>
      </section>
    );
  }
}

export default RoomWorkspaceErrorBoundary;
