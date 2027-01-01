import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './ErrorBoundary';
import './index.css';

// Console branding — palette brand TARU
console.log(
  '%cTARU%c  Botanical Craft Aperitif · Concept, design & engineering — Alfin Yudistira (@alvyxr)',
  'font:700 22px Georgia;color:#FFD9A8;background:#5A2E17;padding:2px 8px;border-radius:4px',
  'color:inherit;font:500 12px ui-monospace,monospace',
);

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root tidak ditemukan');

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
