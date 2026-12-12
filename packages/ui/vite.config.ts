import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Used by Vitest for component tests and by the shadcn CLI to detect the framework.
export default defineConfig({ plugins: [react()] });
