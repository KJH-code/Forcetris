import { type ReactNode, useState } from 'react';
import type { QuickMode } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button } from '../ui/Button';
import { Press, type Tone } from '../ui/Cast';
import { Choice, Toggle } from '../ui/Control';
import { cx } from '../ui/cx';
import { grouped } from '../ui/format';
import { Mark } from '../ui/Mark';
import { Stars } from '../ui/Meter';
import { Screen, Top } from '../ui/Screen';
import css from './Quick.module.css';
import type { ScreenProps } from './types';

// The bot's ladder, in the core's order: `rank` is an index into it.
export const RANKS = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'U', 'X'];

export function Quick({ state, send, go }: ScreenProps) {
	const t = useT();
	const [duel, setDuel] = useState(false);
	const [rising, setRising] = useState(false);
	const [bunker, setBunker] = useState(false);

	function play(mode: QuickMode) {
		send({ cmd: 'quick', mode });
		go('battle');
	}

	if (duel)
		return (
			<Duel
				ladder={state.ladder}
				onBack={() => setDuel(false)}
				onFight={(rank, firstTo) => {
					send({ cmd: 'quick', mode: 'duel', rank, firstTo });
					go('battle');
				}}
			/>
		);

	const { daily } = state;
	return (
		<Screen name={t('ui.quick')} onBack={() => go('home')} className={css.quick}>
			<Top title={t('ui.quick')} onBack={() => go('home')} />
			<div className={css.yard}>
				<Press
					tone={daily.done ? 'cold' : 'white'}
					corner="br"
					data-main
					disabled={daily.done} // One attempt a day.
					className={css.daily}
					onClick={() => play('daily')}
				>
					<strong>{t('ui.mode.daily')}</strong>
					<span className={css.dailyScore}>
						{daily.done ? grouped(daily.score) : t('ui.today')}
					</span>
					{daily.streak > 0 && (
						<span className={css.streak}>
							<b>{daily.streak}</b>
							{t('ui.streak')}
						</span>
					)}
				</Press>
				<Tile mode="sprint" tone="hot" onPlay={() => play('sprint')} />
				<Tile
					mode={rising ? 'rising' : 'endless'}
					tone="ember"
					corner="bl"
					onPlay={() => play(rising ? 'rising' : 'endless')}
				>
					<Toggle label={t('ui.rising')} on={rising} onChange={setRising} />
				</Tile>
				<Tile
					mode={bunker ? 'bunker' : 'dig'}
					tone="cold"
					onPlay={() => play(bunker ? 'bunker' : 'dig')}
				>
					<Toggle label={t('ui.bunker')} on={bunker} onChange={setBunker} />
				</Tile>
				<Tile mode="duel" tone="ember" className={css.blood} onPlay={() => setDuel(true)} />
			</div>
		</Screen>
	);
}

function Tile({
	mode,
	tone,
	corner = 'tr',
	className,
	children,
	onPlay,
}: {
	mode: QuickMode;
	tone: Tone;
	corner?: 'tr' | 'bl';
	className?: string;
	children?: ReactNode;
	onPlay(): void;
}) {
	const t = useT();
	return (
		<div className={css.tile}>
			<Press tone={tone} corner={corner} className={cx(css.face, className)} onClick={onPlay}>
				<span className={css.art}>
					<Icon name={mode} size="100%" />
				</span>
				<strong>{t(`ui.mode.${mode}`)}</strong>
			</Press>
			{children}
		</div>
	);
}

function Duel({
	ladder,
	onBack,
	onFight,
}: {
	ladder: Record<string, number>;
	onBack(): void;
	onFight(rank: number, firstTo: number): void;
}) {
	const t = useT();
	// The first rung not yet beaten is the one worth standing on.
	const next = RANKS.findIndex((name) => !ladder[name]);
	const [rank, setRank] = useState(next < 0 ? RANKS.length - 1 : next);
	const [firstTo, setFirstTo] = useState(1);
	const name = RANKS[rank]!;
	return (
		<Screen name={t('ui.mode.duel')} onBack={onBack} className={css.duel}>
			<Top title={t('ui.mode.duel')} onBack={onBack} />
			<div className={css.foe} key={name}>
				<b className={cx(name.length > 1 && css.pair)}>{name}</b>
				<span>
					{t(`rank.${name}`)}
					<Stars value={ladder[name] ?? 0} />
				</span>
			</div>
			<div className={css.terms}>
				<Choice<number>
					label={t('ui.rank')}
					value={rank}
					options={RANKS.map((label, value) => ({ label, value }))}
					onPick={setRank}
					wrap
				/>
				<Choice<number>
					label={t('ui.firstTo')}
					value={firstTo}
					options={[1, 2, 3].map((value) => ({ value, label: `FT${value}` }))}
					onPick={setFirstTo}
				/>
				<Button
					tone="white"
					big
					wide
					main
					className={css.fight}
					icon={<Mark name="cross" />}
					onClick={() => onFight(rank, firstTo)}
				>
					{t('ui.fight')}
				</Button>
			</div>
		</Screen>
	);
}
