import type { Look } from './scene';

export const CAST = ['c1s1', 'c1s8', 'c2k1', 'c1s5'] as const;
export const NAMES: Record<string, string> = { c1s1: '불티 꼬마', c1s8: '문지기', c2k1: '재 사냥개', c1s5: '녹 진드기' };
export const LOOP = 16;

// Bottom row first. A real stack: every letter pair is one whole piece.
const STACK = [
	'Ja Ib Ib Ib Ib Zc Zc Sd Le ..',
	'Ja Jf Jf Tg Zc Zc Sd Sd Le ..',
	'Ja Ja Jf Tg Tg Sh Sd Le Le ..',
	'Si Si Jf Tg Sh Sh Tj Tj Tj ..',
	'Lk Si Si Zl Sh Jm Jm Tj Tn ..',
	'Lk Lk Lk Zl Zl Lo Jm Tn Tn ..',
	'Op Op Oq Oq Zl Lo Jm Tr Tn ..',
	'Op Op Oq Oq Lo Lo Tr Tr Tr ..',
	'Js Js Js Jt .. .. .. .. .. ..',
	'Js Jt Jt Jt .. .. .. .. .. ..',
];

type Cells = readonly number[];
interface Turn {
	form: number;
	from: number; // When it appears, and when it is slammed down.
	to: number;
	way: readonly Cells[]; // The shapes it is turned through on the way.
	x: number; // Columns of the first shape, and the last.
	goal: number;
	then?: (look: Look) => void;
}

const I = 0, O = 1, T = 2, J = 5, L = 6;
const FLAT_I = [0, 0, 1, 0, 2, 0, 3, 0];
const TALL_I = [0, 0, 0, 1, 0, 2, 0, 3];
const SQUARE = [0, 0, 1, 0, 0, 1, 1, 1];

const TURNS: Turn[] = [
	{ form: O, from: 0.25, to: 1.05, way: [SQUARE], x: 4, goal: 4 },
	{ form: L, from: 1.2, to: 2.1, way: [[0, 0, 1, 0, 2, 0, 2, 1]], x: 3, goal: 7 },
	{ form: L, from: 2.25, to: 3.2, way: [[0, 0, 1, 0, 2, 0, 2, 1], [0, 0, 0, 1, 0, 2, 1, 0], [0, 1, 1, 1, 2, 1, 0, 0]], x: 3, goal: 6, then: (k) => k.clear(58, 1) },
	{ form: T, from: 4.05, to: 4.95, way: [[0, 0, 1, 0, 2, 0, 1, 1]], x: 3, goal: 0 },
	{ form: I, from: 5.1, to: 6.2, way: [FLAT_I, TALL_I], x: 3, goal: 9, then: (k) => k.clear(146, 3, { crack: true }) },
	{ form: O, from: 7.9, to: 8.7, way: [SQUARE], x: 4, goal: 4 },
	{ form: J, from: 10.55, to: 11.45, way: [[0, 0, 1, 0, 2, 0, 0, 1]], x: 3, goal: 6 },
	{ form: I, from: 11.6, to: 12.35, way: [FLAT_I, TALL_I], x: 3, goal: 9, then: (k) => k.clear(312, 3, { kill: true }) },
];

const BEATS: [number, (d: Demo) => void][] = [
	[4.4, (d) => d.look.windup(2.6)],
	[9.45, (d) => d.look.attack()],
	[10.85, (d) => d.look.overdrive(true)],
	[14.3, (d) => {
		d.look.overdrive(false);
		d.cast = (d.cast + 1) % CAST.length;
		d.look.setFoe(CAST[d.cast]!, true);
	}],
	[14.95, (d) => d.stackUp()],
];

// The scripted fight. It runs on the wall clock, so a held frame is a held
// frame and the loop still takes exactly as long as it says.
export class Demo {
	time = 0;
	loops = 0;
	private turn = -1;
	private beat = 0;
	private landed = true;
	private free = 0; // Seconds left of somebody playing with the buttons.
	private column = 0;
	private busy = 0;

	constructor(readonly look: Look, public cast = 0) {
		look.setFoe(CAST[cast]!, false);
		look.well.fill(STACK);
	}

	stackUp(): void {
		this.look.well.fill(STACK, 0.35);
		this.look.well.lift(11);
		this.look.well.kick(0, 14, 0);
	}

	// Somebody wants to see one thing now. The script waits, then begins again.
	take(): void {
		if (this.free <= 0) {
			this.look.well.piece(-1, null);
			this.look.overdrive(false);
		}
		this.free = 3.4;
	}
	private restart(): void {
		this.time = 0;
		this.turn = -1;
		this.beat = 0;
		this.landed = true;
		this.look.clearQueue();
		this.look.overdrive(false);
		if (this.look.foe.state === 'dead' || this.look.hud.hp < 1) this.look.setFoe(CAST[this.cast]!, true);
		this.stackUp();
	}
	choose(cast: number): void {
		this.cast = cast;
		this.take();
		this.look.setFoe(CAST[cast]!, true);
	}
	play(name: string): void {
		const { look } = this;
		this.take();
		const { well } = look;
		const slam = (form: number, cells: Cells, x: number) => {
			well.piece(form, cells.map((c, i) => c + (i & 1 ? 17 : x)), true);
			look.drop(well.landing(), form);
		};
		// Whatever is asked for, the rows are made ready for it.
		const ready = (rows: number) => {
			well.fill(STACK.slice(0, 8));
			if (rows < 4) well.fill(STACK.slice(0, 8).map((r, y) => (y >= 8 - rows ? r : r.replace(/\.\.$/, 'Gz'))));
		};
		if (look.foe.state === 'dead') look.setFoe(CAST[this.cast]!, false);
		if (name === 'drop') {
			this.column = (this.column + 3) % 8;
			if (well.height() > 16) well.fill(STACK);
			slam(O, SQUARE, this.column);
		} else if (name === 'double') {
			ready(4);
			well.fill([...STACK.slice(0, 8), 'Js Js Js Jt Ou Ou .. Lw Lw Lw', 'Js Jt Jt Jt Ou Ou .. .. .. Lw']);
			slam(L, [0, 1, 1, 1, 2, 1, 0, 0], 6);
			look.clear(58, 1);
		} else if (name === 'combo') {
			for (let i = 0; i < 4; i++) {
				look.after(i * 0.62, () => {
					well.fill([...STACK.slice(0, 7 - i), 'Op Op Oq Oq Lo Lo Tr Tr Tr ..']);
					slam(I, TALL_I, 9);
					look.clear(24 + i * 9, 0);
				});
			}
			this.free = 5.4;
		} else if (name === 'quad') {
			ready(4);
			slam(I, TALL_I, 9);
			look.clear(146, 3, { crack: look.foe.state === 'windup' });
		} else if (name === 'windup') look.windup(2.6);
		else if (name === 'break') look.shatter();
		else if (name === 'attack') look.attack();
		else if (name === 'high') {
			well.fill([...STACK, ...STACK.slice(0, 6).map((r) => r.replace(/([IOTSZJL])(\w)/g, (_, a: string, b: string) => a + b.toUpperCase()))]);
			well.lift(6);
		} else if (name === 'overdrive') {
			look.overdrive(true);
			this.free = 4;
		} else if (name === 'kill') look.kill();
	}

	step(dt: number): void {
		this.busy += dt;
		if (this.free > 0) {
			this.free -= dt;
			if (this.free <= 0) this.restart();
			return;
		}
		this.time += dt;
		const { look, time } = this;
		while (this.beat < BEATS.length && time >= BEATS[this.beat]![0]) BEATS[this.beat++]![1](this);
		const next = TURNS[this.turn + 1];
		if (next && time >= next.from) {
			this.turn++;
			this.landed = false;
		}
		const turn = TURNS[this.turn];
		if (turn && !this.landed) this.fly(turn, look, time);
		if (time >= LOOP) {
			this.time -= LOOP;
			this.loops++;
			this.turn = -1;
			this.beat = 0;
		}
	}

	private fly(turn: Turn, look: Look, time: number): void {
		const k = (time - turn.from) / (turn.to - turn.from);
		// Turned first, then walked across a column at a time, as a hand does it.
		const shape = turn.way[Math.min(turn.way.length - 1, Math.floor(k * 1.35 * turn.way.length))]!;
		const x = turn.x + Math.round((turn.goal - turn.x) * Math.min(1, Math.max(0, (k - 0.22) / 0.5)));
		let wide = 0;
		for (let i = 0; i < 8; i += 2) wide = Math.max(wide, shape[i]!);
		const y = 18 - Math.floor(k * 5.5);
		const cells = shape.map((c, i) => c + (i & 1 ? y : Math.min(x, 9 - wide)));
		look.well.piece(turn.form, cells, k < 0.03);
		if (time < turn.to) return;
		this.landed = true;
		look.drop(look.well.landing(), turn.form);
		turn.then?.(look);
	}
}
