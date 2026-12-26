import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {PreferencesProvider} from './lib/i18n.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <PreferencesProvider>
    <App />
  </PreferencesProvider>,
);
