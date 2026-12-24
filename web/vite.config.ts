import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Relative, because the page lives under /Forcetris/ on GitHub Pages and at
// the root everywhere else.
export default defineConfig({
	base: './',
	plugins: [react()],
	build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
	test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'] },
});
