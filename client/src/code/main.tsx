import { createRoot } from 'react-dom/client';
import { CodeApp } from './CodeApp.tsx';
import '../styles.css';
import './code.css';

createRoot(document.getElementById('root')!).render(<CodeApp />);
