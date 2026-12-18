import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '@/App';
import { initPwa } from '@/lib/pwa';
import '@/styles/tokens.css';
import '@/styles/global.css';

initPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
