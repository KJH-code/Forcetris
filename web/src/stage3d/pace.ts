export const LOWEST = 3;
const SLOW = 21; // ms a picture may take before it counts as late.
const PATIENCE = 700; // ms of lateness before something is given up.
const DESPAIR = 2600; // ms of it with nothing left to give.

// Watches how long pictures take and says when to draw less. It counts time,
// not pictures: a machine that manages five a second must not have to draw
// forty-five bad ones before anybody listens.
export class Pace {
	tier = 0;
	private late = 0;
	private even = 0; // How long pictures have come exactly thirty to the second.
	private steps = 0; // Given up while they did.

	// True when the tier went down; `worn` once there is nothing left.
	feel(ms: number): 'lower' | 'worn' | null {
		if (ms <= 0 || ms > 250) return null; // A tab coming back, a room being built.
		// Phones saving their battery show thirty pictures a second whatever they
		// are asked to draw. That is not slow, and drawing less will not help.
		const capped = Math.abs(ms - 33.3) < 1.8;
		this.even = capped ? this.even + ms : ms < SLOW ? this.even * 0.9 : 0;
		if (capped && this.steps >= 1 && this.even > 500) {
			this.late = 0;
			return null;
		}
		this.late = ms > SLOW ? this.late + ms : Math.max(0, this.late - ms * 1.5);
		if (this.late < (this.tier < LOWEST ? PATIENCE : DESPAIR)) return null;
		this.late = 0;
		if (this.even > 300) this.steps++;
		this.even = 0;
		if (this.tier >= LOWEST) return 'worn';
		this.tier++;
		return 'lower';
	}
}
