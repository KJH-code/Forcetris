import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Every browser that can run the game reads woff2, so the older copies the
// font package lists beside them would only be files nobody asks for.
const woff2Only: Plugin = {
	name: 'woff2-only',
	enforce: 'pre',
	transform(code, id) {
		if (id.includes('@fontsource') && id.endsWith('.css')) return code.replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '');
	},
};

// Relative, because the page lives under /Forcetris/ on GitHub Pages and at
// the root everywhere else.
export default defineConfig({
	base: './',
	// Which page this is, for a battle log to say.
	define: { __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'local') },
	plugins: [woff2Only, react()],
	build: {
		target: 'es2022',
		chunkSizeWarningLimit: 1200,
		// A font is cut into pieces so that a page fetches only the ones it
		// writes with. Folded into the stylesheet, everybody fetches them all.
		assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
	},
	// The build machine has two slow cores, and one test draws every foe in
	// every pose: slow there is not broken.
	test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'], testTimeout: 30_000 },
});
