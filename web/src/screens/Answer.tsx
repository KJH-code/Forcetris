import type { CSSProperties } from 'react';
import { useDare } from '../app/dare';
import { placeOf } from '../app/route';
import type { ResultState } from '../core/types';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { fit } from '../ui/fit';
import { Likeness } from '../ui/Likeness';
import { Screen } from '../ui/Screen';
import { Share } from '../ui/Share';
import css from './Answer.module.css';
import { featOf, markText } from './feat';
import type { ScreenProps } from './types';

// How a challenge was answered: the two marks, one over the other, and by how
// much. Nothing was earned or lost, so nothing else is on the page.
export function Answer({ state, send, go, result, dared }: ScreenProps & { result: ResultState; dared: NonNullable<ResultState['dared']> }) {
	const t = useT();
	const from = useDare((own) => own.from) || t('ui.dare.nobody');
	const { dare } = state;
	const { by, mine, theirs, beat } = dared;
	// A fight not won has no time to show for it.
	const fell = by === 'time' && !result.won;
	const what = t(featOf({ ...result, kind: dare?.kind, goal: dare?.goal }));
	const gap = Math.abs(mine - theirs);
	const even = !fell && !beat && markText(by, mine) === markText(by, theirs);
	const title = t(beat ? 'ui.dare.won' : even ? 'ui.dare.even' : 'ui.dare.lost');
	const rows = [
		{ who: t('ui.dare.mine'), mark: fell ? t('ui.dare.fell') : markText(by, mine), best: beat },
		{ who: from, mark: markText(by, theirs), best: !beat },
	];

	function home() {
		send({ cmd: 'leave_room', from: 'result' });
		send({ cmd: 'dare_drop' });
		go('home');
	}
	function again() {
		send({ cmd: 'retry', from: 'result' });
		go('battle');
	}
	return (
		<Screen name={t('ui.result')} place={placeOf('result', state)} className={cx(css.answer, beat ? css.win : css.loss)}>
			<div className={css.slab}>
				{result.mode === 'road' && dare?.goal === 'fight' ? (
					<Likeness foe={result.stage} pose={beat ? 'stunned' : 'idle'} heat={beat ? 0 : 0.6} hurt={beat ? 1 : 0} className={css.foe} />
				) : (
					<Icon name={result.mode === 'road' ? (dare?.goal ?? 'dig') : result.mode} className={css.foe} />
				)}
				<p className={css.what}>{what}</p>
				<h1 className={css.title} style={fit(title.replace(/ /g, '_'))}>{title}</h1>
				<ol className={css.marks}>
					{rows.map(({ who, mark, best }, at) => (
						<li key={at} data-best={best} style={{ '--digits': Math.max(4, mark.length) } as CSSProperties}>
							<bdi>{who}</bdi>
							<strong>{mark}</strong>
							{at === 0 && !fell && !even && (
								<b className={css.gap}>
									{(by === 'time') === beat ? '−' : '+'}
									{by === 'time' ? gap.toFixed(2) : markText(by, gap)}
								</b>
							)}
						</li>
					))}
				</ol>
			</div>
			<div className={css.foot}>
				<Button tone="cold" className={css.other} onClick={home}>
					{t('ui.home')}
				</Button>
				{beat && result.code ? (
					<>
						<Button tone="cold" className={cx(css.other, css.again)} onClick={again}>
							{t('ui.retry')}
						</Button>
						<Share
							code={result.code}
							line={t(`ui.dare.line.${by}`, { what, mark: markText(by, mine) })}
							label={t('ui.dare.back')}
							tone="white"
							main
							className={cx(css.next, css.back)}
						/>
					</>
				) : (
					<Button tone="hot" big main className={css.next} onClick={again}>
						{t('ui.retry')}
					</Button>
				)}
			</div>
		</Screen>
	);
}
