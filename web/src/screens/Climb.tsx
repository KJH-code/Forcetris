import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MapNode, RunState } from '../core/types';
import { FoeArt } from '../foes/FoeArt';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Blaze, bonus } from '../ui/Blaze';
import { Button, Coin } from '../ui/Button';
import { CardRows } from '../ui/CardRow';
import { Plate, Press } from '../ui/Cast';
import { Chip } from '../ui/Chip';
import { cx } from '../ui/cx';
import { fit } from '../ui/fit';
import { Mark } from '../ui/Mark';
import { Stars } from '../ui/Meter';
import { Screen, Top } from '../ui/Screen';
import { Sure } from '../ui/Sure';
import { Tally } from '../ui/TagMarks';
import { useWide } from '../ui/useWide';
import css from './Climb.module.css';
import type { ScreenProps } from './types';

const CROWN = 5; // The boss's row.

// Percent of the map's own box. Rows are nudged off the grid by the node's
// index, always the same way, so it looks hammered rather than plotted.
function spot(node: MapNode, lanes: number): { x: number; y: number } {
	if (node.depth === CROWN) return { x: ((node.lane + 0.5) / lanes) * 100, y: 14 };
	const lean = ((node.at * 37) % 7) - 3;
	return {
		x: 5 + ((node.lane + 0.5) / lanes) * 90 + lean * 0.8,
		y: 93 - node.depth * 14 + (((node.at * 53) % 5) - 2) * 0.6,
	};
}

export function Climb({ state, run, send, go }: ScreenProps & { run: RunState }) {
	const t = useT();
	const wide = useWide();
	const pickable = run.map.filter((node) => node.pickable);
	const [picked, setPicked] = useState<number | null>(null);
	const [deck, setDeck] = useState(false);
	const scroller = useRef<HTMLDivElement>(null);
	// A wide page has room to show the first door before it is asked.
	const node =
		run.map.find((one) => one.at === picked) ?? (wide ? pickable[0] : undefined) ?? null;

	const lanes = new Map<number, number>();
	for (const one of run.map) lanes.set(one.depth, (lanes.get(one.depth) ?? 0) + 1);
	const at = new Map(run.map.map((one) => [one.at, spot(one, lanes.get(one.depth)!)]));

	useLayoutEffect(() => {
		const box = scroller.current;
		const row = box?.querySelector<HTMLElement>('[data-row="now"]');
		if (box && row) box.scrollTop = row.offsetTop - box.clientHeight * 0.62;
	}, [run.depth, run.ring]);

	useEffect(() => setPicked(null), [run.depth, run.ring]);

	// The panel takes room from the map when it opens; keep the node in view.
	useEffect(() => {
		if (picked === null) return;
		scroller.current
			?.querySelector(`[data-at="${picked}"]`)
			?.scrollIntoView?.({ block: 'center' });
	}, [picked]);

	function back() {
		if (deck) setDeck(false);
		else if (picked !== null && !wide) setPicked(null);
		else go('home');
	}

	function enter(into: MapNode) {
		send({ cmd: 'enter_node', node: into.at });
		go(into.kind === 'forge' || into.kind === 'event' ? into.kind : 'battle');
	}

	return (
		<Screen
			name={t('ui.map')}
			onBack={back}
			className={cx(css.climb, deck && css.showDeck, !deck && node && css.showNode)}
		>
			<Top onBack={back}>
				<Coin name="ember" value={run.embers} />
				<Coin name="life" value={run.difficulty === 0 ? '∞' : run.lives} />
				<Press
					tone={deck ? 'hot' : 'cold'}
					className={css.deckButton}
					aria-label={t('ui.cards')}
					aria-expanded={deck}
					onClick={() => setDeck(!deck)}
				>
					<Mark name="cards" />
					{run.tempers.length}
				</Press>
			</Top>
			{run.blaze >= 0 && <Fire run={run} />}
			<div className={css.scroll} ref={scroller}>
				<div className={css.map}>
					<svg className={css.paths} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
						{run.map
							.flatMap((from) =>
								from.next.map((to) => {
									const end = run.map.find((one) => one.at === to);
									if (!end) return null;
									const a = at.get(from.at)!;
									const b = at.get(to)!;
									const heat = from.done && end.done ? 2 : from.done && end.pickable ? 3 : 1;
									return { key: `${from.at}-${to}`, a, b, heat };
								}),
							)
							.filter((edge) => edge !== null)
							.sort((one, two) => one.heat - two.heat)
							.map(({ key, a, b, heat }) => (
								<path
									key={key}
									className={heat === 3 ? css.lit : heat === 2 ? css.walked : css.dark}
									d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
								/>
							))}
					</svg>
					{run.map.map((one) => {
						const crown = one.depth === CROWN;
						const { x, y } = at.get(one.at)!;
						return (
							<Press
								key={one.at}
								data-at={one.at}
								data-row={one.pickable ? 'now' : undefined}
								tone={one.pickable ? 'hot' : 'cold'}
								corner={(['tr', 'bl', 'br', 'tl'] as const)[one.at % 4]}
								aria-pressed={node?.at === one.at}
								aria-label={
									one.stage ? `${t(`node.${one.kind}`)} ${t(`foe.${one.stage}.name`)}` : t(`node.${one.kind}`)
								}
								disabled={one.done}
								className={cx(
									css.node,
									crown && css.crown,
									crown && lanes.get(CROWN)! > 1 && css.shared,
									one.kind === 'miniboss' && css.mini,
									one.pickable && css.live,
									one.done && css.done,
									node?.at === one.at && css.held,
								)}
								style={{ left: `${x}%`, top: `${y}%` }}
								onClick={() => {
									setDeck(false);
									setPicked(one.at);
								}}
							>
								{crown ? (
									<FoeArt foe={one.stage} pose="idle" heat={0} hurt={0} className={css.crownArt} />
								) : one.done ? (
									<Mark name="check" />
								) : (
									<Icon
										name={one.goal === 'dig' || one.goal === 'survive' ? one.goal : one.kind}
										size="62%"
									/>
								)}
							</Press>
						);
					})}
				</div>
			</div>
			{deck ? (
				<Deck state={state} run={run} send={send} />
			) : (
				node && <NodePanel key={node.at} node={node} stars={state.stars[node.stage] ?? 0} onEnter={enter} />
			)}
		</Screen>
	);
}

const HOTTEST = 12;

// How hard the next room is: a flame for every step, the ones over where the
// climb was lit in white, and what those pay.
function Fire({ run }: { run: RunState }) {
	const t = useT();
	const more = bonus(run.blaze, run.blazeStart);
	return (
		<div className={css.fire}>
			<Blaze value={run.blaze} />
			<span className={css.steps} aria-hidden>
				{Array.from({ length: HOTTEST }, (_, at) => (
					<i key={at} data-on={at < run.blaze} data-over={at >= run.blazeStart} />
				))}
			</span>
			{more > 0 && (
				<span className={css.more} aria-label={`${t('ui.blaze.pays')} +${more}%`}>
					<Icon name="ember" size="0.9em" />
					<Icon name="slag" size="0.9em" />+{more}%
				</span>
			)}
		</div>
	);
}

function NodePanel({
	node,
	stars,
	onEnter,
}: {
	node: MapNode;
	stars: number;
	onEnter(node: MapNode): void;
}) {
	const t = useT();
	const fight = node.stage !== '';
	const empty = node.goal === 'dig' || node.goal === 'survive';
	const title = fight ? `${empty ? 'stage' : 'foe'}.${node.stage}.name` : `node.${node.kind}`;
	return (
		<Plate
			tone={node.pickable ? 'hot' : 'cold'}
			corner="tl"
			className={cx(css.panel, (!fight || empty) && css.stop)}
		>
			<div className={css.portrait}>
				{empty ? (
					// Nobody lives here: the room itself is what is fought.
					<Icon name={node.goal} size="100%" />
				) : fight ? (
					<FoeArt foe={node.stage} pose="idle" heat={0.3} hurt={0} />
				) : (
					<Icon name={node.kind} size="100%" />
				)}
			</div>
			<div className={css.words}>
				<h2 style={fit(t(title))}>{t(title)}</h2>
				{fight && (
					<>
						<div className={css.chips}>
							{node.kind !== 'battle' && <Chip>{t(`node.${node.kind}`)}</Chip>}
							{node.goal && <Chip>{t(`goal.${node.goal}`)}</Chip>}
							<Chip>
								<Stars value={stars} />
							</Chip>
						</div>
						<p>{t(`foe.${node.stage}.tip`)}</p>
					</>
				)}
			</div>
			<Button
				tone="black"
				big
				wide
				main
				className={css.enter}
				disabled={!node.pickable}
				icon={node.pickable ? undefined : <Mark name="lock" />}
				onClick={() => onEnter(node)}
			>
				{t(node.pickable ? 'ui.enter' : 'ui.later')}
			</Button>
		</Plate>
	);
}

function Deck({ run, send }: Pick<ScreenProps, 'state' | 'send'> & { run: RunState }) {
	const t = useT();
	return (
		<div className={css.deck}>
			<Tally cards={run.tempers} />
			<div className={css.cards}>
				{run.tempers.length ? (
					<CardRows cards={run.tempers} />
				) : (
					<p className={css.empty}>{t('ui.noCards')}</p>
				)}
			</div>
			<div className={css.shelf}>
				{(['hot', 'frost'] as const).map((oil) => {
					const price = run.oilCosts[oil];
					const held = run.oils.includes(oil);
					return (
						<Button
							key={oil}
							tone={held ? 'white' : 'hot'}
							disabled={!held && run.embers < price}
							aria-disabled={held || undefined}
							icon={<Icon name={oil} size={26} />}
							cost={held ? undefined : price}
							title={t(`oil.${oil}.text`)}
							onClick={() => !held && send({ cmd: 'forge_oil', oil })}
						>
							{t(`oil.${oil}.name`)}
						</Button>
					);
				})}
			</div>
			<Sure
				labels={[t('ui.abandon'), t('ui.abandonSure')]}
				onSure={() => send({ cmd: 'abandon_run' })}
			/>
		</div>
	);
}
