import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles/base.css';
import './styles/splash.css';
import './styles/model_picker.css';
import './styles/onboarding.css';
import './styles/topbar.css';
import './styles/left_rail.css';
import './styles/node_graph.css';
import './styles/viewport.css';
import './styles/right_rail.css';
import './styles/acetate_studio.css';
import './styles/memory.css';

import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
