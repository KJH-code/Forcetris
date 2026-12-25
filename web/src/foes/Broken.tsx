import { Children, type ComponentType, type CSSProperties, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { Casting } from './cast';
import css from './foe.module.css';
import {
	apply, area, askew, chip, type Cut, depth, fracture, heart, inverse, lot, margin, type Matrix, matrix, type Point, type Ring, rings, SAME, sever, splits, text, times,
	within,
} from './fracture';
import { Edge, Eye, Fire, Iron, Part, Pit, Rod, Seam, Shade, Shell, Twin } from './kit';

// A foe with some of its plates broken. The drawing is taken as it is written
// and read as geometry: whichever part a wound lands on is laid out again in
// pieces, and every other part is left exactly as drawn.

type Props = { children?: ReactNode; d?: string; t?: string; transform?: string; until?: number; bare?: ReactNode };
const METAL = new Map<unknown, string>([[Iron, css.iron!], [Edge, css.edge!], [Shade, css.shade!]]);
const WHOLE = new Set<unknown>([Pit, Fire, Eye, Seam, Rod]);
const MIRROR: Matrix = [-1, 0, 0, 1, 200, 0];

// One thing in a part, back to front. Metal has a shape of its own; the rest
// is carried along by whatever piece it sits on.
interface Item {
	look: string | null;
	ring: Ring;
	node: ReactElement | null;
	at: Matrix;
	spare: boolean;
	held: number[]; // The cuts whose loose side it is on, first to last.
}
interface Found {
	to: Matrix; // From the part's own measure to the foe's.
	items: Item[];
	cuts: { cut: Cut; wound: number; before: Item; held: number[] }[];
}

type OnPart = (part: ReactElement<Props>, at: Matrix) => ReactNode;

// Reads a drawing down to its parts. The drawings are plain functions of
// their props, so that they can simply be asked.
function walk(node: ReactNode, at: Matrix, phase: number, part: OnPart): ReactNode {
	if (Array.isArray(node)) return Children.map(node, (one) => walk(one, at, phase, part));
	if (!isValidElement<Props>(node)) return node;
	const { type, props } = node;
	const { children } = props;
	if (type === Part) return <Fragment key={node.key}>{part(node, at)}</Fragment>;
	if (METAL.has(type) || WHOLE.has(type)) return node;
	if (type === Fragment) return <Fragment key={node.key}>{each(children, at, phase, part)}</Fragment>;
	if (type === Twin)
		return (
			<Fragment key={node.key}>
				{each(children, at, phase, part)}
				<g transform="translate(200 0) scale(-1 1)">{each(children, times(at, MIRROR), phase, part)}</g>
			</Fragment>
		);
	if (type === Shell) return <Fragment key={node.key}>{each(phase < props.until! ? children : props.bare, at, phase, part)}</Fragment>;
	if (type === 'g') return <g key={node.key} {...props}>{each(children, times(at, matrix(props.transform)), phase, part)}</g>;
	if (typeof type === 'string') return node;
	return <Fragment key={node.key}>{walk((type as (props: Props) => ReactNode)(props), at, phase, part)}</Fragment>;
}
const each = (children: ReactNode, at: Matrix, phase: number, part: OnPart) =>
	Children.map(children, (one) => walk(one, at, phase, part));

function itemsOf(part: ReactElement<Props>, phase: number): Item[] {
	const items: Item[] = [];
	const read = (node: ReactNode, at: Matrix): void => {
		if (Array.isArray(node)) return node.forEach((one) => read(one, at));
		if (!isValidElement<Props>(node)) return;
		const { type, props } = node;
		const all = (children: ReactNode, by = at) => Children.forEach(children, (one) => read(one, by));
		if (METAL.has(type) || WHOLE.has(type)) {
			const own = times(at, matrix(props.t));
			const look = METAL.get(type) ?? null;
			const shapes = rings(props.d!).map((ring) => ring.map((p) => apply(own, p)));
			if (look) for (const ring of shapes) items.push({ look, ring, node: null, at: SAME, spare: false, held: [] });
			else items.push({ look: null, ring: shapes.flat(), node, at, spare: type !== Seam && type !== Rod, held: [] });
		} else if (type === Twin) {
			all(props.children);
			all(props.children, times(at, MIRROR));
		} else if (type === Shell) all(phase < props.until! ? props.children : props.bare);
		else if (type === 'g') all(props.children, times(at, matrix(props.transform)));
		else if (type === Fragment || type === Part || typeof type === 'string') all(props.children);
		else read((type as (props: Props) => ReactNode)(props), at);
	};
	Children.forEach(part.props.children, (one) => read(one, SAME));
	// Teeth are iron, but they are the mouth's.
	return items.map((item, at) => {
		const tooth = item.look && items.some((hole, i) => i < at && hole.spare && area(hole.ring) > area(item.ring) * 3 && within(heart(item.ring), hole.ring));
		return tooth ? { ...item, spare: true } : item;
	});
}

const same = (a: number[], b: number[]) => a.length === b.length && a.every((n, i) => n === b[i]);
const near = (at: Point, ring: Ring) => (within(at, ring) ? 0 : margin(at, ring));

function strike(found: Found[], spot: Point, wound: number, name: string): void {
	const cover = (at: Point) =>
		found.some(({ to, items }) => {
			const here = apply(inverse(to), at);
			return items.some(({ look, ring }) => look && within(here, ring));
		});
	// What the eye sees at that spot is what was drawn there last. With no
	// iron there at all, the nearest.
	let part: Found | null = null;
	let base: Item | null = null;
	let least = Infinity;
	for (const one of found) {
		const here = apply(inverse(one.to), spot);
		for (const item of one.items) {
			if (!item.look || item.spare || area(item.ring) < 130) continue;
			const far = near(here, item.ring);
			if (far > least) continue;
			// Of the iron in one part, the plate and not the facet on it.
			if (part === one && far === least && base && area(base.ring) > area(item.ring)) continue;
			[part, base, least] = [one, item, far];
		}
	}
	if (!part || !base) return;
	const { to, items, cuts } = part;
	const held = base.held;
	const random = lot(name, wound);
	const cut = !splits(base.ring) ? askew(base.ring, random) : fracture(base.ring, apply(inverse(to), spot), random, {
		// Round the eyes, and round any facet that would only splinter.
		spare: items.filter((item) => item !== base && item.ring.length > 2 && (item.look ? !item.spare && !splits(item.ring) : item.spare)).map((item) => item.ring),
		covered: (at) => cover(apply(to, at)),
	});
	if (!cut) return;
	const id = cuts.length;
	const next: Item[] = [];
	for (const item of items) {
		if (!same(item.held, held)) next.push(item);
		else if (item === base && !cut.wide) next.push({ ...item, held: [...held, id] });
		else if (item === base) next.push({ ...item, ring: cut.fixed }, { ...item, ring: cut.loose, held: [...held, id] });
		else if (item.look && !item.spare && cut.wide) {
			for (const ring of sever(item.ring, cut.path)) {
				const at = heart(ring);
				const loose = near(at, cut.loose) < near(at, cut.fixed);
				next.push({ ...item, ring, held: loose ? [...held, id] : held });
			}
		} else {
			// Eyes and mouths are never cut. On the loose side altogether, they go with it.
			const carried = item.ring.length > 0 && item.ring.every((p) => near(p, cut.loose) < 1);
			next.push(carried ? { ...item, held: [...held, id] } : item);
		}
	}
	cuts.push({ cut, wound, before: next.find((item) => item.ring === (cut.wide ? cut.fixed : cut.loose))!, held });
	part.items = next;
}

// What a loose piece does as its wound opens: swing on the far end, and slip.
function swing(cut: Cut, wound: number): CSSProperties {
	const [x, y] = cut.path[cut.path.length - 1]!;
	const open = `var(--w${wound})`;
	return {
		transformOrigin: `${x.toFixed(2)}px ${y.toFixed(2)}px`,
		transform: `translate(calc(${open} * ${cut.slip[0].toFixed(2)}px), calc(${open} * ${cut.slip[1].toFixed(2)}px)) rotate(calc(${open} * ${cut.degrees.toFixed(2)}deg))`,
	};
}

function Pieces({ found, worn }: { found: Found; worn: number }) {
	const { items, cuts } = found;
	const inside = (held: number[], node: ReactNode): ReactNode =>
		held.reduceRight<ReactNode>((inner, id) => (
			<g className={css.loose} style={swing(cuts[id]!.cut, cuts[id]!.wound)}>{inner}</g>
		), node);
	const mouths = new Map<Item, typeof cuts>();
	for (const one of cuts) {
		if (!one.cut.wide) continue; // Nothing gapes.
		// Later cuts replace the plate this one was in; its inside goes under
		// whatever is left of it.
		const under = items.find((item) => item === one.before) ?? items.find((item) => item.look && near(heart(item.ring), one.cut.fixed) === 0);
		if (under) mouths.set(under, [...(mouths.get(under) ?? []), one]);
	}
	// At the last, the lips of the first wounds break away.
	const lost = worn >= 1 ? 2 : worn >= 0.75 ? 1 : 0;
	return items.map((item, at) => {
		let { ring } = item;
		if (item.look)
			for (const { cut, wound } of cuts) if (cut.wide && wound < lost && ring === cut.loose) ring = chip(ring, cut.path, 9 + cut.wide * 0.7) ?? ring;
		return (
			<Fragment key={at}>
				{mouths.get(item)?.map(({ cut, wound, held }) => (
					<Fragment key={wound}>
						{inside(held, (
							<>
								<path className={css.pit} d={text(depth(cut, 1.15))} />
								<path className={css.ember} d={text(depth(cut, 0.6, 0.38))} />
								<path className={css.lip} d={text(depth(cut, 0.24, 0.16))} />
							</>
						))}
					</Fragment>
				))}
				{inside(item.held, item.look ? (
					<path className={item.look} d={text(ring)} />
				) : item.at === SAME ? item.node : (
					<g transform={`matrix(${item.at.join(' ')})`}>{item.node}</g>
				))}
			</Fragment>
		);
	});
}

export interface Wounded {
	body: ReactNode;
	cuts: Cut[];
	parts: { before: Ring[]; after: Ring[] }[]; // The iron of each broken part.
}

// Everything that is drawn, back to front, as it stands on the sheet.
export interface Layer {
	ring: Ring;
	kind: 'iron' | 'eye' | 'hole' | 'line'; // A line is open: only its points are any good.
}
const reliefs = new Map<string, Layer[]>();
export function relief(foe: string, { draw }: Casting, index: number, phase: number): Layer[] {
	const key = `${foe} ${index} ${phase}`;
	const known = reliefs.get(key);
	if (known) return known;
	const out: Layer[] = [];
	walk((draw as (props: { index: number }) => ReactNode)({ index }), SAME, phase, (part, to) => {
		for (const { look, ring, node } of itemsOf(part, phase)) {
			const type = node?.type;
			out.push({ ring: ring.map((p) => apply(to, p)), kind: look ? 'iron' : type === Eye ? 'eye' : type === Seam || type === Rod ? 'line' : 'hole' });
		}
		return null;
	});
	reliefs.set(key, out);
	return out;
}

// `count` wounds, in the order the foe takes them. The same wound is always
// the same break: a later one only adds to it.
const known = new Map<string, Wounded>();

export function wounded(foe: string, role: Casting, index: number, phase: number, count: number): Wounded {
	const key = `${foe} ${index} ${phase} ${count}`;
	let made = known.get(key);
	if (!made) known.set(key, (made = lay(foe, role, index, phase, count)));
	return made;
}

function lay(foe: string, { draw, wounds }: Casting, index: number, phase: number, count: number): Wounded {
	const drawing = (draw as (props: { index: number }) => ReactNode)({ index });
	const found: Found[] = [];
	walk(drawing, SAME, phase, (part, to) => void found.push({ to, items: itemsOf(part, phase), cuts: [] }));
	const before = found.map(({ items }) => items.filter((item) => item.look).map((item) => item.ring));
	for (let i = 0; i < count; i++) strike(found, wounds[i]!, i, foe);
	let at = 0;
	const body = walk(drawing, SAME, phase, (part) => {
		const one = found[at++]!;
		if (!one.cuts.length) return part;
		const Frame = Part as ComponentType<Props>;
		return <Frame {...part.props}><Pieces found={one} worn={count / wounds.length} /></Frame>;
	});
	return {
		body,
		cuts: found.flatMap(({ cuts }) => cuts.map(({ cut }) => cut)),
		parts: found.flatMap(({ cuts, items }, i) =>
			cuts.length ? [{ before: before[i]!, after: items.filter((item) => item.look).map((item) => item.ring) }] : []),
	};
}
