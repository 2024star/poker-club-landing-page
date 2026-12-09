import React from 'react';
import {createRoot} from 'react-dom/client';
import Club from './Club';
import './styles.css';
const invitation=new URLSearchParams(location.hash.slice(1)).get('type')==='invite';
if(invitation&&!location.pathname.startsWith('/stafi/'))location.replace('/stafi/?setup=1'+location.hash);
else createRoot(document.getElementById('root')!).render(<React.StrictMode><Club/></React.StrictMode>);
