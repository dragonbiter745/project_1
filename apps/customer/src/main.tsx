import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary, installErrorReporting } from '@foodcourt/ui';
import App from './App';
import { forgetOldTable } from './features/session/orderMode';
import './styles/index.css';

// Old table QR links (/t/{token}) and home-screen shortcuts saved from them open the website.
forgetOldTable();
if (window.location.pathname.startsWith('/t/')) window.history.replaceState(null, '', `/${window.location.search}`);

installErrorReporting('customer');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
