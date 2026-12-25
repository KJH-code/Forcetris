export const LOWEST = 3;
const KEEN = 2; // The tier no screen is too quick for.
const SLOW = 21; // ms a picture may take before it counts as late.
const PATIENCE = 700; // ms of lateness before something is given up.
const DESPAIR = 2600; // ms of it with nothing left to give.
const SAMPLE = 24; // Pictures from which a screen's own rate is read.
const DIET = 36; // ms: no screen shows fewer pictures than this by choice.
const AWAY = 250; // ms after which it was not the picture that took so long.
const MISSED = 1.4; // Times the screen's own rate: one of its pictures went by without us.
const BUSY = 0.5; // Share of the time spent on pictures by a machine that is hard at it.

const part = (list: number[], share: number) => [...list].sort((a, b) => a - b)[Math.floor(list.length * share)]!;

// Watches how long pictures take and says when to draw less. It counts time,
// not pictures: a machine that manages five a second must not have to draw
// forty-five bad ones before anybody listens.
export class Pace {
	tier = 0;
	// Fewer pixels, which hardly shows: the first thing to go when the card is
	// behind, and long before the eye would call it slow.
	lean = false;
	private dragged = 0; // ms of being behind like that.
	// How far apart the screen itself puts two pictures; 0 while nobody knows.
	// Phones saving their battery show thirty a second whatever they are asked
	// to draw. That is not slow, and drawing less will not help.
	private own = 0;
	private idle: number[] = [];
	private late = 0;
	private since: number[] = []; // The pictures since it began to be late.
	private was = 0; // The usual one among them, the last time something was given up.
	private same = true; // Nothing given up so far has made any difference.
	private spent: number[] = []; // What went into those pictures.
	private guess = 0; // A rate read in a fight, until a menu has had its say.
	private wrong = false; // A menu said otherwise: here it is the machine.
	private stuck = 0; // Pictures in a row that took longer than anybody is away for.

	// A picture with next to nothing in it.
	rest(ms: number): void {
		if (ms <= 0 || ms > AWAY) return;
		this.idle.push(ms);
		if (this.idle.length > SAMPLE) this.idle.shift();
		const usual = part(this.idle, 0.3);
		// If even a menu takes longer than that, it is not the screen.
		if (this.idle.length >= SAMPLE / 2) {
			this.own = usual <= DIET ? usual : 0;
			this.wrong ||= !!this.own && this.own < this.guess * 0.8;
			this.guess = 0;
		}
		this.calm();
	}

	// 'changed' when the tier did; 'worn' once there is nothing left to give.
	// `work` is how much of it went into drawing.
	feel(ms: number, work = 0): 'changed' | 'worn' | null {
		if (ms <= 0) return null;
		if (ms > AWAY) {
			// A tab coming back, a room being built. But not over and over.
			if (++this.stuck < 5) return null;
			ms = Math.min(ms, 1000);
		} else this.stuck = 0;
		this.late = ms > Math.max(SLOW, this.own * 1.25) ? this.late + ms : Math.max(0, this.late - ms * 1.5);
		if (!this.late) this.calm();
		else {
			this.since.push(ms);
			this.spent.push(work);
		}
		if (this.late < (this.tier < LOWEST ? PATIENCE : DESPAIR)) return null;

		const usual = part(this.since, 0.5);
		if (this.was) this.same &&= Math.abs(usual - this.was) < this.was * 0.06;
		this.was = usual;
		const busy = part(this.spent, 0.5) > usual * BUSY;
		this.calm();
		if (this.tier < LOWEST) {
			this.tier++;
			return 'changed';
		}
		if (busy || this.wrong || !this.same || usual > DIET) return 'worn';
		// A quarter of the work and not a moment sooner: it is the screen, which
		// may have begun to save its battery since the last menu.
		this.own = this.guess = usual;
		this.idle = [];
		this.tier = 1;
		return 'changed';
	}

	// The same for whoever's hands are quicker than their eyes. Smooth is not
	// the same as prompt: a card two pictures behind shows as many as ever, and
	// a screen that can do a hundred and forty-four gets eighty. `owed` is how
	// many the card had not finished when this one was asked for. It never has
	// the deep stage given up, or anything that would be missed: one card in
	// ten thousand can do all of it that fast.
	drag(ms: number, owed: number): boolean {
		if (ms <= 0 || ms > AWAY || this.tier >= KEEN) return false;
		const missed = !!this.own && ms > this.own * MISSED;
		const behind = missed || (!this.lean && owed >= 2);
		this.dragged = behind ? this.dragged + ms : Math.max(0, this.dragged - ms * 1.5);
		if (this.dragged < PATIENCE * 2) return false;
		this.dragged = 0;
		if (this.lean) this.tier++;
		else this.lean = true;
		return true;
	}

	private calm(): void {
		this.late = 0;
		if (this.since.length) {
			this.since = [];
			this.spent = [];
		}
	}
}
