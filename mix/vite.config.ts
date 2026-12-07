import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Relative paths: works at a site root and inside a claude.ai artifact.
export default defineConfig({ base: './', plugins: [preact()] });
