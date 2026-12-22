import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { isHome } from './notfound/route';

const NotFound = lazy(() => import('./notfound/NotFound'));

const base = import.meta.env.BASE_URL;
const root = ReactDOM.createRoot(document.getElementById('root'));

root.render(
  <React.StrictMode>
    {isHome(window.location.pathname, base) ? (
      <App />
    ) : (
      <Suspense fallback={null}>
        <NotFound homeHref={base} />
      </Suspense>
    )}
  </React.StrictMode>
);
