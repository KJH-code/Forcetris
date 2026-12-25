import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../app/settings';
import type { DareInfo } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Blaze } from '../ui/Blaze';
import { Press } from '../ui/Cast';
import { cx } from '../ui/cx';
import { grouped } from '../ui/format';
import { keyLabel } from '../ui/keyLabel';
import { Mark } from '../ui/Mark';
import type { Deed, Fight } from './fight';
import { fill, place, useEvents, useFrame, useRead, write } from './frame';
import type { Arrangement } from './layout';
import { BombClock, RuleSign } from './Rooms';
import { chaseText, clockText, goalFigure, notches, secondsLeft } from './say';
import css from './Side.module.css';

interface Part {
	fight: Fight;
	at: Arrangement;
}

const NOTCHES = 10;

// The gauge fills in notches; lit, the same bar burns down whole.
export function Flow({ fight, at }: Part) {
	const t = useT();
	const bar = useRef<HTMLElement>(null);
	const look = useRead(fight, () => {
		const left = fight.view.int('overdrive');
		return { lit: left > 0, seconds: secondsLeft(left), on: notches(fight.view.int('flow'), NOTCHES) };
	});
	useFrame(fight, () => {
		const { view } = fight;
		fill(bar.current, view.int('overdrive') / Math.max(1, view.int('overdriveTotal')));
	});
	return (
		<div
			className={cx(css.flow, look.lit && css.lit, !look.lit && look.on >= NOTCHES - 2 && css.nearly)}
			style={place(at.flow)}
			role="img"
			aria-label={t('battle.flow')}
		>
			<span className={css.flame}>
				{look.lit ? <b>{look.seconds}</b> : <Icon name="ember" size="100%" />}
			</span>
			<span className={css.gauge}>
				{look.lit ? (
					<i ref={bar} className={css.burn} />
				) : (
					Array.from({ length: NOTCHES }, (_, i) => <i key={i} data-on={i < look.on} />)
				)}
			</span>
		</div>
	);
}

export function Arm({ fight, at }: Part) {
	const t = useT();
	const { weapon } = fight.room;
	if (!weapon || !at.weapon) return null;
	return (
		<span className={css.arm} style={place(at.weapon)} role="img" aria-label={t(`weapon.${weapon}.name`)}>
			<Icon name={weapon} size="76%" />
		</span>
	);
}

export function Combo({ fight, at }: Part) {
	const t = useT();
	const { links } = useRead(fight, () => ({ links: fight.view.int('combo') }));
	if (links < 2) return null;
	return (
		<div className={css.combo} style={place(at.combo)} key={links} data-hot={links >= 5}>
			<b>{links}</b>
			<span>{t('battle.combo')}</span>
		</div>
	);
}

// The clock, and what it is worth: the star stays lit while par is in reach.
// Answering a challenge it is the time left to beat theirs in.
export function Status({ fight, at, dare }: Part & { dare?: DareInfo | null }) {
	const t = useT();
	const { room } = fight;
	const clock = useRef<HTMLElement>(null);
	const lines = useRef<HTMLElement>(null);
	const down = room.mode === 'sprint';
	// The big figure is the score then, so the rows still to dig are told here.
	const digging = dare?.by === 'score' && room.goal === 'dig' && room.mode !== 'bunker';
	const chased = dare?.by === 'time' ? dare.mark * 1000 : 0;
	const { late, last } = useRead(fight, () => ({
		// A time that is only as good does not beat it; par itself is in time.
		late: chased ? fight.view.int('clock') >= chased : room.par > 0 && fight.view.int('clock') > room.par * 1000,
		last: down && fight.view.int('clock') < 10000,
	}));
	useFrame(fight, () => {
		const now = fight.view.int('clock');
		write(clock.current, chased ? chaseText(chased - now) : clockText(now, down));
		write(lines.current, String(digging ? fight.view.int('goalTotal') - fight.view.int('goalNow') : fight.view.int('lines')));
	});
	// Where a foe has a name, the fire stands by the name; elsewhere here, where
	// there is the height for it.
	const named = !!at.foes[0]?.name;
	const high = room.goal === 'survive' || at.status.h >= 2.2 * Math.min(36, Math.max(20, at.cell * 0.95));
	// On a phone the rule has taken the fire's place by the name.
	const blaze = high && (!named || (!at.wide && !!room.rule));
	if (room.kind === 'bomb') return <BombClock fight={fight} at={at} chased={chased} />;
	return (
		<div className={css.status} style={place(at.status)}>
			{/* Outlasting a room is already counted down in the big figure. */}
			{room.goal !== 'survive' && room.kind !== 'vault' && (
				<span className={cx(css.clock, last && css.last)}>
					{!named && !high && <RuleSign fight={fight} />}
					{chased > 0 ? (
						<Icon name="dare" size="1em" className={late ? css.behind : css.star} />
					) : (
						room.par > 0 && !dare && <Mark name="star" className={late ? css.missed : css.star} />
					)}
					<b ref={clock} />
				</span>
			)}
			{room.mode !== 'road' && room.goal !== 'duel' && (
				<span className={css.lines}>
					<b ref={lines} />
					{t(digging ? 'battle.rowsLeft' : 'battle.lines')}
				</span>
			)}
			{high && (blaze || (!named && room.rule)) && (
				<span className={css.signs}>
					{!named && <RuleSign fight={fight} />}
					{blaze && <Blaze value={room.blaze} className={css.blaze} />}
				</span>
			)}
		</div>
	);
}

// A room with nobody standing in it is about one figure, and the one it has to
// pass where somebody has set it.
export function Goal({ fight, at, dare }: Part & { dare?: DareInfo | null }) {
	const t = useT();
	const { room } = fight;
	const figure = useRef<HTMLElement>(null);
	const theirs = dare?.by === 'score' ? dare.mark : -1;
	const now = () => goalFigure(room.mode, room.goal, (name) => fight.view.int(name), theirs >= 0);
	const { icon, label } = now();
	const { digits, passed } = useRead(fight, () => ({
		digits: grouped(now().value).length,
		passed: theirs >= 0 && now().value > theirs,
	}));
	useFrame(fight, () => {
		write(figure.current, grouped(now().value));
	});
	if (!at.goal) return null;
	return (
		<div className={css.goal} style={{ ...place(at.goal), '--digits': Math.max(2, digits) } as React.CSSProperties}>
			<span className={css.what}>
				<Icon name={icon} size="100%" />
			</span>
			<b ref={figure} />
			{theirs < 0 ? (
				<span>{t(label)}</span>
			) : (
				<span key={String(passed)} className={cx(css.theirs, passed && css.passed)} role="img" aria-label={`${t('ui.dare')} ${grouped(theirs)}`}>
					<Icon name={passed ? 'check' : 'dare'} size="1em" />
					{grouped(theirs)}
				</span>
			)}
		</div>
	);
}

// Burns away over the well; the piece drops itself when it is gone.
export function Fuse({ fight, at }: Part) {
	const { board, cell } = at;
	const bar = useRef<HTMLElement>(null);
	const { on, short } = useRead(fight, () => {
		const left = fight.view.int('fuse');
		return { on: left >= 0, short: left >= 0 && left < 260 };
	});
	useFrame(fight, () => fill(bar.current, fight.view.int('fuse') / 1000));
	if (!on) return null;
	const h = Math.max(6, cell * 0.3);
	return (
		<div className={cx(css.fuse, short && css.short)} style={place({ x: board.x, y: board.y - h - 2, w: board.w, h })}>
			<i ref={bar} />
		</div>
	);
}

export function Tool({ fight, at, keys }: Part & { keys: boolean }) {
	const t = useT();
	const { ready } = useRead(fight, () => ({ ready: fight.view.int('tool') === 1 }));
	const code = useSettings((own) => own.keys.tool[0]);
	const [refused, setRefused] = useState(0);
	useEvents(fight, (event) => {
		if (event.t === 'tool' && !event.ok) setRefused((n) => n + 1);
	});
	const { tool } = fight.room;
	if (!tool) return null;
	return (
		<Press
			key={refused}
			tone={ready ? 'straw' : 'cold'}
			className={cx(css.tool, refused > 0 && css.refused)}
			style={place(at.tool)}
			disabled={!ready}
			tabIndex={-1}
			aria-label={t(`anvil.${tool}.name`)}
			onClick={() => fight.useTool()}
		>
			<Icon name={tool} size={30} />
			{keys && code && at.tool.w > 80 && <kbd>{keyLabel(code)}</kbd>}
		</Press>
	);
}

export function PauseButton({ fight, at }: Part) {
	const t = useT();
	return (
		<Press
			className={css.pause}
			style={place(at.pause)}
			tabIndex={-1}
			aria-label={t('battle.pause')}
			onClick={() => fight.pause()}
		>
			<Icon name="pause" size={26} />
		</Press>
	);
}

const DEEDS: Deed[] = ['move', 'turn', 'drop', 'hold'];
const ENOUGH = 2;

// Only in the first room anyone ever plays: the key itself, or the thumb,
// and one word. Doing it twice puts it away.
export function Hints({ fight, at, keys }: Part & { keys: boolean }) {
	const t = useT();
	const own = useSettings((settings) => settings.keys);
	const done = useRead(fight, () => ({
		move: fight.deeds.move >= ENOUGH,
		turn: fight.deeds.turn >= ENOUGH,
		drop: fight.deeds.drop >= ENOUGH,
		hold: fight.deeds.hold >= ENOUGH,
	}));
	const [gone, setGone] = useState(false);
	const all = DEEDS.every((deed) => done[deed]);
	useEffect(() => {
		if (!all) return;
		const timer = setTimeout(() => setGone(true), 300);
		return () => clearTimeout(timer);
	}, [all]);
	if (gone) return null;
	const caps: Record<Deed, string[]> = {
		move: [own.left[0]!, own.right[0]!],
		turn: [own.cw[0]!],
		drop: [own.hard[0]!],
		hold: [own.hold[0]!],
	};
	return (
		<ul className={cx(css.hints, at.wide && css.tall)} style={place(at.hints)}>
			{DEEDS.map((deed) => (
				<li key={deed} data-done={done[deed]}>
					{keys ? (
						<span className={css.caps}>
							{caps[deed].map((code) => (
								<kbd key={code}>{keyLabel(code)}</kbd>
							))}
						</span>
					) : (
						<Thumb deed={deed} />
					)}
					<span>{t(`battle.hint.${deed}`)}</span>
				</li>
			))}
		</ul>
	);
}

// A fingertip and where it goes, cut from the same flat shapes as the icons.
function Thumb({ deed }: { deed: Deed }) {
	return (
		<svg viewBox="0 0 48 40" className={cx(css.thumb, css[deed])} aria-hidden>
			{deed === 'move' && <path className={css.way} d="M0 20 9 11v5h30v-5l9 9-9 9v-5H9v5z" />}
			{deed === 'drop' && <path className={css.way} d="M20 0h8v27h7L24 40 13 27h7z" />}
			{deed === 'hold' && <path className={css.way} d="M20 40h8V13h7L24 0 13 13h7z" />}
			{deed === 'turn' && (
				<path className={css.way} d="M24 2l3 7-3 3-3-3zM42 20l-7 3-3-3 3-3zM6 20l7-3 3 3-3 3zM38 6l-3 8-4 0 0-4zM10 6l8 4 0 4-4 0z" />
			)}
			<path className={css.tip} d="M19 13h10l5 5v9l-5 5H19l-5-5v-9z" />
		</svg>
	);
}
