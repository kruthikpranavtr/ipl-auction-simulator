import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, HashRouter, MemoryRouter } from 'react-router-dom';
import { BROWSER_MODE } from './lib/api.js';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import './index.css';
import { applyColours } from './lib/kits.js';

applyColours();

// GitHub Pages only knows index.html, so the page address goes after a #
// A preview embedded in another page has no address of its own
const Router = import.meta.env.VITE_EMBEDDED === 'true' ? MemoryRouter : BROWSER_MODE ? HashRouter : BrowserRouter;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Router>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </Router>
  </React.StrictMode>,
);
