import { Component, ReactNode } from 'react';
import type { ErrorInfo } from 'react';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Error boundary to catch and display errors gracefully
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    RundotGameAPI.error('[ErrorBoundary] Caught error:', error, errorInfo);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="error-screen">
          <div className="error-icon">⚠️</div>
          <h2 className="error-title">{/webgl/i.test(this.state.error?.message ?? '') ? 'This browser cannot draw 3D' : 'Something went wrong'}</h2>
          <p className="error-message">
            {/webgl/i.test(this.state.error?.message ?? '') ? 'Turn on hardware acceleration in your browser settings, or try Chrome, Edge or Safari' : this.state.error?.message || 'An unexpected error occurred'}
          </p>
          <button className="error-reload" onClick={this.handleReload}>
            Reload App
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
