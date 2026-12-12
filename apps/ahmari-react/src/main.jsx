import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import AdminApp from './Admin.jsx';
import EmployeeApp from './Employee.jsx';
import InstallPWA from './InstallPWA.jsx';
import './style.css';

const isEmployee = window.location.pathname.startsWith('/employee');
const manifest = document.querySelector('link[rel="manifest"]');
if (manifest) manifest.href = isEmployee ? '/employee-manifest.webmanifest' : '/manifest.webmanifest';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

const page = window.location.pathname.startsWith('/admin')
  ? <AdminApp />
  : isEmployee ? <EmployeeApp /> : <App />;

createRoot(document.getElementById('root')).render(<>{page}<InstallPWA /></>);
