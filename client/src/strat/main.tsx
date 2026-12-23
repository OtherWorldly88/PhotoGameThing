import { createRoot } from 'react-dom/client';
import { StratApp } from './StratApp.tsx';
import '../styles.css';
import '../code/code.css';
import './strat.css';

createRoot(document.getElementById('root')!).render(<StratApp />);
