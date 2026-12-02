import React from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import { App } from './App';
import { prepareWorkspaceSession } from './store/storage';
import './styles/tokens.css';
import './styles/app.css';

void prepareWorkspaceSession().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
});
