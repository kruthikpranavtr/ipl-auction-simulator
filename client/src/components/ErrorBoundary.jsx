import { Component } from 'react';

/** Broken data (for example from a dishonest host) must not leave an empty page. */
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <h1 className="font-display text-3xl font-semibold">This page could not be shown</h1>
          <button className="btn-primary mt-5 min-h-11" onClick={() => { window.location.hash = '#/'; window.location.reload(); }}>Back to the start</button>
        </div>
      </div>
    );
  }
}
