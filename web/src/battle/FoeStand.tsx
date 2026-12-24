import { useLayoutEffect, useRef } from 'react';
import { FoeArt, type FoePose } from '../foes/FoeArt';
import css from './Foe.module.css';
import type { Fight } from './fight';
import { calm, place, useEvents, useFrame, useRead } from './frame';
import type { FoeSpot } from './layout';

const HIT = 260; // ms: as long as the drawing's own two short poses.
const ATTACK = 460;

// The drawings leave different margins on their 200 by 200 sheets. Each is
// measured once: feet on the line, and as large as its place allows, though a
// small foe stays smaller than a boss.
const LARGER = 1.32;

function plant(body: HTMLElement | null): void {
	const svg = body?.querySelector('svg');
	if (!body || !svg?.getBBox) return;
	const { x, y, width, height } = svg.getBBox();
	if (!width || !height) return;
	const foot = Math.min(198, Math.max(184, y + height + 2));
	const k = Math.min(LARGER, 200 / width, 198 / (foot - y));
	body.style.transform = `translate(${((100 - x - width / 2) * k) / 2}%, ${((200 - foot) * k) / 2}%) scale(${k})`;
}

// A weight on a spring: where it leans is the state's, what shoves it are the
// events. Lengths are parts of its own size.
class Weight {
	private at = 0;
	private speed = 0;
	shove(by: number): void {
		this.speed += by;
	}
	step(to: number, dt: number): number {
		// Small steps: a slow frame must not make the spring explode.
		for (let left = Math.min(dt, 100) / 1000; left > 0; left -= 0.008) {
			const s = Math.min(left, 0.008);
			this.speed += ((to - this.at) * 210 - this.speed * 15) * s;
			this.at += this.speed * s;
		}
		return this.at;
	}
}

// The body of a foe, and the only thing on the page that draws one.
export function FoeStand({ fight, at, spot, foe, wide }: { fight: Fight; at: number; spot: FoeSpot; foe: string; wide: boolean }) {
	const frame = useRef<HTMLDivElement>(null);
	const body = useRef<HTMLDivElement>(null);
	const act = useRef<{ pose: FoePose; until: number; serial: number }>({ pose: 'idle', until: 0, serial: 0 });
	const clock = useRef(at * 700);
	const weight = useRef({ near: new Weight(), side: new Weight(), turn: new Weight() });
	useLayoutEffect(() => plant(body.current), [foe]);

	const look = useRead(fight, () => {
		const { view } = fight;
		const winding = fight.winding(at);
		const span = Math.max(1, view.int('foeSpan', at));
		const brief = clock.current < act.current.until;
		const pose: FoePose = fight.down[at]
			? 'down'
			: brief
				? act.current.pose
				: view.int('foeStun', at) > 0
					? 'stunned'
					: winding
						? 'windup'
						: 'idle';
		return {
			pose,
			serial: brief ? act.current.serial : 0,
			// In steps: the drawing eases between them by itself.
			heat: winding ? Math.round((1 - view.int('foeLeft', at) / span) * 16) / 16 : 0,
			hurt: Math.round((1 - fight.life(at) / Math.max(1, view.int('foeMaxHp', at))) * 5) / 5,
			phase: view.int('foePhase', at),
		};
	});

	useFrame(fight, (dt) => {
		clock.current += dt;
		if (calm() || !frame.current) return;
		const t = clock.current / 1000;
		let near = 0; // Towards the board, whichever way that is.
		let side = 0;
		let turn = 0;
		if (look.pose === 'idle') {
			// It paces: weight from foot to foot, and a look now and then.
			side = Math.sin(t * 1.5) * 0.035;
			turn = Math.sin(t * 1.5 + 0.7) * 2.2;
			near = -Math.abs(Math.sin(t * 1.5)) * 0.02;
		} else if (look.pose === 'windup') {
			// Drawn back, further the closer it comes.
			near = -0.03 - look.heat * 0.07;
			turn = (wide ? 1 : -1) * look.heat * 6;
		}
		const { near: n, side: s, turn: r } = weight.current;
		const ahead = n.step(near, dt) * 100;
		const along = s.step(side, dt) * 100;
		const x = wide ? along - ahead : along;
		const y = wide ? -Math.abs(along) * 0.4 : ahead;
		frame.current.style.transform = `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%) rotate(${r.step(turn, dt).toFixed(2)}deg)`;
	});
	useEvents(fight, (event) => {
		if (!('foe' in event) || event.foe !== at) return;
		const play = (pose: FoePose, ms: number) => {
			act.current = { pose, until: clock.current + ms, serial: act.current.serial + 1 };
		};
		const { near, side, turn } = weight.current;
		if (event.t === 'act') {
			play('attack', ATTACK);
			near.shove(event.intent === 'smash' ? 7 : 4);
		} else if (event.t === 'phase') {
			play('hit', HIT);
			near.shove(-4);
			turn.shove(260);
		} else if (event.t === 'broken') {
			near.shove(-5);
			turn.shove(380);
		} else if (event.t === 'damage') {
			// A tilted foe stays tilted; its weight takes the blow.
			if (fight.view.int('foeStun', at) <= 0 && event.amount > 0) play('hit', HIT);
			const force = [0.8, 1.6, 2.9, 4.6][event.tier]! * (event.amount > 0 ? 1 : 0.4);
			near.shove(-force);
			side.shove(force * 0.35);
			turn.shove(force * 55);
		}
	});

	return (
		<div ref={frame} className={css.art} style={place(spot.art)}>
			<div ref={body} className={css.stand}>
				<FoeArt
					key={look.serial}
					foe={foe}
					index={at}
					pose={look.pose}
					heat={look.heat}
					hurt={look.hurt}
					phase={look.phase}
					className={css.svg}
				/>
			</div>
		</div>
	);
}
