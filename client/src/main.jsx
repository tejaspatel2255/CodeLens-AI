import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initClientSentry } from './lib/sentry.js';
import App from './App.jsx';
import './index.css';

initClientSentry();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
