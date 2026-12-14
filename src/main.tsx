import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LedgerProvider } from './state/LedgerContext';
import { ToastProvider } from './ui/primitives';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <LedgerProvider>
        <App />
      </LedgerProvider>
    </ToastProvider>
  </StrictMode>,
);
