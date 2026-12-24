import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import RideApp from './RideApp';
import { initMonitoring } from '../monitoring';

initMonitoring();
createRoot(document.getElementById('root')!).render(<StrictMode><RideApp /></StrictMode>);
