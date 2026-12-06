import React from 'react';
import {createRoot} from 'react-dom/client';
import Club from './Club';
import './styles.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><Club/></React.StrictMode>);
