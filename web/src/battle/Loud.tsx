import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { cx } from '../ui/cx';
import { fit } from '../ui/fit';
import type { Fight } from './fight';
import { calm, useEvents, useFrame } from './frame';
import type { Arrangement } from './layout';
import css from './Loud.module.css';
import { numberSize, shoutFor, type Shout } from './say';
import type { Rect } from '../stage/types';
import { stagecraft } from './stagecraft';

interface Part {
	fight: Fight;
	at: Arrangement;
}

const STAY = [420, 520, 700, 950] as const; // ms a number stands, by tier.

// Where the rows a piece is born in begin.
const lip = (at: Arrangement) => at.board.y - at.cell * stagecraft().birth;

// The numbers a blow prints. Made by hand rather than by React: a busy room
// prints several a second and each lives for less than one.
export function Numbers({ fight, at }: Part) {
	const t = useT();
	const layer = useRef<HTMLDivElement>(null);
	const side = useRef(1);

	const stamp = (foe: number, size: number, stay: number, dress: string[], content: (Node | string)[]) => {
		const spot = at.foes[foe];
		if (!spot || !layer.current) return;
		const made = document.createElement('div');
		made.className = cx(css.number, ...dress);
		made.style.fontSize = `${size}px`;
		made.append(...content);
		layer.current.append(made);
		// At its shoulder: what the blow did to its face is the other half of
		// the news. And whole: a number half off the screen is no number.
		const half = made.offsetWidth / 2 + 10;
		const tall = made.offsetHeight / 2 + 4;
		const { art, intent } = spot;
		const drift = (side.current *= -1) * Math.min(size * 0.1, 8);
		const pack = at.foes.length > 1;
		const beside = pack ? art.x + art.w / 2 : art.x + art.w * (at.wide ? 0.42 : 0.26) - half + 10;
		// Never over the next pieces, nor over the rows a piece is born in.
		const left = at.wide ? at.next.x + at.next.w + half : half;
		const x = Math.min(innerWidth - half, Math.max(left, beside + drift));
		const low = pack ? intent.y + intent.h * 0.5 : at.wide ? art.y + art.h * 0.16 : art.y + art.h - tall;
		const y = Math.max(tall, at.wide ? low : Math.min(low, lip(at) - tall));
		made.style.left = `${x}px`;
		made.style.top = `${y}px`;
		const still = calm();
		const rise = -size * 0.55;
		const lean = side.current * 3;
		const run = made.animate(
			still
				? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
				: [
						{ transform: `translate(-50%, -50%) rotate(${lean * 2}deg) scale(1.9)`, opacity: 1, easing: 'cubic-bezier(0.2, 0, 0.1, 1)' },
						{ transform: `translate(-50%, -50%) rotate(${lean}deg) scale(0.92)`, offset: 90 / (stay + 260) },
						{ transform: `translate(-50%, -50%) rotate(${lean}deg) scale(1)`, offset: 150 / (stay + 260) },
						{ transform: `translate(-50%, -50%) rotate(${lean}deg) scale(1)`, opacity: 1, offset: stay / (stay + 260), easing: 'ease-in' },
						{ transform: `translate(-50%, calc(-50% + ${rise}px)) rotate(${lean}deg) scale(0.8)`, opacity: 0 },
					],
			{ duration: stay + 260 },
		);
		run.onfinish = () => made.remove();
	};

	useEvents(fight, (event) => {
		const small = Math.min(innerWidth, innerHeight * (at.wide ? 0.72 : 1));
		const free = at.wide ? innerWidth - at.next.x - at.next.w - 32 : innerWidth - 40;
		const most = at.wide ? Infinity : lip(at) * 0.5;
		if (event.t === 'broken') {
			const text = t('battle.broken');
			layer.current?.replaceChildren(); // The word says it; the figure under it can go.
			const room = Math.min(free, at.board.h * 0.8);
			const size = Math.min(small * 0.24, most, room / (Number((fit(text) as Record<string, number>)['--word']) + 0.4));
			stamp(event.foe, size, 900, [css.broken!], [text]);
			return;
		}
		if (event.t !== 'damage') return;
		const digits = String(event.amount);
		const pack = at.foes.length > 1;
		const room = Math.min(free, pack ? innerWidth * 0.5 : at.board.h * 0.62);
		const size = Math.min(most, numberSize(event.tier, digits.length, pack ? small * 0.8 : small, room));
		if (event.guarded > 0) {
			const eaten = document.createElement('small');
			eaten.className = css.eaten!;
			eaten.textContent = `−${event.guarded}`;
			if (event.amount <= 0) {
				eaten.style.fontSize = '1em';
				stamp(event.foe, Math.max(size, small * 0.12), STAY[1], [css.shut!], [eaten]);
			} else stamp(event.foe, size, STAY[event.tier], [css[`t${event.tier}`]!], [digits, eaten]);
			return;
		}
		stamp(
			event.foe,
			event.weak ? size * 0.86 : size, // The burst round it makes up the rest.
			STAY[event.tier],
			[css[`t${event.tier}`]!, event.weak ? css.weak! : '', event.from === 'riposte' ? css.cool! : ''],
			[digits],
		);
	});
	// Over the stage's front canvas: the number is read through the blast.
	return createPortal(<div ref={layer} className={css.layer} aria-hidden />, document.body);
}

const meet = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// The name of a big clear, struck beside the well and gone. Only what comes
// with an empty board, or none, is struck across it.
export function Shouts({ fight, at }: Part) {
	const t = useT();
	const [now, setNow] = useState<(Shout & { serial: number }) | null>(null);
	useEvents(fight, (event) => {
		const shout = shoutFor(event);
		if (shout) setNow((last) => ({ ...shout, serial: (last?.serial ?? 0) + 1 }));
	});
	if (!now) return null;
	const { board, cell, shout } = at;
	const text = t(now.key, now.vars);
	// Where a word may be cut in two is marked in it.
	const lines = now.over ? [text] : text.split(/[ \u200b]/);
	const mid = board.x + board.w / 2;
	const place = now.over
		? { left: mid, top: board.y + board.h * 0.3, '--room': `${Math.min(cell * 11, 2 * Math.min(mid, innerWidth - mid) - 24)}px` }
		: { right: `calc(100% - ${shout.x + shout.w}px)`, top: shout.y, '--room': `${shout.w}px` };
	return (
		<div
			key={now.serial}
			className={cx(css.shout, now.loud && css.loud, !now.over && css.beside)}
			data-covers={(!now.over && meet(shout, at.combo)) || undefined}
			style={{ ...place, ...fit(now.over ? text.replace(/ /g, '_') : lines.join(' ')) } as CSSProperties}
			onAnimationEnd={(event) => event.target === event.currentTarget && setNow(null)}
			aria-hidden
		>
			{lines.map((line, i) => (
				<b key={i}>{line}</b>
			))}
			{now.b2b && <span>{t('battle.b2b', { n: now.b2b })}</span>}
		</div>
	);
}

// Who this is, said once and loudly. It lasts exactly the core's countdown.
export function Intro({ fight }: { fight: Fight }) {
	const t = useT();
	const { room } = fight;
	const band = useRef<HTMLDivElement>(null);
	const [on, setOn] = useState(!fight.introduced);
	useEffect(() => {
		fight.introduced = true;
	}, [fight]);
	useFrame(fight, () => {
		if (on && fight.view.int('phase') !== 1) setOn(false);
	});
	if (!on) return null;
	const road = room.mode === 'road';
	const key = room.foes.length ? room.foes[0]!.key : room.stage;
	const duel = room.goal === 'duel';
	const name = t(road ? `foe.${key}.name` : `ui.mode.${room.mode}`);
	const boss = room.role !== 'room';
	const pack = road && room.foes.length > 1 ? ` ×${room.foes.length}` : '';
	return (
		<div ref={band} className={cx(css.intro, boss && css.boss, duel && css.long)} aria-hidden>
			<div className={css.band}>
				<strong style={fit(name + pack)}>
					{name}
					{pack}
				</strong>
				{road && <span>{t(`foe.${key}.tip`)}</span>}
			</div>
		</div>
	);
}
