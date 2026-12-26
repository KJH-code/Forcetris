import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { type Action, useSettings } from '../app/settings';
import type { Fight } from '../battle/fight';
import { Foe } from '../battle/Foe';
import { place } from '../battle/frame';
import { HoldCurse } from '../battle/HoldCurse';
import { arrange, castOf, type Edges, stageLayout } from '../battle/layout';
import { Intro, Numbers, Shouts } from '../battle/Loud';
import { Pause, priceOf } from '../battle/Pause';
import { Procs } from '../battle/Procs';
import { Match, Rival } from '../battle/Rival';
import { Arm, Combo, Flow, Fuse, Goal, Hints, PauseButton, Status, Tool } from '../battle/Side';
import { useT } from '../i18n';
import { hasPressed } from '../input/hands';
import { Keyboard } from '../input/keyboard';
import { listen } from '../input/pad';
import type { RoomInfo } from '../core/types';
import type { Stage } from '../stage/types';
import { moving } from '../ui/move';
import { marks } from '../ui/tags';
import css from './Battle.module.css';
import type { ScreenProps } from './types';

interface BattleProps extends ScreenProps {
	fight: Fight;
	stage: Stage | null;
}

// A place, a rule or a build may each leave something on a foe.
const marked = (room: RoomInfo): boolean => room.rule === 'brittle' || room.place === 1 || room.place === 2 || marks(room.tempers);

function edges(): Edges {
	const probe = document.createElement('div');
	probe.style.cssText =
		'position:fixed;visibility:hidden;padding:var(--safe-t) var(--safe-r) var(--safe-b) var(--safe-l)';
	document.body.append(probe);
	const style = getComputedStyle(probe);
	const read = (side: string) => Number.parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
	const found = { t: read('top'), r: read('right'), b: read('bottom'), l: read('left') };
	probe.remove();
	return found;
}

function useSize() {
	const [size, setSize] = useState(() => ({ w: innerWidth, h: innerHeight, safe: edges() }));
	useEffect(() => {
		const measure = () => setSize({ w: innerWidth, h: innerHeight, safe: edges() });
		window.addEventListener('resize', measure);
		window.addEventListener('orientationchange', measure);
		return () => {
			window.removeEventListener('resize', measure);
			window.removeEventListener('orientationchange', measure);
		};
	}, []);
	return size;
}

export function Battle({ fight, stage, state, send, go }: BattleProps) {
	const t = useT();
	const root = useRef<HTMLDivElement>(null);
	const { room } = fight;
	const { w, h, safe } = useSize();
	// A stage put up in the middle of a room has iron of its own, and may leave
	// the foes for the page to draw: then all of it is laid out again.
	const at = useMemo(() => arrange(w, h, safe, castOf(room), room.foes.length, !!room.tool, marked(room), room.queue.length > 0, !!room.weapon), [w, h, safe, room, stage]);
	const paused = useSyncExternalStore(fight.onState, () => fight.paused);
	// Which hands are playing: the hints and the key caps follow them.
	const [keys, setKeys] = useState(() => hasPressed() || !globalThis.matchMedia?.('(pointer: coarse)').matches);
	const price = useRef(priceOf(state));
	price.current = priceOf(state);

	useLayoutEffect(() => stage?.setLayout(stageLayout(at)), [stage, at]);

	useEffect(() => {
		if (paused) return;
		const press = (action: Action) => {
			setKeys(true);
			const order = action === 'pause' || action === 'retry' || action === 'tool' || action === 'target';
			if (order && moving(root.current!)) return;
			if (action === 'pause') fight.pause();
			else if (action === 'retry') {
				// Straight back in where it costs nothing; otherwise the pause
				// says what it costs.
				if (price.current === 'free' && room.mode !== 'daily') send({ cmd: 'retry' });
				else fight.pause();
			} else if (action === 'tool') fight.useTool();
			else if (action === 'target') fight.aimNext();
			else fight.press(action);
		};
		const board = new Keyboard(() => useSettings.getState().keys, {
			press,
			release: (action, all) => fight.release(action, all),
		});
		return () => board.destroy();
	}, [fight, paused, room, send]);

	useEffect(() => {
		if (paused) return;
		const { touch, off } = listen(root.current!, {
			step: (side) => {
				setKeys(false);
				fight.tap(side < 0 ? 'left' : 'right');
			},
			tap: (x, y) => {
				setKeys(false);
				const mark = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-tap]')?.dataset.tap;
				if (mark === 'hold') fight.tap('hold');
				else if (mark) fight.aim(Number(mark.split(':')[1]));
				else fight.tap(x < innerWidth / 3 ? 'ccw' : 'cw');
			},
			soft: (on) => (on ? fight.press('soft') : fight.release('soft')),
			hard: () => fight.tap('hard'),
			hold: () => fight.tap('hold'),
		});
		// A column on the glass is a column of the board, within what a thumb
		// can still tell apart.
		touch.pitch = Math.min(38, Math.max(20, at.cell));
		const stop = fight.onFrame(() => touch.tick(performance.now()));
		return () => {
			stop();
			off();
		};
	}, [fight, paused, at]);

	return (
		<main ref={root} className={css.battle} data-light={room.place} aria-label={t('ui.mode.road')} style={{ '--cell': `${at.cell}px` } as CSSProperties}>
			<div className={css.under}>
				{!at.rival && at.foes.map((spot, i) => <Foe key={i} fight={fight} at={i} spot={spot} pack={at.foes.length > 1} wide={at.wide} oiled={state.run?.oils.length === 2} />)}
				{at.rival && (
					<>
						<Rival fight={fight} at={at} />
						<Match fight={fight} at={at} />
					</>
				)}
				{at.goal && !at.rival && <Goal fight={fight} at={at} dare={room.dare ? state.dare : null} />}
				<Fuse fight={fight} at={at} />
				<div className={css.holdTap} style={place(at.hold)} data-tap="hold" />
				<Status fight={fight} at={at} dare={room.dare ? state.dare : null} />
				<Combo fight={fight} at={at} />
				<Flow fight={fight} at={at} />
				<Arm fight={fight} at={at} />
				{room.hints && <Hints fight={fight} at={at} keys={keys} />}
				<Tool fight={fight} at={at} keys={keys} />
				<PauseButton fight={fight} at={at} />
			</div>
			<HoldCurse fight={fight} at={at} />
			<Procs fight={fight} at={at} />
			<Shouts fight={fight} at={at} />
			<Numbers fight={fight} at={at} />
			<Intro fight={fight} />

			{paused && <Pause fight={fight} state={state} send={send} go={go} />}
		</main>
	);
}
