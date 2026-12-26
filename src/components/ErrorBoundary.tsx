import { Component, ReactNode } from 'react';
import type { ErrorInfo } from 'react';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { bootTo } from '../boot';
import { Peak } from '../ui/Wordmark';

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
    // The loading screen would sit on top of the message.
    bootTo(1);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      const noGraphics = /webgl/i.test(this.state.error?.message ?? '');
      return (
        <div className="error-screen">
          <Peak />
          <h2>{noGraphics ? 'This browser cannot draw 3D' : 'Something went wrong'}</h2>
          <p>{noGraphics ? 'Turn on hardware acceleration in your browser settings, or try Chrome, Edge or Safari' : this.state.error?.message || 'An unexpected error occurred'}</p>
          <button type="button" className="cta" onClick={this.handleReload}>
            Reload
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
