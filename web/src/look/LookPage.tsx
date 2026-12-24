import { useEffect, useRef, useState } from 'react';
import { CAST, Demo, NAMES } from './demo';
import css from './look.module.css';
import { type Hud, Look, type Place, warm } from './scene';

const query = new URLSearchParams(location.search);
const frozen = query.has('t');
const FRAME = 1 / 60;

const EVENTS: [string, string][] = [
	['drop', '하드드롭'], ['double', '더블'], ['combo', '콤보'], ['quad', '쿼드'], ['windup', '적 준비'], ['break', '파쇄'],
	['attack', '적 공격'], ['high', '높이 쌓기'], ['overdrive', '오버드라이브'], ['kill', '처치'],
];

function arrange(w: number, h: number): Place {
	const dpr = Math.min(Number(query.get('dpr')) || 1.5, devicePixelRatio || 1);
	if (w > h) {
		const cell = Math.floor(Math.min((h * 0.8) / 20, (w * 0.34) / 10));
		const board = { x: Math.round(w * 0.31 - cell * 5), y: Math.round(h * 0.9 - cell * 20), w: cell * 10, h: cell * 20 };
		const size = Math.min(w * 0.4, h * 0.66);
		return { w, h, dpr, board, foe: { x: w * 0.735 - size / 2, y: h * 0.93 - size, w: size, h: size } };
	}
	const cell = Math.min((w * 0.66) / 10, (h * 0.572) / 20);
	const board = { x: w / 2 - cell * 5, y: h - 72 - cell * 20, w: cell * 10, h: cell * 20 };
	const size = Math.min(w * 0.72, board.y - cell - 24);
	return { w, h, dpr, board, foe: { x: w / 2 - size / 2, y: board.y - cell * 1.15 - size, w: size, h: size } };
}

export default function LookPage() {
	const canvas = useRef<HTMLCanvasElement>(null);
	const hud = useRef<HTMLDivElement>(null);
	const pops = useRef<HTMLDivElement>(null);
	const demo = useRef<Demo | null>(null);
	const [cast, setCast] = useState(0);

	useEffect(() => {
		const look = new Look(canvas.current!, frozen);
		let place = arrange(innerWidth, innerHeight);
		look.layout(place);
		warm(CAST);
		const first = Math.max(0, CAST.indexOf(query.get('foe') as (typeof CAST)[number]));
		const play = new Demo(look, first);
		demo.current = play;
		setCast(first);
		let shown = first;

		const paint = () => {
			look.render();
			draw(look.hud, place, hud.current!, pops.current!);
			if (play.cast !== shown) setCast((shown = play.cast));
		};
		const walk = (seconds: number) => {
			for (let i = Math.round(seconds / FRAME); i > 0; i--) {
				play.step(FRAME);
				look.advance(FRAME);
			}
		};
		const fit = () => {
			place = arrange(innerWidth, innerHeight);
			look.layout(place);
			if (frozen) paint();
		};
		addEventListener('resize', fit);
		// For the scripts that film and measure this page.
		Object.assign(window, { look, demo: play, walk, paint });

		let raf = 0;
		if (frozen) {
			// Lived through unseen, one sixtieth at a time, then drawn once.
			const [name, at] = (query.get('fire') ?? '').split('@');
			const t = Number(query.get('t')) || 0;
			if (name) {
				walk(Number(at) || 0.5);
				play.play(name);
			}
			walk(t);
			void document.fonts.ready.then(() => {
				paint();
				document.body.dataset.ready = '1';
			});
		} else {
			let last = performance.now();
			let owed = 0;
			const loop = (now: number) => {
				raf = requestAnimationFrame(loop);
				const dt = Math.min(0.1, (now - last) / 1000);
				last = now;
				look.pace(dt * 1000);
				owed += dt;
				while (owed >= FRAME) {
					owed -= FRAME;
					play.step(FRAME);
					look.advance(FRAME);
				}
				paint();
			};
			raf = requestAnimationFrame(loop);
		}
		return () => {
			cancelAnimationFrame(raf);
			removeEventListener('resize', fit);
			look.dispose();
			demo.current = null;
		};
	}, []);

	return (
		<div className={css.page}>
			<canvas ref={canvas} onPointerDown={(e) => demo.current?.look.poke(e.clientX, e.clientY)} />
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
function draw(state: Hud, place: Place, host: HTMLDivElement, pops: HTMLDivElement): void {
	const { w, h, foe } = place;
	const wide = w > h;
	const width = wide ? foe.w * 0.78 : w * 0.72;
	const shove = state.hurt * 9;
	host.style.width = `${width}px`;
	host.style.transform = `translate(${(wide ? foe.x + foe.w / 2 : w / 2) - width / 2 + shove * Math.sin(state.late * 90)}px, ${wide ? h * 0.075 : 12}px)`;
	const [line, bar, gauge] = host.children as unknown as [HTMLElement, HTMLElement, HTMLElement];
	line.lastElementChild!.textContent = String(Math.ceil(state.hp * 330));
	(bar.children[0] as HTMLElement).style.transform = `scaleX(${state.late})`;
	(bar.children[1] as HTMLElement).style.transform = `scaleX(${state.hp})`;
	bar.style.filter = `brightness(${1 + state.hurt * 1.4})`;
	gauge.style.opacity = state.gauge >= 0 ? '1' : '0';
	(gauge.firstElementChild as HTMLElement).style.transform = `scaleX(${Math.max(0, state.gauge)})`;
	state.pops.forEach((p, i) => {
		const el = pops.children[i] as HTMLElement;
		const life = 0.95 + p.tier * 0.12;
		if (p.age > life) {
			el.style.opacity = '0';
			return;
		}
		el.textContent = p.text;
		const size = (wide ? h * 0.105 : w * 0.15) * (0.75 + p.tier * 0.24);
		// Slammed on, a beat of stillness, then thrown off.
		const pop = p.age < 0.09 ? 2.3 - (p.age / 0.09) * 1.42 : 1 - 0.12 * Math.exp(-(p.age - 0.09) * 16);
		const gone = Math.max(0, (p.age - life + 0.22) / 0.22);
		el.style.fontSize = `${size}px`;
		el.style.opacity = String(1 - gone);
		el.style.transform = `translate(${state.x + p.x * w}px, ${state.y + p.y * h - foe.h * 0.12 - gone * 40}px) translate(-50%, -50%) rotate(${-5 + p.x * 200}deg) scale(${pop})`;
	});
}
