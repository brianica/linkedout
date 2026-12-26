import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConsentGate } from '../../components/ConsentGate';
import '../../components/style.css';
import { App } from './App';
import './contacts.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConsentGate>
      <App />
    </ConsentGate>
  </StrictMode>,
);
