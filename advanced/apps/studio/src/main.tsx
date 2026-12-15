import { createRoot } from 'react-dom/client';
import '@tether/engine/fonts.css';
import '@tether/engine/style.css';
import './styles.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
