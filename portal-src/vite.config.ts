import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({base:'/regjister/',plugins:[react()],build:{outDir:'../regjister',emptyOutDir:true,sourcemap:false},server:{allowedHosts:['terminal.local']}});
