export const STEP = 20; // ms a sim frame lasts.
const LONGEST = 100; // ms one picture may owe. A tab coming back owes nothing more.

// Turns real time into sim frames. The same stretch of time is the same
// number of frames however many pictures it was cut into. Nothing that happens
// in a room stops it: a blow is felt in the picture, never in the keys.
export class Stepper {
	private bank = 0;
	private held = 0;
	private wanted = false; // A key is waiting for a frame.

	constructor(private readonly tick: () => void) {}

	// How far between the last frame and the next one the picture is.
	get alpha(): number {
		return Math.min(1, Math.max(0, this.bank / STEP));
	}
	get still(): boolean {
		return this.held > 0;
	}

	run(ms: number): void {
		let left = Math.min(Math.max(0, ms), LONGEST);
		const spent = Math.min(this.held, left);
		this.held -= spent;
		left -= spent;
		this.bank += left;
		if (this.held > 0) return;
		while (this.bank >= STEP - 1e-6) this.once();
		if (this.wanted) this.nudge();
	}

	// A key came down: run the next frame now and pay the time back after, so
	// that nobody waits out the rest of a frame to see their own thumb. Two
	// frames of credit, or the second of two quick keys would wait for the
	// first; the count over time stays the same.
	nudge(): void {
		this.wanted = true;
		if (this.held <= 0 && this.bank > -STEP) this.once();
	}

	// Lets the room stand for a moment: the breath after a pause.
	hold(ms: number): void {
		this.held = Math.max(this.held, ms);
	}

	reset(): void {
		this.bank = this.held = 0;
		this.wanted = false;
	}

	private once(): void {
		this.bank -= STEP;
		this.wanted = false;
		this.tick();
	}
}
