import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary, installErrorReporting } from '@foodcourt/ui';
import App from './App';
import { restoreLook, useLang } from './lib/i18n';
import { forgetOldTable } from './features/session/site';
import './styles/index.css';

// Old table QR links (/t/{token}) and home-screen shortcuts saved from them open the website.
forgetOldTable();
if (window.location.pathname.startsWith('/t/')) window.history.replaceState(null, '', `/${window.location.search}`);

installErrorReporting('customer');

/** Another language is a fresh start for the page: every line is drawn again, and the cart and account are kept. */
function Root() {
  const lang = useLang((s) => s.lang);
  return <App key={lang} />;
}

void restoreLook().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <Root />
      </ErrorBoundary>
    </StrictMode>
  )
);
