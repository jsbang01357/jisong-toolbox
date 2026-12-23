import { defineConfig } from 'vite';
import { shared } from '../../scripts/vite.shared.ts';
export default defineConfig({ root: import.meta.dirname, ...shared({ base: './', outDir: 'dist' }) });
