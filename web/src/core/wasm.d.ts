// Built by scripts/build-core.sh and not committed.
declare module '*/forcetris_web.mjs' {
	const create: (options: { locateFile: (path: string) => string }) => Promise<unknown>;
	export default create;
}
// Set by vite.config.ts.
declare const __BUILD__: string;
declare module '*.wasm?url' {
	const url: string;
	export default url;
}
