import { useEffect, useRef, useState } from 'react';
import type { StageLayout } from '../stage/types';
import { createStage } from '../stage3d';
import { CAST, Demo, EVENTS, NAMES } from './demo';
import css from './look.module.css';

const query = new URLSearchParams(location.search);
const frozen = query.has('t');
const FRAME = 1 / 60;

type Rect = { x: number; y: number; w: number; h: number };
interface Place {
	w: number;
	h: number;
	board: Rect;
	foe: Rect;
}

function arrange(w: number, h: number): Place {
	if (w > h) {
		const cell = Math.floor(Math.min((h * 0.8) / 20, (w * 0.34) / 10));
		const board = { x: Math.round(w * 0.31 - cell * 5), y: Math.round(h * 0.9 - cell * 20), w: cell * 10, h: cell * 20 };
		const size = Math.min(w * 0.4, h * 0.66);
		return { w, h, board, foe: { x: w * 0.735 - size / 2, y: h * 0.93 - size, w: size, h: size } };
	}
	const cell = Math.min((w * 0.66) / 10, (h * 0.572) / 20);
	const board = { x: w / 2 - cell * 5, y: h - 72 - cell * 20, w: cell * 10, h: cell * 20 };
	const size = Math.min(w * 0.72, board.y - cell - 24);
	return { w, h, board, foe: { x: w / 2 - size / 2, y: board.y - cell * 1.15 - size, w: size, h: size } };
}

function layout({ board, foe }: Place): StageLayout {
	const cell = board.w / 10;
	const side = cell * (innerWidth > innerHeight ? 4.4 : 1.9);
	const x = board.x + board.w + cell * 0.7;
	return {
		board,
		hold: { x: board.x - cell * 0.7 - side, y: board.y, w: side, h: side * 0.76 },
		next: { x, y: board.y, w: side, h: side * 2.9 },
		foes: [foe],
		duel: null,
	};
}

export default function LookPage() {
	const host = useRef<HTMLDivElement>(null);
	const hud = useRef<HTMLDivElement>(null);
	const pops = useRef<HTMLDivElement>(null);
	const demo = useRef<Demo | null>(null);
	const [cast, setCast] = useState(0);

	useEffect(() => {
		let off = () => {};
		let gone = false;
		const ratio = Number(query.get('dpr')) || undefined;
		void createStage(host.current!, { shake: 1, particles: 1, ghost: true }, { steady: frozen, ratio }).then((stage) => {
			if (gone) return stage.destroy();
			let place = arrange(innerWidth, innerHeight);
			stage.setLayout(layout(place));
			const first = Math.max(0, CAST.indexOf(query.get('foe') as (typeof CAST)[number]));
			const play = new Demo(stage, first);
			demo.current = play;
			setCast(first);
			let shown = first;

			const paint = (dt: number) => {
				play.step(dt);
				play.paint(dt);
				draw(play, place, hud.current!, pops.current!);
				if (play.cast !== shown) setCast((shown = play.cast));
			};
			const walk = (seconds: number) => {
				for (let i = Math.round(seconds / FRAME); i > 0; i--) paint(FRAME);
			};
			const fit = () => {
				place = arrange(innerWidth, innerHeight);
				stage.setLayout(layout(place));
			};
			addEventListener('resize', fit);
			// For the scripts that film and measure this page.
			Object.assign(window, { stage, demo: play, walk });

			let raf = 0;
			if (frozen) {
				// Lived through one sixtieth at a time, and left there.
				const [name, at] = (query.get('fire') ?? '').split('@');
				if (name) {
					walk(Number(at) || 1.6);
					play.play(name);
				}
				walk(Number(query.get('t')) || 0);
				void document.fonts.ready.then(() => (document.body.dataset.ready = '1'));
			} else {
				let last = performance.now();
				const loop = (now: number) => {
					raf = requestAnimationFrame(loop);
					const dt = Math.min(0.1, (now - last) / 1000);
					last = now;
					paint(dt);
				};
				raf = requestAnimationFrame(loop);
			}
			off = () => {
				cancelAnimationFrame(raf);
				removeEventListener('resize', fit);
				stage.destroy();
				demo.current = null;
			};
		});
		return () => {
			gone = true;
			off();
		};
	}, []);

	return (
		<div className={css.page}>
			<div ref={host} className={css.stage} />
			<div ref={hud} className={css.hud}>
				<div className={css.line}>
					<span>{NAMES[CAST[cast]!]}</span>
					<b />
				</div>
				<div className={css.bar}>
					<i className={css.late} />
					<i className={css.fill} />
				</div>
				<div className={css.gauge}>
					<i />
				</div>
			</div>
			<div ref={pops}>
				{Array.from({ length: 5 }, (_, i) => (
					<div key={i} className={css.pop} />
				))}
			</div>
			{!query.has('bare') && (
				<div className={css.keys}>
					<div>
						{CAST.map((id, i) => (
							<button key={id} type="button" data-on={i === cast} onClick={() => demo.current?.choose(i)}>
								{NAMES[id]}
							</button>
						))}
					</div>
					<div>
						{EVENTS.map(([name, label]) => (
							<button key={name} type="button" onClick={() => demo.current?.play(name)}>
								{label}
							</button>
						))}
					</div>
				</div>
			)}
		</div>
	);
}

// Straight to the elements: sixty of these a second is no work for React.
function draw(demo: Demo, place: Place, host: HTMLDivElement, pops: HTMLDivElement): void {
	const { w, h, foe } = place;
	const wide = w > h;
	const width = wide ? foe.w * 0.78 : w * 0.72;
	host.style.width = `${width}px`;
	host.style.transform = `translate(${(wide ? foe.x + foe.w / 2 : w / 2) - width / 2}px, ${wide ? h * 0.075 : 12}px)`;
	const [line, bar, gauge] = host.children as unknown as [HTMLElement, HTMLElement, HTMLElement];
	line.lastElementChild!.textContent = String(Math.ceil(demo.hp));
	for (const fill of bar.children) (fill as HTMLElement).style.transform = `scaleX(${demo.hp / 330})`;
	gauge.style.opacity = demo.windup >= 0 ? '1' : '0';
	(gauge.firstElementChild as HTMLElement).style.transform = `scaleX(${Math.max(0, demo.windup)})`;
	for (let i = 0; i < pops.children.length; i++) {
		const el = pops.children[i] as HTMLElement;
		const pop = demo.pops[i];
		const life = pop ? 0.95 + pop.tier * 0.12 : 0;
		if (!pop || pop.age < 0 || pop.age > life) {
			el.style.opacity = '0';
			continue;
		}
		el.textContent = pop.text;
		// Slammed on, a beat of stillness, then thrown off.
		const size = pop.age < 0.09 ? 2.3 - (pop.age / 0.09) * 1.42 : 1 - 0.12 * Math.exp(-(pop.age - 0.09) * 16);
		const gone = Math.max(0, (pop.age - life + 0.22) / 0.22);
		el.style.fontSize = `${(wide ? h * 0.105 : w * 0.15) * (0.75 + pop.tier * 0.24)}px`;
		el.style.opacity = String(1 - gone);
		el.style.transform = `translate(${foe.x + foe.w * (0.24 + pop.x * 0.06)}px, ${foe.y + foe.h * 0.3 - gone * 40}px) translate(-50%, -50%) rotate(${-5 + pop.x * 3}deg) scale(${size})`;
	}
}
