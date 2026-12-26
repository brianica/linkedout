import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConsentGate } from '../../components/ConsentGate';
import { App } from './App';
import '../../components/style.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConsentGate>
      <App />
    </ConsentGate>
  </StrictMode>,
);
