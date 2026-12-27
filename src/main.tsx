import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {PreferencesProvider} from './lib/i18n.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <PreferencesProvider>
    <App />
  </PreferencesProvider>,
);

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', {scope: '/', updateViaCache: 'none'})
      .then((registration) => {
        const checkForUpdates = () => {
          registration.update().catch(() => {
            // Ignore offline update check failures silently
          });
        };
        window.addEventListener('online', checkForUpdates);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForUpdates();
          }
        });
      })
      .catch(() => {
        // Keep app working normally if service worker registration is blocked
      });
  });
}
