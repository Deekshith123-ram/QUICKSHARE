import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initNativeBridge } from './utils/nativeBridge';
import { registerQuickShareServiceWorker } from './utils/fileHelpers';

void initNativeBridge();
void registerQuickShareServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
