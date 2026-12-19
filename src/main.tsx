import { createRoot } from 'react-dom/client';
import ErrorBoundary from './components/ErrorBoundary';
import { AutoUpdateManager } from './components/PWAInstall';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AutoUpdateManager />
    <App />
  </ErrorBoundary>
);
