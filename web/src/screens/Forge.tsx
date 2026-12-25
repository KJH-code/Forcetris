import { type ReactNode, useEffect, useState } from 'react';
import type { ForgeVisit, Place } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button, Coin } from '../ui/Button';
import { CardRows } from '../ui/CardRow';
import { Press, type Tone } from '../ui/Cast';
import { cx } from '../ui/cx';
import { isCurse } from '../ui/families';
import { Mark } from '../ui/Mark';
import { Screen, Top } from '../ui/Screen';
import css from './Forge.module.css';
import { onward, type ScreenProps } from './types';

type Work = 'melt' | 'copy';

export function Forge({ state, send, go }: ScreenProps) {
	const t = useT();
	const visit = state.visit?.kind === 'forge' ? state.visit : null;
	const [work, setWork] = useState<Work | null>(null);

	useEffect(() => {
		if (state.draft || !visit) go(onward(state));
		// Only when a hand is dealt or the visit is over.
	}, [!state.draft, !visit]);

	if (!visit) return <Screen name={t('node.forge')}>{null}</Screen>;
	const embers = state.run?.embers ?? 0;

	function leave() {
		send({ cmd: 'leave_visit' });
		go('map');
	}

	if (work)
		return (
			<Bench
				place={state.run?.place}
				key={work}
				work={work}
				visit={visit}
				embers={embers}
				owned={state.run?.tempers ?? []}
				onBack={() => setWork(null)}
				onStrike={(temper) => {
					send({ cmd: work === 'melt' ? 'forge_melt' : 'forge_copy', temper });
					setWork(null);
				}}
			/>
		);

	const meltFrom = Math.min(
		...visit.meltable.map((card) => (isCurse(card) ? visit.curseCost : visit.meltCost)),
	);
	const oils = state.run?.oils ?? [];

	return (
		<Screen name={t('node.forge')} place={state.run?.place} className={css.forge}>
			<Top title={t('node.forge')}>
				<Coin name="ember" value={embers} />
			</Top>
			<div className={css.floor}>
				<Slab
					area="draw"
					art={<Mark name="hand" />}
					tone="straw"
					name={t('ui.draw')}
					price={visit.canDraw ? t('ui.free') : t('ui.spent')}
					able={visit.canDraw}
					main
					onPick={() => send({ cmd: 'forge_draw' })}
				/>
				<Slab
					area="melt"
					art={<Mark name="melt" />}
					tone="ember"
					name={t('ui.melt')}
					price={visit.meltable.length ? <Coin name="ember" value={meltFrom} /> : '—'}
					able={visit.meltable.length > 0 && embers >= meltFrom}
					onPick={() => setWork('melt')}
				/>
				<Slab
					area="copy"
					art={<Mark name="copy" />}
					tone="hot"
					name={t('ui.copy')}
					price={visit.copyable.length ? <Coin name="ember" value={visit.copyCost} /> : '—'}
					able={visit.copyable.length > 0 && embers >= visit.copyCost}
					onPick={() => setWork('copy')}
				/>
				<Slab
					area="life"
					art={<Icon name="life" size="100%" />}
					tone="hot"
					name={t('ui.life')}
					price={<Coin name="ember" value={visit.lifeCost} />}
					able={visit.canLife && embers >= visit.lifeCost}
					onPick={() => send({ cmd: 'forge_life' })}
				/>
				{(['hot', 'frost'] as const).map((oil) => {
					const price = oil === 'hot' ? visit.hotCost : visit.frostCost;
					const held = oils.includes(oil);
					return (
						<Slab
							key={oil}
							area={oil}
							art={<Icon name={oil} size="100%" />}
							tone="ember"
							name={t(`oil.${oil}.name`)}
							price={held ? t('ui.held') : <Coin name="ember" value={price} />}
							able={!held && embers >= price}
							onPick={() => send({ cmd: 'forge_oil', oil })}
						/>
					);
				})}
			</div>
			<div className={css.foot}>
				<Button tone="cold" big wide onClick={leave}>
					{t('ui.leave')}
				</Button>
			</div>
		</Screen>
	);
}

function Slab({
	area,
	art,
	tone,
	name,
	price,
	able,
	main,
	onPick,
}: {
	area: string;
	art: ReactNode;
	tone: Tone;
	name: string;
	price: ReactNode;
	able: boolean;
	main?: boolean;
	onPick(): void;
}) {
	return (
		<Press
			tone={tone}
			corner={area === 'melt' || area === 'hot' ? 'bl' : 'tr'}
			disabled={!able}
			data-main={main || undefined}
			className={cx(css.slab, css[area])}
			onClick={onPick}
		>
			<span className={css.art}>
				{art}
			</span>
			<strong>{name}</strong>
			<span className={css.price}>{price}</span>
		</Press>
	);
}

function Bench({
	work,
	visit,
	embers,
	owned,
	onBack,
	onStrike,
	place,
}: {
	place?: Place;
	work: Work;
	visit: ForgeVisit;
	embers: number;
	owned: string[];
	onBack(): void;
	onStrike(card: string): void;
}) {
	const t = useT();
	const [card, setCard] = useState<string | null>(null);
	const open = new Set(work === 'melt' ? visit.meltable : visit.copyable);
	const cost =
		work === 'copy' ? visit.copyCost : card && isCurse(card) ? visit.curseCost : visit.meltCost;
	return (
		<Screen name={t(`ui.${work}`)} place={place} onBack={onBack}>
			<Top title={t(`ui.${work}`)} onBack={onBack}>
				<Coin name="ember" value={embers} />
			</Top>
			<div className={css.bench}>
				<CardRows cards={owned.filter((one) => open.has(one))} picked={card} onPick={setCard} />
			</div>
			<div className={css.foot}>
				<Button
					tone="hot"
					big
					wide
					main
					cost={cost}
					disabled={!card || embers < cost}
					onClick={() => card && onStrike(card)}
				>
					{t(`ui.${work}`)}
				</Button>
			</div>
		</Screen>
	);
}
