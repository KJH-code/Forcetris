const OMEGA = Math.PI * 2 * 8.5;
const DAMPING = 0.24;
const STEP = 1 / 240;

// A kick has a direction: the screen is thrown that way and rings back. Random
// jitter reads as a broken display, a direction reads as a blow.
export class Shake {
	x = 0;
	y = 0;
	turn = 0;
	private vx = 0;
	private vy = 0;
	private vt = 0;

	kick(dx: number, dy: number, turn = 0): void {
		this.vx += dx * OMEGA;
		this.vy += dy * OMEGA;
		this.vt += turn * OMEGA;
	}

	// Small fixed steps: a spring this stiff blows up on one long frame.
	step(dt: number): void {
		for (let left = Math.min(dt, 0.1); left > 1e-6; left -= STEP) {
			const h = Math.min(STEP, left);
			this.vx += (-OMEGA * OMEGA * this.x - 2 * DAMPING * OMEGA * this.vx) * h;
			this.vy += (-OMEGA * OMEGA * this.y - 2 * DAMPING * OMEGA * this.vy) * h;
			this.vt += (-OMEGA * OMEGA * this.turn - 2 * DAMPING * OMEGA * this.vt) * h;
			this.x += this.vx * h;
			this.y += this.vy * h;
			this.turn += this.vt * h;
		}
	}

	still(): void {
		this.x = this.y = this.turn = this.vx = this.vy = this.vt = 0;
	}
}
