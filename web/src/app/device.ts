// What the game is running on, as far as a browser will say.

// Who paints: the graphics card, by name where the browser gives it.
export function painterOf(gl: WebGL2RenderingContext): string {
	const names = gl.getExtension('WEBGL_debug_renderer_info');
	return String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

let painter: string | null = null;
function thePainter(): string {
	if (painter !== null) return painter;
	const gl = document.createElement('canvas').getContext('webgl2');
	painter = gl ? painterOf(gl) : '';
	gl?.getExtension('WEBGL_lose_context')?.loseContext();
	return painter;
}

export function device() {
	return {
		browser: navigator.userAgent,
		painter: thePainter(),
		cores: navigator.hardwareConcurrency,
		touch: navigator.maxTouchPoints,
		screen: [screen.width, screen.height],
		page: [innerWidth, innerHeight],
		ratio: devicePixelRatio,
	};
}
