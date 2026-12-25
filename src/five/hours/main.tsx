import { createRoot } from 'react-dom/client';
import '../shared/base.css';
import './hours.css';
import App from './App';
document.fonts.load('700 16px Familjen').finally(() => createRoot(document.getElementById('root')!).render(<App />));
