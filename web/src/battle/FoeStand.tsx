import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { FoeArt, type FoePose, prepare } from '../foes/FoeArt';
import css from './Foe.module.css';
import type { Fight } from './fight';
import { calm, place, useEvents, useFrame, useRead } from './frame';
import type { FoeSpot } from './layout';
import { Posture } from './posture';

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

const TOWERING = 14; // Rows of stack at which it starts to enjoy itself.

interface Stand {
	fight: Fight;
	at: number;
	spot: FoeSpot;
	foe: string;
	wide: boolean;
}

// The body of a foe, and the only thing on the page that draws one. A page
// that comes to a fight halfway has missed the fall of whoever is down.
export function FoeStand(props: Stand) {
	const { fight, at } = props;
	const fallen = useMemo(() => fight.down[at], [fight, at]);
	return fallen ? null : <Body {...props} />;
}

function Body({ fight, at, spot, foe, wide }: Stand) {
	const frame = useRef<HTMLDivElement>(null);
	const body = useRef<HTMLDivElement>(null);
	const act = useRef<{ pose: FoePose; until: number; serial: number }>({ pose: 'idle', until: 0, serial: 0 });
	const clock = useRef(at * 700);
	const posture = useRef<Posture>(null);
	posture.current ??= new Posture(wide, at);
	const scarred = useRef(false);
	useLayoutEffect(() => plant(body.current), [foe]);
	// Its breaks are worked out while it is being introduced, not as it is hit.
	useEffect(() => prepare(foe, at), [foe, at]);

	const look = useRead(fight, () => {
		const { view } = fight;
		const winding = fight.winding(at);
		const span = Math.max(1, view.int('foeSpan', at));
		const brief = clock.current < act.current.until;
		const pose: FoePose = fight.down[at]
			? 'down'
			: brief
				? act.current.pose
				: fight.stunned(at)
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
			scarred: (scarred.current ||= fight.stunned(at)),
		};
	});

	useFrame(fight, (dt) => {
		// While the room holds its breath, so does everything in it, down to
		// the drawing's own animations.
		const held = fight.stepper.still || fight.paused;
		const spent = held ? 0 : dt;
		clock.current += spent;
		const body = posture.current!;
		const div = frame.current;
		if (!div) return;
		const { view } = fight;
		body.step(spent, {
			pose: look.pose,
			heat: look.heat,
			combo: view.int('combo'),
			overdrive: view.int('overdrive') > 0,
			towering: view.int('stack') >= TOWERING,
		});
		div.toggleAttribute('data-held', held);
		div.toggleAttribute('data-dark', body.dark);
		div.style.filter = body.filter;
		if (!calm()) {
			const wide = body.gaping.toFixed(2);
			if (div.style.getPropertyValue('--gape') !== wide) div.style.setProperty('--gape', wide);
		}
		if (!calm()) div.style.transform = body.transform;
	});
	useEvents(fight, (event) => {
		const mine = 'foe' in event && event.foe === at;
		if (!fight.down[at] || event.t === 'down') posture.current!.hear(event, mine);
		if (!mine) return;
		const play = (pose: FoePose, ms: number) => {
			act.current = { pose, until: clock.current + ms, serial: act.current.serial + 1 };
		};
		if (event.t === 'act') play('attack', ATTACK);
		else if (event.t === 'phase') play('hit', HIT);
		// A tilted foe stays tilted; its posture takes the blow.
		else if (event.t === 'damage' && !fight.stunned(at) && event.amount > 0) play('hit', HIT);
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
					scarred={look.scarred}
					phase={look.phase}
					className={css.svg}
				/>
			</div>
		</div>
	);
}
