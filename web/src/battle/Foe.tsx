import { memo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Blaze } from '../ui/Blaze';
import { cx } from '../ui/cx';
import { fit } from '../ui/fit';
import { grouped } from '../ui/format';
import css from './Foe.module.css';
import { FoeStand } from './FoeStand';
import { type Fight, intentAt } from './fight';
import { fill, place, useEvents, useFrame, useRead, write } from './frame';
import type { FoeSpot } from './layout';
import { Hoard, RuleSign, Tally } from './Rooms';
import { secondsLeft } from './say';
import { stagecraft } from './stagecraft';

const TRAIL_WAIT = 420;

interface FoeProps {
	fight: Fight;
	at: number;
	spot: FoeSpot;
	pack: boolean;
	wide: boolean;
	oiled?: boolean; // Both oils are on already.
}

export const Foe = memo(function Foe({ fight, at, spot, pack, wide, oiled }: FoeProps) {
	const t = useT();
	const { kind, rule } = fight.room;
	const down = useRead(fight, () => ({ on: fight.down[at]!, aimed: pack && fight.view.int('target') === at, wave: fight.wave }));
	const { key, phases } = fight.foe(at)!;
	const name = t(`foe.${key}.name`);
	// The line has room for one sign beside the name. On a phone the rule is
	// it, and the fire stands by the clock.
	const blaze = wide || !rule ? fight.room.blaze : -1;
	return (
		<div className={cx(css.foe, down.on && css.gone, pack && !down.aimed && css.aside)} data-foe={at}>
			{stagecraft().foesOnPage && <FoeStand fight={fight} at={at} spot={spot} foe={key} wide={wide} />}
			{spot.name && (
				<div className={css.name} style={{ ...place(spot.name), fontSize: nameSize(name, spot.name, (blaze >= 0 ? 2 : 0) + (rule ? 1.4 : 0)) }}>
					<span key={down.wave} className={down.wave > 0 ? css.fresh : undefined}>
						{name}
					</span>
					<RuleSign fight={fight} className={css.rule} />
					<Blaze value={blaze} className={css.blaze} />
				</div>
			)}
			<Life key={down.wave} fight={fight} at={at} spot={spot} phases={phases} max={fight.most(at)} />
			{at === 0 && <Tally fight={fight} spot={spot} />}
			{spot.marks && <Marks fight={fight} at={at} place={place(spot.marks)} />}
			{kind === 'vault' ? <Hoard fight={fight} spot={spot} oiled={oiled} /> : <Intent fight={fight} at={at} spot={spot} />}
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
					{down.aimed && !down.on && <i className={css.pointer} style={{ top: Math.min(spot.life.y, spot.marks?.y ?? Infinity) - spot.hit.y - 13 }} />}
				</button>
			)}
		</div>
	);
});

// One line whatever the language, as tall as its place allows.
function nameSize(name: string, { w, h }: { w: number; h: number }, signs: number): number {
	const long = [...name].reduce((sum, letter) => sum + (letter === ' ' ? 0.3 : letter > '\u1100' ? 0.95 : 0.66), signs);
	return Math.floor(Math.min(h, w / long));
}

function Life({ fight, at, spot, phases, max }: { fight: Fight; at: number; spot: FoeSpot; phases: number; max: number }) {
	const t = useT();
	const now = useRef<HTMLElement>(null);
	const trail = useRef<HTMLElement>(null);
	const figure = useRef<HTMLSpanElement>(null);
	const [start] = useState(() => fight.life(at) / Math.max(1, max));
	const ghost = useRef({ part: start, wait: 0, was: start });
	const on = useRead(fight, () => ({
		guard: fight.view.int('foeGuard', at),
		counter: fight.view.int('foeCounter', at) > 0,
		rage: secondsLeft(fight.view.int('foeRage', at)),
	}));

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
		<div className={cx(css.life, on.counter && css.shut, on.rage > 0 && css.mad)} style={place(spot.life)} role="img" aria-label={t('battle.life')}>
			<div className={css.trough}>
				<i ref={trail} className={css.trail} />
				<i ref={now} className={css.now} />
				{Array.from({ length: Math.max(0, phases - 1) }, (_, i) => (
					<i key={i} className={css.notch} style={{ left: `${((i + 1) / phases) * 100}%` }} />
				))}
			</div>
			<span ref={figure} className={css.figure} />
			<span className={css.ends}>
				{on.rage > 0 && (
					<span className={css.rage} role="img" aria-label={t('battle.rage')}>
						<Icon name="rage" size="1em" />
						<i>{on.rage}</i>
					</span>
				)}
				{on.guard > 0 && (
					<span className={css.guard} role="img" aria-label={t('battle.guard')}>
						<Icon name="guard" size="1em" />
						{on.guard}
					</span>
				)}
			</span>
		</div>
	);
}

// What the cards have left on it: how many burns, and how near the cracks
// are to going off.
function Marks({ fight, at, place: style }: { fight: Fight; at: number; place: React.CSSProperties }) {
	const t = useT();
	const { burn, crack, of, down } = useRead(fight, () => ({
		burn: fight.view.int('foeBurn', at),
		crack: fight.view.int('foeCrack', at),
		of: fight.view.int('foeCrackAt', at),
		down: fight.down[at]!,
	}));
	const [burst, setBurst] = useState(0);
	useEvents(fight, (event) => {
		if (event.t === 'shatter' && event.foe === at) setBurst((n) => n + 1);
	});
	if (down) return null;
	return (
		<div className={css.marks} style={style}>
			{burn > 0 && (
				<span className={css.burns} role="img" aria-label={t('battle.burn', { n: burn })} data-high={burn >= 10}>
					<Icon name="burn" size="1.15em" />
					<b key={burn}>{burn}</b>
				</span>
			)}
			{of > 0 && (crack > 0 || burst > 0) && (
				<span
					key={burst}
					className={cx(css.cracks, burst > 0 && css.burst, crack === of - 1 && css.ripe, crack === 0 && css.bare)}
					role="img"
					aria-label={t('battle.crack', { n: crack, of })}
				>
					{Array.from({ length: of }, (_, i) => (
						<i key={i} data-on={i < crack} />
					))}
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
		const stunned = fight.stunned(at);
		const winding = fight.winding(at);
		return {
			counter: view.int('foeCounter', at) > 0,
			rage: view.int('foeRage', at) > 0,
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
	const stance = useRef(1);

	useFrame(fight, () => {
		const { view } = fight;
		const stun = view.int('foeStun', at);
		longest.current = stun > 0 ? Math.max(longest.current, stun) : 1;
		const left = view.int('foeLeft', at);
		const counter = view.int('foeCounter', at);
		stance.current = counter > 0 ? Math.max(stance.current, counter) : 1;
		if (counter > 0 && stun <= 0) {
			fill(time.current, counter / stance.current);
			write(seconds.current, String(secondsLeft(counter)));
			return;
		}
		fill(time.current, stun > 0 ? stun / longest.current : left / Math.max(1, view.int('foeSpan', at)));
		write(seconds.current, String(secondsLeft(stun > 0 ? stun : left)));
		const broken = view.int('foeBreak', at);
		if (broken >= 0) fill(gauge.current, broken / 1000);
	});

	if (look.down || !look.intent) return null;
	if (look.counter && !look.stunned) {
		const say = t('battle.dontHit');
		return (
			<div className={cx(css.intent, css.stance)} style={place(spot.intent)} role="img" aria-label={say}>
				<div className={css.plate}>
					<span className={css.sign}>
						<Icon name="counter" size="100%" />
					</span>
					<strong style={fit(say.replace(/ /g, '_'))}>{say}</strong>
					<span ref={seconds} className={css.seconds} />
					<div className={css.time}>
						<i ref={time} />
					</div>
				</div>
			</div>
		);
	}
	const smash = look.intent === 'smash' && !look.stunned;
	return (
		<div
			className={cx(
				css.intent,
				look.stunned ? css.open : look.winding && css.winding,
				smash && css.smash,
				look.close && css.close,
				look.rage && css.raging,
			)}
			style={place(spot.intent)}
			role="img"
			aria-label={look.stunned ? t('battle.stunned') : t(`intent.${look.intent}.name`)}
		>
			<div className={css.plate}>
				<span className={css.sign}>
					<Icon name={look.stunned ? 'breaker' : look.intent} size="100%" />
				</span>
				<b className={css.power}>{look.stunned ? '×2' : look.power > 0 ? look.power : ''}</b>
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
