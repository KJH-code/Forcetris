import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { FoeArt } from '../foes/FoeArt';
import { Home } from '../screens/Home';
import { createStage } from '../stage';
import type { Rect, Scene, Stage, StageLayout } from '../stage/types';
import { Plate } from '../ui/Cast';
import { cases } from './fixtures';
import { FakeGame, ROOM } from './stage/fake';
import { SHOTS } from './stage/shots';

const STEP = 1 / 50;
const SCENES: Scene[] = ['home', 'map', 'plate', 'battle'];

// ?lab=stage&scene=battle&fire=quad&t=0.3 stands still at that moment.
const query = new URLSearchParams(location.search);
const number = (name: string, or: number) => (query.has(name) ? Number(query.get(name)) : or);
const frozen = query.has('t');
const fire = query.get('fire');

function arrange(w: number, h: number): StageLayout {
	if (w > h) {
		const cell = Math.floor((h * 0.84) / 20);
		const board = { x: Math.round(w * 0.42 - cell * 5), y: Math.round((h - cell * 20) / 2) + 14, w: cell * 10, h: cell * 20 };
		const size = Math.min(w * 0.27, h * 0.48);
		return {
			board,
			hold: { x: board.x - cell * 5.4, y: board.y + 4, w: cell * 4.4, h: cell * 3.4 },
			next: { x: board.x + board.w + cell, y: board.y + 4, w: cell * 4.4, h: cell * 14 },
			foes: [{ x: w * 0.83 - size / 2, y: query.has('duel') ? h * 0.36 - size / 2 : board.y + cell * 20.72 - size * 0.965, w: size, h: size }],
			duel: query.has('duel') ? { x: w * 0.83 - cell * 3, y: h * 0.68, w: cell * 3, h: cell * 6 } : null,
		};
	}
	const cell = Math.floor(Math.min((w - 116) / 10, (h * 0.62) / 20));
	const board = { x: 12, y: Math.round(h * 0.245), w: cell * 10, h: cell * 20 };
	const side = { x: board.x + board.w + 18, w: w - board.x - board.w - 28 };
	const size = Math.min(w * 0.4, h * 0.18);
	return {
		board,
		hold: { ...side, y: board.y, h: side.w * 0.8 },
		next: { ...side, y: board.y + side.w * 0.8 + 16, h: side.w * 3.4 },
		foes: [{ x: w * 0.62 - size / 2, y: h * 0.125 - size / 2, w: size, h: size }],
		duel: null,
	};
}

const spot = (rect: Rect): CSSProperties => ({ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h });

export default function StageLab() {
	const host = useRef<HTMLDivElement>(null);
	const stage = useRef<Stage | null>(null);
	const game = useRef(new FakeGame(number('stack', 9)));
	const [scene, setScene] = useState<Scene>((query.get('scene') as Scene) ?? 'battle');
	const [layout, setLayout] = useState(() => arrange(innerWidth, innerHeight));
	const [stats, setStats] = useState('');
	const hold = useRef(0);

	const play = (name: string) => {
		const shot = SHOTS[name];
		if (!shot || !stage.current) return;
		for (const event of shot(game.current)) hold.current = Math.max(hold.current, stage.current.event(event));
	};

	useEffect(() => {
		let off = false;
		let raf = 0;
		const options = { shake: number('shake', 1), particles: number('particles', 1), ghost: true };
		void createStage(host.current!, options, { steady: frozen }).then((made) => {
			if (off) return made.destroy();
			stage.current = made;
			// For the scripts that measure and photograph this page.
			Object.assign(window, { stage: made, game: game.current, shots: SHOTS, layoutNow: layout, sceneIs: scene });
			made.setScene(scene);
			made.setLayout(layout);
			made.openRoom(ROOM);
			const { view } = game.current;
			view.set('flow', number('flow', 0));
			view.set('combo', number('combo', 0));
			view.set('pending', number('pending', 0));
			for (const name of (query.get('with') ?? '').split(',')) if (SHOTS[name]) SHOTS[name](game.current);
			if (query.has('over')) view.set('overdrive', 400);
			const show = () => (scene === 'battle' ? view : null);
			if (frozen) {
				// Warm up unseen, set it off, walk to the moment and stop.
				game.current.hang(number('hang', 7));
				const walk = (seconds: number) => {
					for (let left = seconds; left > 1e-4; left -= 1 / 60) made.render(show(), 1, Math.min(left, 1 / 60));
				};
				walk(number('warm', 1.2));
				if (fire === 'pour') void made.pour();
				else if (fire) play(fire);
				walk(number('t', 0));
				document.body.dataset.ready = '1';
				return;
			}
			let last = performance.now();
			let owed = 0;
			let cost = 0;
			let count = 0;
			const loop = (now: number) => {
				raf = requestAnimationFrame(loop);
				const dt = Math.min(0.1, (now - last) / 1000);
				last = now;
				if (hold.current > 0) hold.current -= dt * 1000;
				else owed += dt;
				while (owed >= STEP) {
					owed -= STEP;
					game.current.tick();
				}
				for (const event of game.current.take()) hold.current = Math.max(hold.current, made.event(event));
				const start = performance.now();
				made.render(sceneNow.current === 'battle' ? view : null, owed / STEP, dt);
				cost += performance.now() - start;
				if (++count === 60) {
					setStats(`${(cost / count).toFixed(2)} ms`);
					cost = count = 0;
				}
			};
			raf = requestAnimationFrame(loop);
		});
		const fit = () => {
			const next = arrange(innerWidth, innerHeight);
			setLayout(next);
			stage.current?.setLayout(next);
		};
		addEventListener('resize', fit);
		return () => {
			off = true;
			cancelAnimationFrame(raf);
			removeEventListener('resize', fit);
			stage.current?.destroy();
			stage.current = null;
		};
	}, []);

	const sceneNow = useRef(scene);
	const go = (next: Scene) => {
		void stage.current?.pour().then(() => {
			sceneNow.current = next;
			setScene(next);
			stage.current?.setScene(next);
		});
	};

	return (
		<div style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
			<div ref={host} style={{ position: 'absolute', inset: 0 }} />
			{scene === 'home' && <Home state={Object.values(cases.home!)[0]!} send={() => {}} go={() => {}} />}
			{scene === 'battle' && fire !== 'down' && (
				<div style={spot(layout.foes[0]!)}>
					<FoeArt foe={query.get('foe') ?? 'c1s1'} pose="idle" heat={0} hurt={0.3} />
				</div>
			)}
			{scene === 'battle' && <Health foe={layout.foes[0]!} />}
			{!frozen && (
				<div style={{ position: 'absolute', left: 8, bottom: 8, right: 8, display: 'flex', flexWrap: 'wrap', gap: 4, fontSize: 12 }}>
					{SCENES.map((name) => (
						<Tap key={name} name={name} onTap={() => go(name)} />
					))}
					{scene === 'battle' && Object.keys(SHOTS).map((name) => <Tap key={name} name={name} onTap={() => play(name)} />)}
					<Tap name="spark" onTap={(x, y) => stage.current?.flare(x, y, 1)} />
					<span>{stats}</span>
				</div>
			)}
		</div>
	);
}

// Stands in for the battle page's own plate, to see the two together.
function Health({ foe }: { foe: Rect }) {
	const wide = innerWidth > innerHeight;
	const place = wide
		? { left: foe.x, top: foe.y - 84, width: foe.w }
		: { left: 12, top: foe.y + 8, width: foe.x - 24 };
	return (
		<Plate style={{ position: 'absolute', padding: '10px 14px', ...place }}>
			<b style={{ fontFamily: 'var(--display)', fontWeight: 400, fontSize: 22 }}>128</b>
			<div style={{ display: 'flex', gap: 3, height: 10, marginTop: 6 }}>
				{Array.from({ length: 10 }, (_, i) => (
					<i key={i} style={{ flex: 1, background: i < 7 ? 'var(--flame)' : 'var(--soot-900)' }} />
				))}
			</div>
		</Plate>
	);
}

function Tap({ name, onTap }: { name: string; onTap: (x: number, y: number) => void }) {
	return (
		<button type="button" style={{ background: 'var(--soot-600)', padding: '4px 8px' }} onClick={(e) => onTap(e.clientX, e.clientY)}>
			{name}
		</button>
	);
}
