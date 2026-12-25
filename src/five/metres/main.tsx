import { createRoot } from 'react-dom/client';
import '@fontsource/hedvig-letters-sans/latin-400.css';
import '@fontsource/hedvig-letters-sans/latin-ext-400.css';
import '../shared/base.css';
import './metres.css';
import App from './App';
document.fonts.load('400 16px "Hedvig Letters Sans"').finally(() => createRoot(document.getElementById('root')!).render(<App />));
