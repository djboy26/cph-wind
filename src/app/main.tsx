import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initMonitoring } from '../monitoring';

const draw = () => createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
// The phone apps put the phone's own GPS, sharing and so on in place first; the web build leaves all of that out.
if (import.meta.env.VITE_NATIVE) void import('../native/start').then((n) => { draw(); n.shown(); });
else { initMonitoring(); draw(); }
