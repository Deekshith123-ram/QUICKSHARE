import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initNativeBridge } from './utils/nativeBridge';

void initNativeBridge();

createRoot(document.getElementById('root')!).render(<App />);
