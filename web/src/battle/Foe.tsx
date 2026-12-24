import { type CSSProperties, memo, useRef, useState } from 'react';
import { FoeArt, type FoePose } from '../foes/FoeArt';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { cx } from '../ui/cx';
import { grouped } from '../ui/format';
import css from './Foe.module.css';
import { type Fight, intentAt } from './fight';
import { calm, fill, place, useEvents, useFrame, useRead, write } from './frame';
import type { FoeSpot } from './layout';
import { secondsLeft } from './say';

const HIT = 260; // ms: as long as the drawing's own two short poses.
const ATTACK = 460;
const TRAIL_WAIT = 420;

interface FoeProps {
	fight: Fight;
	at: number;
	spot: FoeSpot;
	pack: boolean;
}

export const Foe = memo(function Foe({ fight, at, spot, pack }: FoeProps) {
	const { key, phases, maxHp } = fight.room.foes[at]!;
	const t = useT();
	const { view } = fight;
	const down = useRead(fight, () => ({ on: fight.down[at]!, aimed: pack && fight.view.int('target') === at }));
	return (
		<div className={cx(css.foe, down.on && css.gone, pack && !down.aimed && css.aside)} data-foe={at}>
			<Body fight={fight} at={at} spot={spot} foe={key} />
			{spot.name && (
				<div className={css.name} style={{ ...place(spot.name), fontSize: nameSize(t(`foe.${key}.name`), spot.name) }}>
					{t(`foe.${key}.name`)}
				</div>
			)}
			<Life fight={fight} at={at} spot={spot} phases={phases} max={maxHp || view.int('foeMaxHp', at)} />
			<Intent fight={fight} at={at} spot={spot} />
			{pack && (
				<button
					type="button"
					className={css.aim}
					style={place(spot.hit)}
					tabIndex={-1}
					data-through
					data-tap={`foe:${at}`}
					aria-label={t('battle.aim', { n: at + 1 })}
					aria-pressed={down.aimed}
					disabled={down.on}
					onClick={() => fight.aim(at)}
				>
					{down.aimed && !down.on && <i className={css.pointer} style={{ top: spot.life.y - spot.hit.y - 13 }} />}
				</button>
			)}
		</div>
	);
});

// One line whatever the language, as tall as its place allows.
function nameSize(name: string, { w, h }: { w: number; h: number }): number {
	const long = [...name].reduce((sum, letter) => sum + (letter === ' ' ? 0.3 : letter > '\u1100' ? 0.95 : 0.66), 0);
	return Math.floor(Math.min(h, w / long));
}

function Body({ fight, at, spot, foe }: { fight: Fight; at: number; spot: FoeSpot; foe: string }) {
	const frame = useRef<HTMLDivElement>(null);
	const act = useRef<{ pose: FoePose; until: number; serial: number }>({ pose: 'idle', until: 0, serial: 0 });
	const clock = useRef(0);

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
			// The one fire is under everybody: when the stage's comes up, their
			// undersides catch it with the well's. In steps, being a repaint.
			lit: Math.round(Number(document.documentElement.style.getPropertyValue('--stage-heat') || 0) * 4) / 4 || 0,
		};
	});

	useFrame(fight, (dt) => {
		clock.current += dt;
	});
	useEvents(fight, (event) => {
		if (!('foe' in event) || event.foe !== at) return;
		const play = (pose: FoePose, ms: number) => {
			act.current = { pose, until: clock.current + ms, serial: act.current.serial + 1 };
		};
		if (event.t === 'act') play('attack', ATTACK);
		else if (event.t === 'phase') play('hit', HIT);
		else if (event.t === 'damage') {
			// A tilted foe stays tilted; the frame around it takes the blow.
			if (fight.view.int('foeStun', at) <= 0 && event.amount > 0) play('hit', HIT);
			if (calm()) return;
			const far = [5, 10, 18, 30][event.tier]! * (event.amount > 0 ? 1 : 0.4);
			frame.current?.animate(
				[
					{ transform: 'none' },
					{ transform: `translate(${far}px, ${-far * 0.35}px) rotate(${far * 0.16}deg)`, offset: 0.18 },
					{ transform: `translate(${-far * 0.35}px, 0)`, offset: 0.5 },
					{ transform: 'none' },
				],
				{ duration: 240 + event.tier * 60, easing: 'ease-out' },
			);
		}
	});

	return (
		<div ref={frame} className={cx(css.art, look.lit > 0 && css.lit)} style={{ ...place(spot.art), '--lit': look.lit } as CSSProperties}>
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
	);
}

function Life({ fight, at, spot, phases, max }: { fight: Fight; at: number; spot: FoeSpot; phases: number; max: number }) {
	const t = useT();
	const now = useRef<HTMLElement>(null);
	const trail = useRef<HTMLElement>(null);
	const figure = useRef<HTMLSpanElement>(null);
	const [start] = useState(() => fight.life(at) / Math.max(1, max));
	const ghost = useRef({ part: start, wait: 0, was: start });
	const guard = useRead(fight, () => ({ left: fight.view.int('foeGuard', at) }));

	useFrame(fight, (dt) => {
		const life = fight.life(at);
		const part = life / Math.max(1, max);
		const g = ghost.current;
		if (part < g.was) g.wait = TRAIL_WAIT;
		g.was = part;
		if (g.part <= part) g.part = part;
		else if (g.wait > 0) g.wait -= dt;
		else g.part = Math.max(part, g.part - Math.max(0.0004, (g.part - part) * 0.008) * dt);
		fill(now.current, part);
		fill(trail.current, g.part);
		write(figure.current, grouped(life));
	});

	return (
		<div className={css.life} style={place(spot.life)} role="img" aria-label={t('battle.life')}>
			<div className={css.trough}>
				<i ref={trail} className={css.trail} />
				<i ref={now} className={css.now} />
				{Array.from({ length: Math.max(0, phases - 1) }, (_, i) => (
					<i key={i} className={css.notch} style={{ left: `${((i + 1) / phases) * 100}%` }} />
				))}
			</div>
			<span ref={figure} className={css.figure} />
			{guard.left > 0 && (
				<span className={css.guard} aria-label={t('battle.guard')}>
					<Icon name="guard" size="1em" />
					{guard.left}
				</span>
			)}
		</div>
	);
}

function Intent({ fight, at, spot }: { fight: Fight; at: number; spot: FoeSpot }) {
	const t = useT();
	const time = useRef<HTMLElement>(null);
	const gauge = useRef<HTMLElement>(null);
	const seconds = useRef<HTMLSpanElement>(null);

	const look = useRead(fight, () => {
		const { view } = fight;
		const stunned = view.int('foeStun', at) > 0;
		const winding = fight.winding(at);
		return {
			intent: intentAt(view, at),
			power: view.int('foePower', at),
			stunned,
			winding,
			close: winding && view.int('foeLeft', at) <= 60,
			breaking: view.int('foeBreak', at) >= 0,
			down: fight.down[at]!,
		};
	});
	const longest = useRef(1);

	useFrame(fight, () => {
		const { view } = fight;
		const stun = view.int('foeStun', at);
		longest.current = stun > 0 ? Math.max(longest.current, stun) : 1;
		const left = view.int('foeLeft', at);
		fill(time.current, stun > 0 ? stun / longest.current : left / Math.max(1, view.int('foeSpan', at)));
		write(seconds.current, String(secondsLeft(stun > 0 ? stun : left)));
		const broken = view.int('foeBreak', at);
		if (broken >= 0) fill(gauge.current, broken / 1000);
	});

	if (look.down || !look.intent) return null;
	const smash = look.intent === 'smash' && !look.stunned;
	return (
		<div
			className={cx(
				css.intent,
				look.stunned ? css.open : look.winding && css.winding,
				smash && css.smash,
				look.close && css.close,
			)}
			style={place(spot.intent)}
			role="img"
			aria-label={look.stunned ? t('battle.stunned') : t(`intent.${look.intent}.name`)}
		>
			<div className={css.plate}>
				<span className={css.sign}>
					<Icon name={look.stunned ? 'breaker' : look.intent} size="100%" />
				</span>
				<b className={css.power}>{look.stunned ? '×1.5' : look.power > 0 ? look.power : ''}</b>
				{!look.stunned && <span ref={seconds} className={css.seconds} />}
				<div className={css.time}>
					<i ref={time} />
				</div>
				{smash && (
					<div className={css.break} data-on={look.breaking}>
						<i ref={gauge} />
						<span>{t('battle.break')}</span>
					</div>
				)}
			</div>
		</div>
	);
}
