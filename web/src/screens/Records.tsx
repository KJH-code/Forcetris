import { useEffect, useState } from 'react';
import type { RecordsState } from '../core/types';
import { useT } from '../i18n';
import { Press } from '../ui/Cast';
import { cx } from '../ui/cx';
import { clock, grouped } from '../ui/format';
import { Screen, Top } from '../ui/Screen';
import { modeKey, TABLES } from './modes';
import css from './Records.module.css';
import type { ScreenProps } from './types';

export function Records({ state, send, go }: ScreenProps) {
	const t = useT();
	const [mode, setMode] = useState<keyof RecordsState['tables']>('sprint');
	const back = () => go('home');
	const { records } = state;

	useEffect(() => send({ cmd: 'records' }), []);

	const table = (records?.tables[mode] ?? []).filter((row) => row.score > 0).slice(0, 10);
	const totals = records?.totals;

	return (
		<Screen name={t('ui.records')} onBack={back} className={css.records}>
			<Top title={t('ui.records')} onBack={back} />
			<div className={css.body}>
				<dl className={css.totals}>
					{(
						[
							['ui.lines', totals?.lines],
							['ui.games', totals?.games],
							['ui.hours', totals && Math.floor(totals.seconds / 3600)],
						] as const
					).map(([key, value]) => (
						<div key={key}>
							<dd>{value === undefined ? '–' : grouped(value)}</dd>
							<dt>{t(key)}</dt>
						</div>
					))}
				</dl>
				<div className={css.frame}>
					<section className={css.board}>
						<div className={css.tabs} role="tablist">
							{TABLES.map((one) => (
								<Press
									key={one}
									role="tab"
									aria-selected={one === mode}
									tone={one === mode ? 'black' : 'hot'}
									className={css.tab}
									onClick={() => setMode(one)}
								>
									{t(`ui.mode.${one}`)}
								</Press>
							))}
						</div>
						{table.length ? (
							<ol key={mode}>
								{table.map((row, at) => (
									<li key={at} className={cx(at === 0 && css.first)}>
										<i>{at + 1}</i>
										<span>{row.name.trim() || '—'}</span>
										<b>{grouped(row.score)}</b>
									</li>
								))}
							</ol>
						) : (
							<p className={css.none}>{t('ui.none')}</p>
						)}
					</section>
				</div>
				<section className={css.recent}>
					<h2>{t('ui.recent')}</h2>
					<ul>
						{records?.recent.map((game, at) => {
							const key = modeKey(game.mode);
							return (
								<li key={at}>
									<span>{key ? t(key) : game.mode}</span>
									<small>
										{clock(game.seconds)} · {game.pps.toFixed(2)} PPS
									</small>
									<b className={cx(game.won === 1 && css.won)}>
										{game.won < 0 ? grouped(game.score) : t(game.won ? 'ui.win' : 'ui.loss')}
									</b>
								</li>
							);
						})}
					</ul>
				</section>
			</div>
		</Screen>
	);
}
