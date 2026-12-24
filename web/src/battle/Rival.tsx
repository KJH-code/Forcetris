import { useEffect, useRef } from 'react';
import { HEIGHT, HIDDEN, WIDTH } from '../core/types';
import { useT } from '../i18n';
import { RANKS } from '../screens/Quick';
import type { Fight } from './fight';
import { place, useFrame, useRead } from './frame';
import type { Arrangement } from './layout';
import { stagecraft } from './stagecraft';
import css from './Rival.module.css';

const FORMS = ['i', 'o', 't', 's', 'z', 'j', 'l', 'g'];

interface Paint {
	face: string[];
	lit: string[];
	soot: string;
	iron: string;
	edge: string;
	alarm: string;
}

// The page's own tokens, so that this board is made of the same metal.
function paints(): Paint {
	const style = getComputedStyle(document.documentElement);
	const token = (name: string) => style.getPropertyValue(name).trim();
	const mix = (hex: string, other: string, part: number) => {
		const read = (text: string) => [1, 3, 5].map((at) => Number.parseInt(text.slice(at, at + 2), 16) || 0);
		const [a, b] = [read(hex), read(other)];
		return `rgb(${a.map((one, at) => Math.round(one + (b[at]! - one) * part)).join()})`;
	};
	const face = FORMS.map((form) => token(`--form-${form}`));
	return {
		face,
		lit: face.map((hex) => mix(hex, token('--white-hot'), 0.4)),
		soot: token('--soot-900'),
		iron: token('--soot-600'),
		edge: mix(token('--soot-600'), token('--ash-500'), 0.42),
		alarm: token('--alarm'),
	};
}

// The other side of a duel, small: a well on the same floor, in flat faces.
export function Rival({ fight, at }: { fight: Fight; at: Arrangement }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const paint = useRef<Paint>(null);
	const seen = useRef('');
	const rect = at.rival!;
	const cell = rect.w / WIDTH;
	const wall = Math.max(2, cell * stagecraft().wall);
	const base = Math.max(3, cell * stagecraft().base);

	useEffect(() => {
		seen.current = '';
	}, [rect.w, rect.h]);

	useFrame(fight, () => {
		const context = canvas.current?.getContext('2d');
		if (!context) return;
		const board = fight.view.slice('duelBoard');
		const pending = Math.min(20, fight.view.int('duelPending'));
		const print = `${board.join()}|${pending}`;
		if (print === seen.current) return;
		seen.current = print;
		const p = (paint.current ??= paints());
		const ratio = Math.min(3, devicePixelRatio || 1);
		const w = rect.w + wall * 2;
		const h = rect.h + base;
		const { width, height } = context.canvas;
		if (width !== Math.round(w * ratio) || height !== Math.round(h * ratio)) {
			context.canvas.width = Math.round(w * ratio);
			context.canvas.height = Math.round(h * ratio);
		}
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
		context.clearRect(0, 0, w, h);
		const face = (color: string, ...points: number[]) => {
			context.fillStyle = color;
			context.beginPath();
			for (let i = 0; i < points.length; i += 2) context.lineTo(points[i]!, points[i + 1]!);
			context.fill();
		};
		const snip = base * 0.7;
		face(p.iron, 0, 0, w, 0, w, h - snip, w - snip, h, snip, h, 0, h - snip);
		face(p.edge, w - wall, 0, w, 0, w, h - snip, w - wall, rect.h);
		face(p.soot, wall, 0, w - wall, 0, w - wall, rect.h, wall, rect.h);
		if (pending) face(p.alarm, 0, rect.h - pending * cell, wall, rect.h - pending * cell, wall, rect.h, 0, rect.h);
		const gap = Math.max(0.5, cell * 0.07);
		for (let i = HIDDEN * WIDTH; i < HEIGHT * WIDTH; i++) {
			const kind = board[i]!;
			if (kind < 0) continue;
			const x = wall + (i % WIDTH) * cell + gap;
			const y = (Math.floor(i / WIDTH) - HIDDEN) * cell + gap;
			const s = cell - gap * 2;
			face(p.face[kind & 15] ?? p.iron, x, y, x + s, y, x + s, y + s, x, y + s);
			face(p.lit[kind & 15] ?? p.edge, x, y, x + s, y, x + s - s * 0.28, y + s * 0.28, x, y + s * 0.28);
		}
	});

	if (!stagecraft().rivalOnPage) return null;
	return (
		<canvas
			ref={canvas}
			className={css.well}
			style={{ left: rect.x - wall, top: rect.y, width: rect.w + wall * 2, height: rect.h + base }}
			aria-hidden
		/>
	);
}

export function Match({ fight, at }: { fight: Fight; at: Arrangement }) {
	const t = useT();
	const name = RANKS[fight.room.foes[0]?.rank ?? 0] ?? '';
	const { mine, theirs, to } = useRead(fight, () => ({
		mine: fight.view.int('duelWins', 0),
		theirs: fight.view.int('duelWins', 1),
		to: fight.view.int('duelTo'),
	}));
	const pips = (won: number, label: string) => (
		<span className={css.pips} role="img" aria-label={`${label} ${won}/${to}`}>
			{Array.from({ length: to }, (_, i) => (
				<i key={i} data-on={i < won} />
			))}
		</span>
	);
	return (
		<div className={css.match} style={place(at.goal!)}>
			<b className={css.letter}>{name}</b>
			<div>
				<strong>{t(`rank.${name}`)}</strong>
				{pips(theirs, t(`rank.${name}`))}
				{to > 1 && <span className={css.mine}>{pips(mine, 'me')}</span>}
			</div>
		</div>
	);
}
