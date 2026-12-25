const MOST = 6; // Pictures kept an eye on at once.

// What the graphics card has been asked for and not drawn yet. The page is
// done with a picture as soon as it has asked for it, so by the page's own
// clock a card that is two pictures behind looks the same as one that is not:
// the pictures come as often as ever, and every key shows that much later.
export class Backlog {
	private readonly out: { mark: WebGLSync; at: number }[] = [];
	// ms from asking for the last finished picture to the first look that found
	// it done. No better than the time between two looks.
	took = 0;

	constructor(private readonly gl: WebGL2RenderingContext) {}

	// Before a picture is asked for: how many of the ones before it are still
	// not done. One is what any card has; two is a card that is behind.
	look(): number {
		const { gl, out } = this;
		while (out.length && gl.getSyncParameter(out[0]!.mark, gl.SYNC_STATUS) === gl.SIGNALED) {
			const { mark, at } = out.shift()!;
			gl.deleteSync(mark);
			this.took = performance.now() - at;
		}
		return out.length;
	}

	// The last one has just been asked for.
	sent(): void {
		if (this.out.length >= MOST) return;
		const mark = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		if (mark) this.out.push({ mark, at: performance.now() });
	}

	// They went with the card.
	lose(): void {
		this.out.length = 0;
	}
	dispose(): void {
		for (const { mark } of this.out.splice(0)) this.gl.deleteSync(mark);
	}
}
