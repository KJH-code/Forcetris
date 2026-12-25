import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../app/game';
import type { MapNode, NodeKind, RunState } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Blaze, bonus } from '../ui/Blaze';
import { Button, Coin } from '../ui/Button';
import { CardRows } from '../ui/CardRow';
import { Plate, Press } from '../ui/Cast';
import { Chip } from '../ui/Chip';
import { cx } from '../ui/cx';
import { fit } from '../ui/fit';
import { Likeness } from '../ui/Likeness';
import { Mark } from '../ui/Mark';
import { Stars } from '../ui/Meter';
import { Screen, Top } from '../ui/Screen';
import { Sure } from '../ui/Sure';
import { Tally } from '../ui/TagMarks';
import { useWide } from '../ui/useWide';
import css from './Climb.module.css';
import type { ScreenProps } from './types';

// A row where everybody has to get past the watch, and one with nothing in it
// to fight. The map says which they are; the old one has neither.
type Row = 'gate' | 'rest' | '';
const QUIET = ['forge', 'event', 'vault'];
function rowKind(row: MapNode[]): Row {
	if (row.every((node) => node.kind === 'miniboss')) return 'gate';
	return row.every((node) => QUIET.includes(node.kind)) ? 'rest' : '';
}

interface Spot {
	x: number; // Percent of the map's own box, both of them.
	y: number;
}
interface Plan {
	tall: number; // px the road needs, 0 to leave it to the stylesheet.
	spots: Map<number, Spot>;
	bands: { row: Row; y: number }[];
}
const SHORT = 6; // The old map, and every ring of the endless road.
const STEP = 108;

// Rows are nudged off the grid by the node's index, always the same way, so
// it looks hammered rather than plotted. A long road is measured in pixels
// and scrolls; a short one is spread over what there is.
function plan(map: MapNode[], rows: number): Plan {
	const lines = Array.from({ length: rows }, (_, depth) => map.filter((node) => node.depth === depth));
	const kinds = lines.map(rowKind);
	const crown = rows - 1;
	const long = rows > SHORT;
	const heights = [64];
	for (let depth = 1; depth < rows; depth++) {
		const near = (row: Row) => kinds[depth] === row || kinds[depth - 1] === row;
		heights.push(heights[depth - 1]! + (depth === crown ? 196 : STEP + (near('gate') ? 30 : 0) + (near('rest') ? 12 : 0)));
	}
	const tall = heights[crown]! + 116;
	const up = (depth: number) => (long ? 100 - (heights[depth]! / tall) * 100 : depth === crown ? 14 : 93 - depth * 14);
	const spots = new Map<number, Spot>();
	for (const [depth, line] of lines.entries()) {
		for (const { at, lane } of line) {
			if (depth === crown) spots.set(at, { x: ((lane + 0.5) / line.length) * 100, y: up(depth) });
			else if (long && kinds[depth] === 'gate') spots.set(at, { x: 50 + (lane - (line.length - 1) / 2) * 32, y: up(depth) });
			else
				spots.set(at, {
					x: 5 + ((lane + 0.5) / line.length) * 90 + (((at * 37) % 7) - 3) * 0.8,
					y: up(depth) + (((at * 53) % 5) - 2) * 0.6,
				});
		}
	}
	const bands = long ? kinds.map((row, depth) => ({ row, y: up(depth) })).filter(({ row }) => row) : [];
	return { tall: long ? tall : 0, spots, bands };
}

export function Climb({ state, run, send, go }: ScreenProps & { run: RunState }) {
	const t = useT();
	const wide = useWide();
	const deep = useGame((game) => game.deep);
	const pickable = run.map.filter((node) => node.pickable);
	const [picked, setPicked] = useState<number | null>(null);
	const [deck, setDeck] = useState(false);
	const scroller = useRef<HTMLDivElement>(null);
	// A wide page has room to show the first door before it is asked.
	const node =
		run.map.find((one) => one.at === picked) ?? (wide ? pickable[0] : undefined) ?? null;

	const { tall, spots: at, bands } = useMemo(() => plan(run.map, run.rows), [run.map, run.rows]);
	const roads = run.map
		.flatMap((from) =>
			from.next.map((to) => {
				const end = run.map.find((one) => one.at === to);
				if (!end) return null;
				const [a, b] = [at.get(from.at)!, at.get(to)!];
				const heat = from.done && end.done ? 2 : from.done && end.pickable ? 3 : 1;
				return { key: `${from.at}-${to}`, line: `M${a.x} ${a.y}L${b.x} ${b.y}`, heat };
			}),
		)
		.filter((road) => road !== null)
		.sort((one, two) => one.heat - two.heat);
	const crown = run.rows - 1;
	const bosses = run.map.filter((one) => one.depth === crown);
	// Whether the top of a long road is in sight. Where it is not, whoever
	// waits there looks over the edge.
	const [far, setFar] = useState(false);
	const look = () => {
		const box = scroller.current;
		const top = box?.querySelector<HTMLElement>('[data-crown]');
		if (box && top) setFar(tall > 0 && box.scrollTop > top.offsetTop + top.offsetHeight * 0.3);
	};

	useLayoutEffect(() => {
		const box = scroller.current;
		const row = box?.querySelector<HTMLElement>('[data-row="now"]');
		if (box && row) box.scrollTop = row.offsetTop - box.clientHeight * 0.62;
		look();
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
			place={run.place}
			className={cx(css.climb, deck && css.showDeck, !deck && node && css.showNode)}
		>
			<Top onBack={back}>
				<span className={css.arm} role="img" aria-label={t(`weapon.${run.weapon}.name`)}>
					<Icon name={run.weapon} size={26} />
				</span>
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
			{far && !deck && (
				<button
					type="button"
					className={css.summit}
					aria-label={`${t('ui.toBoss')} ${crown - run.depth}`}
					onClick={() => scroller.current?.scrollTo({ top: 0, behavior: 'smooth' })}
				>
					<span className={css.eyes}>
						{bosses.map((one) => (
							<Likeness key={one.at} foe={one.stage} heat={0.5} />
						))}
					</span>
					<span className={css.togo}>
						<Icon name="arrow-up" size="0.7em" />
						{crown - run.depth}
					</span>
				</button>
			)}
			<div className={css.scroll} ref={scroller} onScroll={look}>
				<div className={css.map} style={tall ? { height: `max(100%, ${tall}px)` } : undefined}>
					{bands.map(({ row, y }) => (
						<div key={y} className={row === 'gate' ? css.gate : css.rest} style={{ top: `${y}%` }} data-band={row} aria-hidden />
					))}
					{/* Under them, their own thickness. */}
					{deep && (
						<svg className={cx(css.paths, css.side)} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
							<path d={roads.map(({ line }) => line).join('')} />
						</svg>
					)}
					<svg className={css.paths} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
						{roads.map(({ key, line, heat }) => (
							<path key={key} className={heat === 3 ? css.lit : heat === 2 ? css.walked : css.dark} d={line} />
						))}
					</svg>
					{run.map.map((one) => {
						const top = one.depth === crown;
						const face = top || (one.kind === 'miniboss' && tall > 0 && !one.done);
						const name = t(`node.${one.kind}`);
						const { x, y } = at.get(one.at)!;
						return (
							<Press
								key={one.at}
								data-at={one.at}
								data-kind={one.kind}
								data-crown={top || undefined}
								data-row={one.pickable ? 'now' : undefined}
								tone={one.pickable ? 'hot' : 'cold'}
								corner={(['tr', 'bl', 'br', 'tl'] as const)[one.at % 4]}
								aria-pressed={node?.at === one.at}
								aria-label={
									[name, one.stage && one.kind !== 'vault' && t(`foe.${one.stage}.name`), one.rule && t(`rule.${one.rule}.name`)].filter(Boolean).join(' ')
								}
								disabled={one.done}
								className={cx(
									css.node,
									top && css.crown,
									top && bosses.length > 1 && css.shared,
									one.kind === 'miniboss' && (tall ? css.warden : css.mini),
									SHAPES[one.kind],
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
								{face ? (
									<Likeness foe={one.stage} className={css.face} />
								) : one.done ? (
									<Mark name="check" />
								) : (
									<Icon
										name={one.kind === 'battle' && (one.goal === 'dig' || one.goal === 'survive') ? one.goal : one.kind}
										size="62%"
									/>
								)}
								{one.rule && !one.done && (
									<span className={css.law}>
										<Icon name={`rule.${one.rule}`} size="100%" />
									</span>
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

// Cut to a shape of their own, so that they are told apart from across a room.
const SHAPES: Partial<Record<NodeKind, string>> = { elite: css.elite, rush: css.rush, bomb: css.bomb, vault: css.vault };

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
	const { kind, rule } = node;
	const empty = kind === 'battle' && (node.goal === 'dig' || node.goal === 'survive');
	const rush = kind === 'rush';
	const title = rush ? 'node.rush' : fight ? `${empty ? 'stage' : 'foe'}.${node.stage}.name` : `node.${kind}`;
	const pays = paysFor(kind, t);
	// The stage draws the crown on whoever is under one; so does the portrait.
	const dress = { crowned: kind === 'elite' };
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
					<Likeness foe={node.stage} heat={0.3} drop {...dress} />
				) : (
					<Icon name={node.kind} size="100%" />
				)}
			</div>
			<div className={css.words}>
				<h2 style={fit(t(title))}>
					{t(title)}
					{rush && ' ×5'}
				</h2>
				{fight && (
					<>
						<div className={css.chips}>
							{kind !== 'battle' && !rush && kind !== 'vault' && (
								<Chip>
									<Icon name={kind} size="1.15em" />
									{t(`node.${kind}`)}
								</Chip>
							)}
							{node.goal && node.goal !== 'fight' && <Chip>{t(`goal.${node.goal}`)}</Chip>}
							{kind !== 'vault' && (
								<Chip>
									<Stars value={stars} />
								</Chip>
							)}
						</div>
						<p>{t(rush || kind === 'bomb' ? `node.${kind}.tip` : `foe.${node.stage}.tip`)}</p>
					</>
				)}
			</div>
			{(pays || rule) && (
				<div className={css.terms}>
					{rule && (
						<div className={css.ruled}>
							<Icon name={`rule.${rule}`} size="100%" />
							<span>
								<b>{t(`rule.${rule}.name`)}</b>
								{t(`rule.${rule}.text`)}
							</span>
							{/* The dark says its own price. */}
							{rule !== 'dark' && (
								<span className={css.pay} role="img" aria-label={`${t('ui.pays.embers')} +25%`}>
									<Icon name="ember" size="1em" />
									+25%
								</span>
							)}
						</div>
					)}
					{pays && <div className={css.pays}>{pays}</div>}
				</div>
			)}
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

// What a room pays that a plain fight does not, in pictures.
function paysFor(kind: NodeKind, t: ReturnType<typeof useT>): ReactNode {
	const pay = (label: string, ...what: ReactNode[]) => (
		<span className={css.pay} role="img" aria-label={label}>
			{...what}
		</span>
	);
	const icon = (name: string) => <Icon name={name} size="1em" />;
	if (kind === 'elite') return pay(t('ui.pays.cards'), icon('card'), icon('card'));
	if (kind === 'rush') return pay(`${t('ui.pays.embers')} ×1.5`, icon('ember'), '×1.5');
	if (kind === 'bomb') return pay(t('ui.pays.half'), icon('bomb'), '½', icon('arrow-right'), icon('ember'), '×2');
	if (kind !== 'vault') return null;
	return (
		<>
			{(['ember', 'card', 'oil'] as const).map((loot, i) => (
				<span key={loot} className={cx(css.pay, css.layer)} role="img" aria-label={`${i + 1} ${t(['ui.pays.embers', 'ui.vault.card', 'ui.pays.oil'][i]!)}`}>
					<small>{i + 1}</small>
					{icon(loot)}
				</span>
			))}
		</>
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
