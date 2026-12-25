import { HEIGHT, HIDDEN, type Place, WIDTH } from '../core/types';
import { INK, type Ink } from './ink';
import { type Air, FLOOR, PLATES, siteOf, WALLS } from './places';
import { chain, clamp, fire, flame, hash, plate, underInk } from './shapes';
import type { Rect, StageLayout } from './types';

const ROWS = HEIGHT - HIDDEN;

// Everything that is built: the room, the floor, the well and the slots. All
// of it is laid down again every frame, a few hundred triangles in all, so
// that the fire can change the colour of any face it touches.

export interface Mood {
	time: number;
	heat: number; // 0..1, how high the fire stands.
	under: number; // The light it throws on undersides.
	over: number; // Overdrive: the fire climbs the sides as well.
	flip: boolean; // The moment everything turns inside out.
}

export const pen = (cell: number) => clamp(cell * 0.09, 2, 4);
export const foot = (cell: number) => cell * 0.72;

// Where feet go. A foe whose line is not the well's stands on a ledge.
function floorOf(layout: StageLayout, cell: number): number {
	return layout.board.y + layout.board.h + foot(cell);
}

// What everything in a room is measured by, and where it all stands.
export function survey(width: number, height: number, layout: StageLayout | null, cell: number) {
	const u = clamp(Math.min(width, height) / 22, 16, 46);
	return siteOf(width, height, layout ? floorOf(layout, cell) : height * 0.86, layout, u, pen(cell));
}

export function room(ink: Ink, width: number, height: number, layout: StageLayout | null, cell: number, m: Mood, place: Place = 0, air?: Omit<Air, 'time' | 'heat'>): void {
	const site = survey(width, height, layout, cell);
	const { u, line, floor, wide } = site;
	const off = 80; // Past the edge, for when the screen is shaken.
	const well = layout?.board;
	if (place === 0 || place === 2) hall(ink, width, height, floor, u, line, wide, m);
	if (place && air) WALLS[place](ink, site, { ...air, time: m.time, heat: m.heat });
	trench(ink, width, height, floor, u, m);

	// The floor. Its lip faces the fire, its front faces us.
	const { slab, flag, lip: worn } = FLOOR[place];
	const lip = u * 0.34;
	ink.box(-off, floor, width + off * 2, height - floor + off, slab);
	ink.box(-off, floor, width + off * 2, lip, underInk(m.under, worn));
	ink.at(-off, floor).at(width + off, floor).pen(line, INK.black, false);
	ink.at(-off, floor + lip).at(width + off, floor + lip).pen(line, INK.black, false);
	const lane = u * 4.6;
	const middle = well ? well.x + well.w / 2 : width / 2;
	for (let i = -8; i <= 8; i++) {
		// Flags running away from the eye.
		const x0 = middle + i * lane;
		const x1 = middle + i * lane * 1.7;
		if (hash(i, 3) < 0.5) ink.quad(x0, floor + lip, x0 + lane, floor + lip, x1 + lane * 1.7, floor + u * 7, x1, floor + u * 7, flag);
		ink.at(x0, floor + lip).at(x1, floor + u * 7).pen(line * 0.8, INK.black, false);
	}

	if (!layout || !well) return;
	const drop = Math.min(u * 0.95, Math.max(6, (height - floor) * 0.45));
	shadow(ink, well.x - cell * 0.5, well.x + well.w + cell * 0.5, floor + lip, drop);
	layout.foes.forEach((rect) => stand(ink, rect, floor, lip, u, line, width, wide, m));
	if (layout.duel) {
		const own = layout.duel.w / WIDTH;
		const y = layout.duel.y + layout.duel.h + foot(own);
		if (floor - y > u) ledge(ink, layout.duel.x - own, layout.duel.x + layout.duel.w + own, y, u * 0.9, line, m);
	}
}

function hall(ink: Ink, width: number, height: number, floor: number, u: number, line: number, wide: boolean, m: Mood): void {
	const off = 80;
	ink.box(-off, -off, width + off * 2, height + off * 2, INK.pit);

	// The far wall: slabs of two tones in courses, each a little out of true.
	const course = u * 5.2;
	for (let r = 0, y = floor - course; y > -course - off; r++, y -= course) {
		const slab = u * 7.4;
		for (let i = -1, x = -off - (r & 1) * slab * 0.45; x < width + off; i++, x += slab) {
			const tone = hash(r * 31 + i, 5);
			const tilt = (hash(i, r) - 0.5) * u * 0.3;
			plate(ink, x, y + tilt * 0.4, slab, course, u * 0.7, tone < 0.5 ? 'tr' : 'bl').fill(tone < 0.42 ? INK.soot8 : tone < 0.8 ? INK.pit : INK.soot75);
			plate(ink, x, y + tilt * 0.4, slab, course, u * 0.7, tone < 0.5 ? 'tr' : 'bl').pen(line);
		}
	}

	// Arches with a fire kept in, one either side where there is room.
	const mouths = wide ? [width * 0.085, width * 0.62, width * 1.0] : [width * 0.13, width * 0.98];
	mouths.forEach((x, i) => {
		const w = wide ? u * 3.1 : u * 2.7;
		const top = floor - (wide ? u * 9.5 : height * 0.62);
		const h = floor - top;
		ink.at(x - w * 1.35, floor).at(x - w * 1.35, top + w * 0.9).at(x - w * 0.6, top).at(x + w * 0.6, top).at(x + w * 1.35, top + w * 0.9).at(x + w * 1.35, floor).fill(INK.soot7);
		ink.at(x - w * 1.35, floor).at(x - w * 1.35, top + w * 0.9).at(x - w * 0.6, top).at(x + w * 0.6, top).at(x + w * 1.35, top + w * 0.9).at(x + w * 1.35, floor).pen(line);
		ink.quad(x - w * 1.35, top + w * 0.9, x - w * 0.6, top, x - w * 0.45, top + w * 0.42, x - w * 0.95, top + w * 1.02, INK.shade);
		ink.quad(x - w * 0.6, top, x + w * 0.6, top, x + w * 0.45, top + w * 0.42, x - w * 0.45, top + w * 0.42, INK.iron);
		ink.at(x - w * 0.95, floor).at(x - w * 0.95, top + w * 1.02).at(x - w * 0.45, top + w * 0.42).at(x + w * 0.45, top + w * 0.42).at(x + w * 0.95, top + w * 1.02).at(x + w * 0.95, floor).fill(INK.black);
		fire(ink, x - w * 0.62, x + w * 0.62, floor, h * (0.36 + 0.2 * m.heat), w * 0.34, 400 + i * 40, m.time, 3, 1);
	});

	// Posts and the beam they carry. Near things are lighter than far ones.
	const posts = wide ? [width * 0.2, width * 0.985] : [-u * 0.4, width + u * 0.2];
	const beam = wide ? u * 1.5 : u * 1.2;
	for (const x of posts) {
		const w = u * 0.95;
		ink.box(x - w, -off, w * 2, floor + off, INK.shade);
		ink.box(x - w, -off, w * 0.5, floor + off, INK.iron);
		ink.at(x - w, -off).at(x + w, -off).at(x + w, floor).at(x - w, floor).pen(line);
		for (let y = floor - u * 3; y > beam; y -= u * 5.5) {
			ink.box(x - w * 1.25, y, w * 2.5, u * 0.8, INK.iron);
			ink.at(x - w * 1.25, y).at(x + w * 1.25, y).at(x + w * 1.25, y + u * 0.8).at(x - w * 1.25, y + u * 0.8).pen(line);
			ink.box(x - w * 1.25, y + u * 0.62, w * 2.5, u * 0.18, underInk(m.under * 0.62, INK.shade));
		}
	}
	ink.box(-off, -off, width + off * 2, beam + off, INK.shade);
	ink.box(-off, beam - u * 0.28, width + off * 2, u * 0.28, underInk(m.under * 0.5, INK.soot75));
	ink.at(-off, beam).at(width + off, beam).pen(line, INK.black, false);
	const hang = wide ? [0.045, 0.255, 0.665, 0.94] : [0.09, 0.93];
	hang.forEach((x, i) => {
		const low = beam + u * (wide ? 3.5 + 4 * hash(i, 77) : 2 + 2 * hash(i, 77));
		const px = x * width;
		chain(ink, px, beam, low, u * 0.62, i & 1 ? INK.iron : INK.shade);
		// A hook to end on.
		ink.at(px - u * 0.12, low).at(px + u * 0.12, low).at(px + u * 0.12, low + u * 0.5).at(px + u * 0.6, low + u * 0.95).at(px + u * 0.16, low + u * 1.45).at(px - u * 0.45, low + u * 1.1).fill(i & 1 ? INK.iron : INK.shade);
		ink.wedge(px - u * 0.08, low + u * 0.62, px + u * 0.32, low + u * 0.95, px - u * 0.06, low + u * 1.12, INK.pit);
	});
}

function trench(ink: Ink, width: number, height: number, floor: number, u: number, m: Mood): void {
	// The fire stands in a trench behind everything that matters.
	const tall = Math.min(height * 0.62, floor * 0.8) * (0.1 + 0.9 * m.heat);
	fire(ink, -u, width + u, floor + 2, tall, u * (0.8 + 0.8 * m.heat), 1, m.time, m.heat > 0.8 ? 4 : 3);
	if (m.over > 0.02) {
		// It has caught the walls: a few tongues the height of the room, tall
		// at the edge and shorter towards the middle.
		for (let layer = 0; layer < 3; layer++) {
			const color = [INK.ember, INK.flame, INK.straw][layer]!;
			const size = [1, 0.7, 0.42][layer]!;
			for (let i = 0; i < 3; i++) {
				const h = floor * [1.06, 0.8, 0.52][i]! * size * m.over;
				const w = u * [2.2, 1.9, 1.5][i]! * (0.55 + 0.45 * size);
				flame(ink, u * (0.2 + i * 1.5), floor, w, h, 900 + i * 7 + layer * 50, m.time, color);
				flame(ink, width - u * (0.2 + i * 1.5), floor, w, h, 930 + i * 7 + layer * 50, m.time, color);
			}
		}
	}
}

// One light, so every shadow leans the same way.
function shadow(ink: Ink, x0: number, x1: number, y: number, drop: number): void {
	const lean = drop * 1.5;
	ink.quad(x0, y, x1, y, x1 + lean, y + drop, x0 + lean, y + drop, INK.black);
}

function stand(ink: Ink, rect: Rect, floor: number, lip: number, u: number, line: number, width: number, wide: boolean, m: Mood): void {
	const y = rect.y + rect.h;
	const x0 = rect.x + rect.w * 0.12;
	const x1 = rect.x + rect.w * 0.88;
	if (Math.abs(floor - y) < u * 0.8) {
		shadow(ink, x0, x1, floor + lip, u * 0.95);
		return;
	}
	if (wide) {
		// A storey up: two legs, so that the fire still shows between them.
		for (const x of [rect.x + rect.w * 0.04, rect.x + rect.w * 0.96]) {
			const w = u * 0.7;
			ink.box(x - w, y, w * 2, floor - y, INK.shade);
			ink.box(x - w, y, w * 0.5, floor - y, INK.iron);
			ink.at(x - w, y).at(x + w, y).at(x + w, floor).at(x - w, floor).pen(line);
		}
	}
	ledge(ink, wide ? rect.x - rect.w * 0.16 : -u * 2, wide ? rect.x + rect.w * 1.16 : width + u * 2, y, u * (wide ? 0.95 : 0.8), line, m);
	shadow(ink, x0, x1, y + u * 0.2, u * 0.42);
	if (wide) shadow(ink, rect.x - rect.w * 0.1, rect.x + rect.w * 1.1, floor + lip, u * 0.95);
}

function ledge(ink: Ink, x0: number, x1: number, y: number, thick: number, line: number, m: Mood): void {
	const top = thick * 0.24;
	ink.box(x0, y, x1 - x0, thick, INK.iron);
	ink.box(x0, y, x1 - x0, top, INK.edge);
	ink.box(x0, y + thick * 0.76, x1 - x0, thick * 0.24, underInk(m.under, INK.shade));
	ink.at(x0, y).at(x1, y).at(x1, y + thick).at(x0, y + thick).pen(line);
	for (const x of [x0 + (x1 - x0) * 0.16, x0 + (x1 - x0) * 0.84]) {
		ink.quad(x - thick * 0.8, y + thick, x + thick * 0.8, y + thick, x + thick * 0.35, y + thick * 2, x - thick * 0.35, y + thick * 2, INK.shade);
		ink.at(x - thick * 0.8, y + thick).at(x + thick * 0.8, y + thick).at(x + thick * 0.35, y + thick * 2).at(x - thick * 0.35, y + thick * 2).pen(line);
	}
}

export interface WellLook extends Mood {
	danger: number; // 0..1, how close the stack is to the top.
	stack: number; // In rows.
	gauge: number; // In rows.
	alarm: number;
	sealed: number;
	cold: number;
	heavy: number;
	dim: boolean;
	lampX: number;
	lampY: number;
}

// The well is a cast plate like any other, with the shaft cut out of it.
export function well(ink: Ink, board: Rect, cell: number, look: WellLook, main: boolean): void {
	const { x, y, w, h } = board;
	const line = pen(cell);
	const side = cell * 0.5;
	const head = cell * 0.46;
	const base = foot(cell);
	const cut = cell * 0.82;
	const iron = look.flip ? INK.black : INK.iron;
	const left = x - side;
	const top = y - head;
	const wide = w + side * 2;
	const tall = h + head + base;

	plate(ink, left, top, wide, tall, cut).pen(line * 2);
	plate(ink, left, top, wide, tall, cut).fill(iron);
	if (!look.flip) {
		const t = cell * 0.17;
		ink.quad(left, top, left + wide - cut, top, left + wide - cut - t * 0.4, top + t, left + t, top + t, INK.edge);
		ink.quad(left, top, left + t, top + t, left + t, top + tall, left, top + tall, INK.edge);
		ink.quad(left + wide - cut, top, left + wide, top + cut, left + wide - t, top + cut + t * 0.4, left + wide - cut - t * 0.4, top + t, INK.edge);
		ink.quad(left + wide, top + cut, left + wide, top + tall, left + wide - t, top + tall - t, left + wide - t, top + cut + t * 0.4, INK.shade);
		// The underside is the face the fire sees.
		ink.quad(left, top + tall, left + wide, top + tall, left + wide - t, top + tall - cell * 0.28, left + t, top + tall - cell * 0.28, underInk(look.under, INK.shade));
		if (look.under > 0.68) ink.box(left + t, top + tall - cell * 0.4, wide - t * 2, cell * 0.12, underInk(look.under * 0.5, INK.iron));
	}

	// The shaft, and the four inner faces of the hole it leaves.
	const lip = cell * 0.15;
	ink.box(x - lip, y - lip, w + lip * 2, h + lip * 2, INK.black);
	if (!look.flip) {
		const alarm = look.alarm > 0.62 ? INK.alarm : 0;
		const g = line * 0.5;
		ink.quad(x - lip + g, y - lip + g, x + w + lip - g, y - lip + g, x + w, y, x, y, alarm || INK.soot8);
		ink.quad(x - lip + g, y - lip + g, x, y, x, y + h, x - lip + g, y + h + lip - g, alarm || INK.soot75);
		ink.quad(x + w + lip - g, y - lip + g, x + w, y, x + w, y + h, x + w + lip - g, y + h + lip - g, alarm || INK.shade);
		ink.quad(x - lip + g, y + h + lip - g, x + w + lip - g, y + h + lip - g, x + w, y + h, x, y + h, alarm || underInk(look.under, INK.edge));
		if (!alarm && look.danger > 0.05) {
			// Hot as high as the stack stands, a row at a time.
			for (let r = 0; r < Math.min(ROWS, Math.round(look.stack)); r++) {
				const k = look.danger * (1.15 - r / ROWS);
				const color = k > 0.75 ? INK.flame : k > 0.42 ? INK.ember : INK.blood;
				const yy = y + h - (r + 1) * cell + 1;
				ink.box(x - lip + g, yy, lip - g, cell - 2, color);
				ink.box(x + w, yy, lip - g, cell - 2, color);
			}
		}
	}
	ink.box(x, y, w, h, look.flip ? INK.white : INK.black);
	if (!look.flip) {
		for (let c = 1; c < WIDTH; c += 2) ink.box(x + c * cell, y, cell, h, INK.pit);
		if (look.dim) {
			const r = cell * 4.1;
			const lx = x + look.lampX * cell;
			const ly = clamp(y + (look.lampY - HIDDEN) * cell, y, y + h);
			const k = r * 0.414;
			// Cut to the shaft by hand: ink has no clipping.
			const cx = (v: number) => clamp(v, x, x + w);
			const cy = (v: number) => clamp(v, y, y + h);
			ink.at(cx(lx - k), cy(ly - r)).at(cx(lx + k), cy(ly - r)).at(cx(lx + r), cy(ly - k)).at(cx(lx + r), cy(ly + k)).at(cx(lx + k), cy(ly + r)).at(cx(lx - k), cy(ly + r)).at(cx(lx - r), cy(ly + k)).at(cx(lx - r), cy(ly - k)).fill(INK.soot8);
		}
	}
	if (look.heavy > 0.5) {
		for (let c = 0; c < WIDTH; c++) {
			const run = (look.time * 1.5 + hash(c, 21)) % 1;
			const yy = y + run * (h - cell * 2.2);
			const mx = x + (c + 0.5) * cell;
			ink.at(mx - cell * 0.3, yy).at(mx + cell * 0.3, yy).at(mx + cell * 0.3, yy + cell).at(mx, yy + cell * 1.5).at(mx - cell * 0.3, yy + cell).fill(INK.soot7);
		}
	}
	for (let c = 0; c < WIDTH; c++) if ((look.sealed >> c) & 1) shutter(ink, x + c * cell, y, cell, h, line);
	if (look.cold > 0.02) {
		// Ice grows inwards from the walls in blades.
		for (let i = 0; i < 14; i++) {
			const yy = y + h * (i / 14);
			const long = cell * (0.35 + 0.75 * hash(i, 61)) * look.cold;
			const deep = (h / 14) * 1.05;
			ink.wedge(x, yy, x, yy + deep, x + long, yy + deep * 0.6, i % 3 ? INK.quench : INK.frost);
			ink.wedge(x + w, yy, x + w, yy + deep, x + w - long * 0.9, yy + deep * 0.4, i % 3 === 1 ? INK.frost : INK.quench);
		}
	}

	if (!main && look.gauge < 0.05) return;
	// Rows on their way in: a slot down the left cheek with a chip for each.
	const gx = left + side * 0.2;
	const gw = side * 0.56;
	ink.box(gx - line * 0.5, y, gw + line, h, INK.black);
	for (let i = 0; i < Math.min(ROWS, Math.ceil(look.gauge - 0.05)); i++) {
		const full = clamp(look.gauge - i);
		const gh = (cell - line) * full;
		const beat = (look.time * 2.4 + i * 0.13) % 1 < 0.5;
		plate(ink, gx, y + h - i * cell - gh, gw, gh, gw * 0.45 * full).fill(look.flip ? INK.white : beat ? INK.alarm : INK.blood);
	}
}

function shutter(ink: Ink, x: number, y: number, cell: number, h: number, line: number): void {
	const slab = h / 5;
	for (let i = 0; i < 5; i++) {
		const yy = y + i * slab;
		ink.box(x, yy, cell, slab, INK.iron);
		ink.box(x, yy, cell, cell * 0.16, INK.edge);
		ink.box(x, yy + slab - cell * 0.2, cell, cell * 0.2, INK.shade);
		const my = yy + slab / 2;
		const mx = x + cell / 2;
		ink.at(mx, my - cell * 0.42).at(mx + cell * 0.26, my).at(mx, my + cell * 0.42).at(mx - cell * 0.26, my).fill(INK.black);
		ink.at(mx, my - cell * 0.24).at(mx + cell * 0.14, my).at(mx, my + cell * 0.24).at(mx - cell * 0.14, my).fill(INK.alarm);
		ink.at(x, yy).at(x + cell, yy).at(x + cell, yy + slab).at(x, yy + slab).pen(line);
	}
}

// Hold and next: the same casting with a shallower hole.
export function slot(ink: Ink, r: Rect, cell: number, look: Mood, corner: 'tr' | 'br'): void {
	const line = pen(cell);
	const cut = cell * 0.78;
	plate(ink, r.x, r.y, r.w, r.h, cut, corner).pen(line * 2);
	plate(ink, r.x, r.y, r.w, r.h, cut, corner).fill(look.flip ? INK.black : INK.iron);
	const t = cell * 0.15;
	const b = cell * 0.3;
	if (!look.flip) {
		const right = corner === 'tr' ? cut : 0;
		ink.quad(r.x, r.y, r.x + r.w - right, r.y, r.x + r.w - right, r.y + t, r.x, r.y + t, INK.edge);
		if (right) ink.quad(r.x + r.w - cut, r.y, r.x + r.w, r.y + cut, r.x + r.w - t, r.y + cut + t * 0.4, r.x + r.w - cut - t * 0.4, r.y + t, INK.edge);
		const bit = corner === 'br' ? cut : 0;
		ink.quad(r.x, r.y + r.h - t * 1.4, r.x + r.w - bit + (bit ? t : 0), r.y + r.h - t * 1.4, r.x + r.w - bit, r.y + r.h, r.x, r.y + r.h, underInk(look.under, INK.shade));
		if (bit) ink.quad(r.x + r.w, r.y + r.h - cut, r.x + r.w, r.y + r.h - cut - t, r.x + r.w - cut - t, r.y + r.h, r.x + r.w - cut, r.y + r.h, underInk(look.under, INK.shade));
	}
	const inner = cut - b * 0.6;
	plate(ink, r.x + b, r.y + b, r.w - b * 2, r.h - b * 2, inner, corner).fill(look.flip ? INK.white : INK.black);
}

// Everything in the NEXT slot past the first piece: what smoke covers. The
// slots run down or across by shape. It starts a rim early, because fog()
// keeps a rim's width inside whatever it is given.
export function pastFirst(r: Rect, slots: number, cell: number): Rect {
	const rim = cell * 0.3;
	if (r.h >= r.w) {
		const skip = r.h / slots - rim;
		return { x: r.x, y: r.y + skip, w: r.w, h: r.h - skip };
	}
	const skip = r.w / slots - rim;
	return { x: r.x + skip, y: r.y, w: r.w - skip, h: r.h };
}

// Smoke made of the same stuff as everything else: slabs with corners.
export function fog(ink: Ink, r: Rect, cell: number, time: number, shut: number): void {
	const line = pen(cell);
	const b = cell * 0.3;
	const x = r.x + b;
	const w = r.w - b * 2;
	const full = r.h - b * 2;
	const h = full * clamp(shut);
	const n = Math.max(3, Math.round(full / (cell * 1.15)));
	ink.box(x, r.y + b, w, h, INK.soot7);
	const beat = Math.floor(time * 2.5);
	for (let i = 0; i < n; i++) {
		const yy = r.y + b + (h * i) / n;
		const deep = h / n;
		const teeth = 4;
		const tone = i % 3 === 0 ? INK.iron : i % 3 === 1 ? INK.shade : INK.edge;
		for (let pass = 0; pass < 2; pass++) {
			ink.at(x, yy);
			for (let k = 0; k <= teeth; k++) ink.at(x + (w * k) / teeth, yy + deep * (0.12 + 0.5 * (k & 1) + 0.22 * hash(i * 9 + k, beat + i)) * (i ? 1 : 0));
			ink.at(x + w, yy + deep).at(x, yy + deep);
			if (pass) ink.pen(line);
			else ink.fillFrom(x + w / 2, yy + deep * 0.95, tone);
		}
	}
}

export function bars(ink: Ink, r: Rect, cell: number, shut: number): void {
	const line = pen(cell);
	const b = cell * 0.3;
	const h = (r.h - b * 2) * clamp(shut);
	const n = Math.max(3, Math.round(r.w / (cell * 1.1)));
	const w = cell * 0.2;
	for (let i = 0; i < n; i++) {
		const x = r.x + b + ((r.w - b * 2) * (i + 0.5)) / n;
		const y = r.y + b;
		for (let pass = 0; pass < 2; pass++) {
			ink.at(x - w, y).at(x + w, y).at(x + w, y + h - w * 1.6).at(x, y + h).at(x - w, y + h - w * 1.6);
			if (pass) ink.pen(line);
			else ink.fill(INK.edge);
		}
	}
	if (shut > 0.95) {
		const y = r.y + r.h * 0.5 - w;
		ink.box(r.x + b * 0.4, y, r.w - b * 0.8, w * 2, INK.iron);
		ink.at(r.x + b * 0.4, y).at(r.x + r.w - b * 0.4, y).at(r.x + r.w - b * 0.4, y + w * 2).at(r.x + b * 0.4, y + w * 2).pen(line);
	}
}

// Behind the cards and the verdict: two great plates and a low fire.
export function backdrop(ink: Ink, width: number, height: number, time: number, under: number, place: Place = 0): void {
	const off = 80;
	const u = clamp(Math.min(width, height) / 22, 16, 46);
	ink.box(-off, -off, width + off * 2, height + off * 2, INK.black);
	const line = clamp(u * 0.09, 2, 4);
	const slab = (l: number, r: number, thick: number, face: number, lit: number) => {
		ink.quad(-off, height * l, width + off, height * r, width + off, height + off, -off, height + off, face);
		ink.quad(-off, height * l, width + off, height * r, width + off, height * r + thick, -off, height * l + thick, lit);
		ink.at(-off, height * l).at(width + off, height * r).pen(line, INK.black, false);
		ink.at(-off, height * l + thick).at(width + off, height * r + thick).pen(line, INK.black, false);
	};
	const [far, farLit, near, nearLit] = PLATES[place];
	slab(0.34, 0.12, u * 0.32, far, farLit);
	slab(0.84, 0.66, u * 0.4, near, nearLit);
	fire(ink, -u, width + u, height + 4, Math.min(height * 0.2, u * 6) * (0.7 + 0.3 * under), u * 0.95, 71, time, 3);
}

// The moment of overdrive: soot driven out of white metal, from the middle.
export function burn(ink: Ink, width: number, height: number, cx: number, cy: number, time: number): void {
	const off = 80;
	ink.box(-off, -off, width + off * 2, height + off * 2, INK.white);
	const reach = Math.hypot(width, height) * 1.2;
	const near = Math.min(width, height) * 0.3;
	const beat = Math.floor(time * 24);
	for (let layer = 0; layer < 3; layer++) {
		const n = layer === 2 ? 34 : 22;
		for (let i = 0; i < n; i++) {
			const a = ((i + 0.8 * hash(i + layer * 50, beat)) / n) * Math.PI * 2;
			const thick = (layer === 2 ? 0.026 : 0.05) * (0.35 + hash(i + layer * 50, 8));
			const from = near * (1 + 0.9 * hash(i + layer * 50, beat + 5)) * (layer === 0 ? 1.5 : 1.1);
			ink.wedge(
				cx + Math.cos(a) * from, cy + Math.sin(a) * from,
				cx + Math.cos(a - thick) * reach, cy + Math.sin(a - thick) * reach,
				cx + Math.cos(a + thick) * reach, cy + Math.sin(a + thick) * reach,
				layer === 0 ? INK.straw : layer === 1 ? INK.flame : INK.black,
			);
		}
	}
}
