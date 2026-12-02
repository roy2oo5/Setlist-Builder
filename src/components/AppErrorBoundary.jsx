import React from 'react';
import { APP_NAME } from '../brand';

const isChunkError = (error) => /dynamically imported module|Importing a module script failed|error loading dynamically|preload CSS/i
  .test(String(error?.message || error));

/**
 * Keeps one broken screen from blanking the whole app. The common case is a
 * screen's code chunk failing to download (a flaky connection, or an open tab
 * outliving a deploy); a reload fetches the current build.
 */
export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error(`${APP_NAME} could not show this screen:`, error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="app-error" role="alert">
        <h1>This screen did not load</h1>
        <p>{isChunkError(error)
          ? `Part of ${APP_NAME} could not be downloaded. Check your connection, then reload.`
          : 'Something went wrong while showing this screen. Reload to try again.'}</p>
        <button onClick={() => window.location.reload()} type="button">Reload</button>
      </div>
    );
  }
}
