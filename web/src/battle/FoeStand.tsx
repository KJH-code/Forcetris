import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bomb, ember, haste, LAST } from '../foes/Bomb';
import { casting } from '../foes/cast';
import { extent, FoeArt, type FoePose, prepare } from '../foes/FoeArt';
import art from '../foes/foe.module.css';
import css from './Foe.module.css';
import type { Fight } from './fight';
import { calm, place, useEvents, useFrame, useRead } from './frame';
import type { FoeSpot } from './layout';
import { Posture } from './posture';

const HIT = 260; // ms: as long as the drawing's own two short poses.
const ATTACK = 460;
const TURN = 1100;
const HUSK = TURN; // Longer than a body takes to scatter.
const CLEAR = 8; // px of nothing there always is between NEXT and where foes stand.
const REFUSE = 380; // After a bomb has gone off, until there is another.
const MISLAID = 1500; // Without word of a turn the sim says has happened.

// The drawings leave different margins on their 200 by 200 sheets. Each is
// measured once: feet on the line, and as large as its place allows, though a
// small foe stays smaller than a boss.
const LARGER = 1.32;

// What it grows as it turns may stick out a little: it never gets smaller.
const OUT = 1.1;

function plant(body: HTMLElement | null, foe: string, at: number, phase: number, crowned: boolean): void {
	if (!body) return;
	const fit = (phase: number) => {
		const [x, y, width, height] = extent(foe, at, phase, crowned);
		const foot = Math.min(198, Math.max(184, y + height + 2));
		return { x: 100 - x - width / 2, foot, k: Math.min(LARGER, 200 / width, 198 / (foot - y)) };
	};
	const { x, foot, k: own } = fit(phase);
	const k = Math.max(own, Math.min(phase ? fit(0).k : own, own * OUT, 200 / extent(foe, at, phase)[2]));
	body.style.transform = `translate(${(x * k) / 2}%, ${((200 - foot) * k) / 2}%) scale(${k})`;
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
	// In a rush the place is taken again and again. Whoever steps in is a new
	// body, though it may be another of the same.
	const [turn, setTurn] = useState(0);
	useEvents(fight, (event) => {
		if (event.t === 'next' && event.foe === at) setTurn(event.at);
		else if (event.t === 'down' && event.foe === at) {
			const next = fight.room.queue[fight.view.int('wave')];
			if (next) prepare(next.key, at);
		}
	});
	const fallen = useMemo(() => !turn && fight.down[at], [fight, at, turn]);
	return fallen ? null : <Body key={`${turn} ${props.foe}`} {...props} enters={turn > 0} />;
}

function Body({ fight, at, spot, foe, wide, enters }: Stand & { enters: boolean }) {
	const frame = useRef<HTMLDivElement>(null);
	const body = useRef<HTMLDivElement>(null);
	const act = useRef<{ pose: FoePose; until: number; serial: number }>({ pose: 'idle', until: 0, serial: 0 });
	const clock = useRef(at * 700);
	const posture = useRef<Posture>(null);
	if (!posture.current) {
		posture.current = new Posture(wide, at, casting(foe).thing);
		if (enters) posture.current.arrive();
	}
	const crowned = fight.room.foes[at]?.traits.includes('crowned') ?? false;
	const scarred = useRef(false);
	const husk = useRef<HTMLDivElement>(null);
	// The phase it is seen in. The sim is ahead of it while the blow that broke
	// the shell is still on its way; whoever comes halfway sees it as it is.
	const shell = useMemo(() => ({ phase: fight.view.int('foePhase', at), old: 0, until: 0, strayed: 0 }), [fight, at]);
	const lick = useRef(0);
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
			phase: shell.phase,
			husk: clock.current < shell.until ? shell.old : -1,
			// Out of twenty, and out of as many as it takes.
			burn: Math.ceil(Math.min(1, view.int('foeBurn', at) / 20) * 8) / 8,
			crack: Math.min(1, view.int('foeCrack', at) / Math.max(1, view.int('foeCrackAt', at))),
			counter: view.int('foeCounter', at) > 0,
			rage: view.int('foeRage', at) > 0,
			lick: lick.current,
			scarred: (scarred.current ||= fight.stunned(at)),
		};
	});

	useLayoutEffect(() => plant(body.current, foe, at, look.phase, crowned), [foe, at, look.phase, crowned]);
	useLayoutEffect(() => plant(husk.current, foe, at, Math.max(0, look.husk), crowned), [foe, at, look.husk, crowned]);

	useFrame(fight, (dt) => {
		// While the room holds its breath, so does everything in it, down to
		// the drawing's own animations.
		const held = fight.stepper.still || fight.paused;
		const spent = held ? 0 : dt;
		clock.current += spent;
		shell.strayed = fight.view.int('foePhase', at) > shell.phase ? shell.strayed + spent : 0;
		if (shell.strayed > MISLAID) shell.phase = fight.view.int('foePhase', at);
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
			fury: Math.min(1, look.phase / 2),
			counter: look.counter,
			rage: look.rage,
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
		else if (event.t === 'phase') {
			if (event.phase <= shell.phase || fight.down[at]) return;
			Object.assign(shell, { old: shell.phase, phase: event.phase, until: clock.current + HUSK, strayed: 0 });
			play('turn', TURN);
		}
		else if (event.t === 'shatter') play('hit', HIT);
		else if (event.t === 'damage' && event.from === 'burn') lick.current++;
		// A tilted foe stays tilted; its posture takes the blow.
		else if (event.t === 'damage' && !fight.stunned(at) && event.amount > 0 && !(act.current.pose === 'turn' && clock.current < act.current.until)) play('hit', HIT);
	});

	// While pieces of it fly, none of them goes over the board or NEXT.
	const clipPath = look.husk < 0 ? undefined : wide ? `inset(-100vh -100vw -100vh ${(spot.name?.x ?? spot.art.x) - spot.art.x - CLEAR}px)` : 'inset(-100vh -100vw 0)';
	return (
		<div style={{ ...place(spot.art), position: 'absolute', pointerEvents: 'none', clipPath }}>
			<div ref={frame} className={css.art} style={{ inset: 0 }}>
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
						burn={look.burn}
						crack={look.crack}
						counter={look.counter}
						rage={look.rage}
						lick={look.lick}
						crowned={crowned}
						className={css.svg}
					/>
				</div>
				{look.husk >= 0 && (
					<div ref={husk} className={css.stand} style={{ position: 'absolute', inset: 0 }}>
						<FoeArt foe={foe} index={at} pose="down" heat={0} hurt={look.hurt} scarred={look.scarred} phase={look.husk} className={css.svg} />
					</div>
				)}
				{fight.room.kind === 'bomb' && <Held fight={fight} at={at} />}
			</div>
		</div>
	);
}

// The bomb in its arms, and the only clock in that room worth watching.
function Held({ fight, at }: { fight: Fight; at: number }) {
	const box = useRef<HTMLDivElement>(null);
	const clock = useRef({ beat: 0, gone: 0 });
	useFrame(fight, (dt) => {
		const svg = box.current?.firstElementChild;
		if (!svg) return;
		const now = clock.current;
		const { view } = fight;
		const spent = fight.stepper.still ? 0 : dt;
		now.gone = Math.max(0, now.gone - spent);
		const seconds = Math.max(0, view.int('timer')) / 50;
		const left = Math.min(1, view.int('timer') / Math.max(1, view.int('timerTotal')));
		const hurry = Math.max(0, 1 - seconds / LAST);
		now.beat += (spent / 1000) * haste(seconds);
		const { style } = svg as SVGElement;
		const [x, y] = ember(left);
		style.setProperty('--left', Math.max(0, left).toFixed(3));
		style.setProperty('--sx', x.toFixed(1));
		style.setProperty('--sy', y.toFixed(1));
		style.setProperty('--hot', (hurry * 0.85).toFixed(2));
		svg.toggleAttribute('data-lit', !calm() && now.beat % 1 < 0.3);
		box.current!.dataset.state = fight.down[at] ? 'dropped' : now.gone > 0 ? 'gone' : 'held';
	});
	useEvents(fight, (event) => {
		if (event.t === 'boom') Object.assign(clock.current, { beat: 0.4, gone: REFUSE });
	});
	return (
		<div ref={box} className={art.held}>
			<Bomb />
		</div>
	);
}
