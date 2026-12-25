import { createRoot } from 'react-dom/client';
import '@fontsource-variable/hanken-grotesk';
import '../shared/base.css';
import './warm.css';
import App from './App';
document.fonts.load('700 16px "Hanken Grotesk Variable"').finally(() => createRoot(document.getElementById('root')!).render(<App />));
