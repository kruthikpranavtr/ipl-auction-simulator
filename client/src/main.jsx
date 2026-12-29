import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, HashRouter, MemoryRouter } from 'react-router-dom';
import { BROWSER_MODE } from './lib/api.js';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './index.css';
import { applyColours } from './lib/kits.js';

applyColours();

// GitHub Pages only knows index.html, so the page address goes after a #
// A preview embedded in another page has no address of its own
const Router = import.meta.env.VITE_EMBEDDED === 'true' ? MemoryRouter : BROWSER_MODE ? HashRouter : BrowserRouter;

const root = ReactDOM.createRoot(document.getElementById('root'));
// Another site could show this page in a frame and lay its own buttons over it
if (BROWSER_MODE && import.meta.env.VITE_EMBEDDED !== 'true' && window.top !== window.self) root.render(<p style={{ padding: 24 }}><a href={window.location.origin + window.location.pathname} target="_top">Open IPL Auction Simulator</a></p>);
else root.render(
  <React.StrictMode>
    <ErrorBoundary>
    <Router>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </Router>
    </ErrorBoundary>
  </React.StrictMode>,
);
