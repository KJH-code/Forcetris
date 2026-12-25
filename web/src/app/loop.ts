export const STEP = 20; // ms a sim frame lasts.
const LONGEST = 100; // ms one picture may owe. A tab coming back owes nothing more.

// Turns real time into the room's. The room goes by the whole millisecond, and
// is brought up to the moment of a key before it is given the key: a direction
// held for so long has gone just as far on every screen, and pressing something
// moves no clock. Nothing that happens in a room stops it: a blow is felt in the
// picture, never in the keys.
export class Stepper {
	private bank = 0; // What the room has not had yet.
	private part = 0; // Into the frame under way.
	private held = 0;

	// `go` runs up to so many ms and says how many it did.
	constructor(private readonly go: (ms: number) => number) {}

	// How far between the last frame and the next one the picture is.
	get alpha(): number {
		return Math.min(1, (this.part + this.bank) / STEP);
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
		for (let whole = Math.floor(this.bank + 1e-6); whole > 0; ) {
			const ran = this.go(whole);
			if (ran <= 0) return void (this.bank = 0); // Nobody there to run.
			whole -= ran;
			this.bank = Math.max(0, this.bank - ran);
			this.part = (this.part + ran) % STEP;
		}
	}

	// Lets the room stand for a moment: the breath after a pause.
	hold(ms: number): void {
		this.held = Math.max(this.held, ms);
	}
}
