import { createRoot } from 'react-dom/client';
import '../shared/base.css';
import './milder.css';
import App from './App';
document.fonts.load('700 16px Schibsted').finally(() => createRoot(document.getElementById('root')!).render(<App />));
