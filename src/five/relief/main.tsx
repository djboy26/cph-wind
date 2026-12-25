import { createRoot } from 'react-dom/client';
import '@fontsource/hedvig-letters-serif/latin-400.css';
import '@fontsource/hedvig-letters-serif/latin-ext-400.css';
import '@fontsource-variable/figtree/wght.css';
import '../shared/base.css';
import './relief.css';
import App from './App';
document.fonts.load('16px "Hedvig Letters Serif"').finally(() => createRoot(document.getElementById('root')!).render(<App />));
