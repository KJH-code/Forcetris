// The look study as one HTML file that opens anywhere, off the network.
//   node scripts/build-look.mjs [out.html]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? join(web, 'dist-look/look.html'));

const made = await build({
	root: web,
	configFile: false,
	publicDir: false,
	logLevel: 'warn',
	plugins: [react()],
	build: { target: 'es2022', write: false, cssCodeSplit: false, chunkSizeWarningLimit: 4000, rollupOptions: { input: join(web, 'src/look/standalone.tsx') } },
});
const files = (Array.isArray(made) ? made : [made]).flatMap((m) => m.output);
const scripts = files.filter((f) => f.type === 'chunk');
if (scripts.length !== 1) throw new Error(`expected one script, got ${scripts.map((f) => f.fileName)}`);
const css = files.filter((f) => f.fileName.endsWith('.css')).map((f) => String(f.source)).join('\n');

// The display face comes in slices by character; keep the slices we write in.
const font = join(web, 'node_modules/@fontsource/black-han-sans');
const text = ['demo.ts', 'LookPage.tsx'].map((f) => readFileSync(join(web, 'src/look', f), 'utf8')).join('');
const used = new Set([...text].map((c) => c.codePointAt(0)));
const covers = (range) =>
	range.split(',').some((part) => {
		const [a, b = a] = part.trim().replace(/^U\+/i, '').split('-').map((n) => parseInt(n, 16));
		for (const c of used) if (c >= a && c <= b) return true;
		return false;
	});
const faces = readFileSync(join(font, 'index.css'), 'utf8')
	.match(/@font-face\s*\{[^}]+\}/g)
	.filter((face) => covers(face.match(/unicode-range:\s*([^;]+);/)?.[1] ?? 'U+0-10FFFF'))
	.map((face) => {
		const [, name] = face.match(/url\(\.\/files\/([^)]+\.woff2)\)/);
		const data = readFileSync(join(font, 'files', name)).toString('base64');
		return face.replace(/src:[^;]+;/, `src: url(data:font/woff2;base64,${data}) format('woff2');`);
	});

const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b090a">
<title>Forcetris</title>
<style>${faces.join('\n')}\n${css}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${scripts[0].code.replaceAll('</script', '<\\/script')}</script>
</body>
</html>
`;
const outside = [...html.matchAll(/(?:src|href)=["']https?:|url\(["']?https?:/g)];
if (outside.length) throw new Error('something still points at the network');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`${out}  ${(html.length / 1e6).toFixed(2)} MB, ${faces.length} font slices`);
