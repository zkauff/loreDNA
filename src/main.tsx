import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './LibraryApp';
import './styles.css';
import './manuscript.css';
import './components/ProjectPicker.css';
import './components/BibleOrganization.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
);
