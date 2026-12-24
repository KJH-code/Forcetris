export const STEP = 20; // ms a sim frame lasts.
const LONGEST = 100; // ms one picture may owe. A tab coming back owes nothing more.

// Turns real time into sim frames. The same stretch of time is the same
// number of frames however many pictures it was cut into.
export class Stepper {
	private bank = 0;
	private held = 0;

	// `tick` runs one sim frame and answers how long to stand still, in ms.
	constructor(private readonly tick: () => number) {}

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
		// What is still owed when a blow freezes the room stays owed.
		while (this.held <= 0 && this.bank >= STEP - 1e-6) this.once();
	}

	// A key came down: run the next frame now and pay the time back after, so
	// that nobody waits out the rest of a frame to see their own thumb. One
	// frame of credit at most, and the count over time stays the same.
	nudge(): void {
		if (this.held <= 0 && this.bank >= 0) this.once();
	}

	hold(ms: number): void {
		this.held = Math.max(this.held, ms);
	}

	reset(): void {
		this.bank = this.held = 0;
	}

	private once(): void {
		this.bank -= STEP;
		this.hold(this.tick());
	}
}
