import { type CSSProperties, type FormEvent, useState } from 'react';
import { placeOf } from '../app/route';
import type { Goal, ResultState } from '../core/types';
import { FoeArt } from '../foes/FoeArt';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Button } from '../ui/Button';
import { Plate } from '../ui/Cast';
import { cx } from '../ui/cx';
import { fit } from '../ui/fit';
import { clock, grouped } from '../ui/format';
import { Mark } from '../ui/Mark';
import { Screen } from '../ui/Screen';
import { Share } from '../ui/Share';
import { TakeLog } from '../ui/TakeLog';
import { Answer } from './Answer';
import { featOf, markText } from './feat';
import css from './Result.module.css';
import type { ScreenName, ScreenProps } from './types';

// What each star was for. The rules differ by what the room asked.
function reasons(goal: Goal | '' | undefined): string[] {
	if (goal === 'survive') return ['ui.star.held', 'ui.star.lines', 'ui.star.double'];
	if (goal === 'dig') return ['ui.star.dug', 'ui.star.par', 'ui.star.swift'];
	return ['ui.star.won', 'ui.star.par', 'ui.star.unhurt'];
}

// The one number worth shouting.
function headline(result: ResultState): { key: string; value: string } {
	if (result.duel) return { key: 'ui.rounds', value: `${result.duel.won}:${result.duel.lost}` };
	if (result.mode !== 'road') return { key: 'ui.score', value: grouped(result.score) };
	if (result.bestHit > 0) return { key: 'ui.bestHit', value: grouped(result.bestHit) };
	return { key: 'ui.lines', value: grouped(result.lines) };
}

function figures(result: ResultState, but: string[] = []): [string, string][] {
	const road = result.mode === 'road';
	const all: [string, string, boolean][] = [
		['ui.time', clock(result.seconds), true],
		['ui.damage', grouped(result.damage), road && result.damage > 0],
		['ui.breaks', String(result.breaks), road && result.damage > 0],
		['ui.lines', grouped(result.lines), result.bestHit > 0 || !road],
		['ui.combo', String(result.maxCombo), true],
		['ui.pps', result.pps.toFixed(2), true],
		['ui.apm', result.apm.toFixed(1), !road],
		['ui.finesse', `${Math.round(result.finesse)}%`, !road],
	];
	return all
		.filter(([key, , shown]) => shown && !but.includes(key))
		.slice(0, result.curse ? 3 : 6)
		.map(([key, value]) => [key, value]);
}

export function Result(props: ScreenProps) {
	const { state, send, go } = props;
	const t = useT();
	const { result } = state;
	if (result?.dared) return <Answer {...props} result={result} dared={result.dared} />;
	if (!result) return <Screen name={t('ui.result')}>{null}</Screen>;

	const road = result.mode === 'road';
	const node = state.run?.map.find((one) => one.stage === result.stage);
	const goal = state.room?.goal ?? node?.goal;
	const hand = !!state.draft || !!state.run?.owed;
	// Rooms with nobody in them.
	const quiet = goal === 'dig' || goal === 'survive' ? goal : null;
	const hero = headline(result);
	const { verdict } = result;
	const { vault } = result;
	const starred = road && result.won && !vault;
	// A quick game that is only ever played for its score was not lost.
	// And nobody loses to a vault: at worst it stays shut.
	const hot = vault ? vault.layers > 0 : result.won || (!road && !result.duel);

	function leave(to: ScreenName) {
		send({ cmd: 'leave_room', from: 'result' });
		go(to);
	}
	function retry() {
		send({ cmd: 'retry', from: 'result' });
		go('battle');
	}

	// Worth telling somebody about, a boss above all.
	const by = road ? 'time' : 'score';
	const boast = {
		what: t(featOf({ ...result, kind: state.room?.kind ?? node?.kind, goal })),
		mark: markText(by, road ? result.seconds : result.score),
	};
	const proud = result.runWon || (!!state.room && state.room.role !== 'room');
	// Where something came to an end: a death, a boss, a game played for its score.
	const ended = !result.won || result.runOver || !road || state.room?.role === 'boss';

	const next = result.runOver
		? { label: 'ui.again', act: () => leave('map'), other: 'ui.home', aside: () => leave('home') }
		: !road
			? result.canRetry
				? { label: 'ui.retry', act: retry, other: 'ui.quick', aside: () => leave('quick') }
				: { label: 'ui.quick', act: () => leave('quick') }
			: result.won || vault
				? hand
					? { label: 'ui.takeCard', act: () => leave('draft') }
					: { label: 'ui.toMap', act: () => leave('map') }
				: result.canRetry
					? { label: 'ui.retry', act: retry, other: 'ui.toMap', aside: () => leave('map') }
					: { label: 'ui.toMap', act: () => leave('map') };

	const title = vault
		? `ui.vault.${Math.min(3, Math.max(0, vault.layers))}`
		: result.runOver
			? result.runWon
				? 'ui.runWon'
				: 'ui.runLost'
			: !road && !result.duel
				? 'ui.done'
				: result.won
					? 'ui.won'
					: 'ui.lost';

	return (
		<Screen name={t('ui.result')} place={placeOf('result', state)} className={cx(css.result, hot ? css.win : css.loss, vault && css.hoard, result.curse && css.cursed)}>
			<div className={cx(css.slab, verdict && css.graded)}>
				{road && !result.won && !vault && (quiet ? (
					<Icon name={quiet} className={css.foe} />
				) : (
					// Still standing, and looking at you.
					<FoeArt foe={result.stage} pose="idle" heat={0.6} hurt={0} className={css.foe} />
				))}
				<p className={css.where}>
					{road ? t(`stage.${result.stage}.name`) : t(`ui.mode.${result.mode}`)}
				</p>
				<h1 className={css.title} style={fit(t(title))}>{t(title)}</h1>
				{verdict && (
					<div className={css.grade} role="img" aria-label={`${t('ui.grade')} ${verdict.grade}`}>
						{verdict.grade}
					</div>
				)}
				{vault ? (
					<Haul {...vault} embers={result.embers} />
				) : (
					<div className={css.hero}>
						<strong style={{ '--digits': hero.value.length } as CSSProperties}>{hero.value}</strong>
						<span>{t(hero.key)}</span>
					</div>
				)}
				{starred && (
					<ul className={css.stars}>
						{reasons(goal).map((reason, at) => (
							<li
								key={reason}
								className={result.starMarks[at] ? css.struck : css.missed}
								style={{ '--at': at } as CSSProperties}
							>
								<Mark name="star" />
								<span>{t(reason)}</span>
							</li>
						))}
					</ul>
				)}
			</div>
			<div className={cx(css.rest, result.code && css.telling)}>
				{result.place >= 0 && <Signature place={result.place} send={send} />}
				{result.curse && (
					<Plate tone="cold" className={css.curse}>
						<Icon name={result.curse} size={44} />
						<span>
							<small>{t('ui.curse')}</small>
							<strong>{t(`card.${result.curse}.name`)}</strong>
							<span>{t(`card.${result.curse}.text`)}</span>
						</span>
					</Plate>
				)}
				<dl className={css.figures}>
					{(verdict
						? ([
								['ui.climbed', t('ui.rows', { n: verdict.rows })],
								['ui.time', clock(verdict.seconds)],
								['ui.deaths', String(verdict.deaths)],
							] as [string, string][])
						: figures(result, vault ? ['ui.breaks'] : [])
					).map(([key, value]) => (
						<div key={key}>
							<dt>{t(key)}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
				<div className={css.gains}>
					{result.blaze && <Turn {...result.blaze} />}
					{(result.slag > 0 || (result.embers > 0 && !vault)) && (
						<p className={css.spoils}>
							{result.embers > 0 && !vault && (
								<span aria-label={t('ui.embers')}>
									<Icon name="ember" size="1em" />+{grouped(result.embers)}
								</span>
							)}
							{result.slag > 0 && (
								<span aria-label={t('ui.slag')}>
									<Icon name="slag" size="1em" />+{grouped(result.slag)}
								</span>
							)}
						</p>
					)}
				</div>
				{result.code && (
					<Share
						code={result.code}
						line={t(`ui.dare.line.${by}`, boast)}
						label={t('ui.dare')}
						tone={proud ? 'straw' : 'cold'}
						className={cx(css.dare, proud && css.proud)}
					/>
				)}
				{ended && <TakeLog className={css.log} />}
			</div>
			<div className={css.foot}>
				{next.aside && (
					<Button tone="cold" className={css.other} onClick={next.aside}>
						{t(next.other)}
					</Button>
				)}
				<Button
					tone={hot ? 'white' : 'hot'}
					big
					main
					className={css.next}
					onClick={next.act}
				>
					{t(next.label)}
				</Button>
			</div>
		</Screen>
	);
}

// What came off a vault, layer by layer; what did not is still shut.
function Haul({ layers, oil, embers }: { layers: number; oil: string; embers: number }) {
	const t = useT();
	const loot = [
		{ icon: 'ember', text: `+${grouped(embers)}` },
		{ icon: 'card', text: t('ui.vault.card') },
		// Nobody carries three oils: the last layer pays the first one over again.
		oil ? { icon: oil, text: t(`oil.${oil}.name`) } : { icon: 'ember', text: t('ui.vault.twice') },
	];
	return (
		<ul className={css.haul} aria-label={`${layers}/${loot.length} ${t('ui.layers')}`}>
			{loot.map(({ icon, text }, at) => (
				<li key={at} data-open={at < layers} style={{ '--at': at } as CSSProperties}>
					{at < layers ? <Icon name={icon} size="100%" /> : <Mark name="lock" />}
					{at < layers && <span>{text}</span>}
				</li>
			))}
		</ul>
	);
}

// How the room moved the fire. Up, it leaps; down, it only settles.
function Turn({ from, to }: { from: number; to: number }) {
	const t = useT();
	if (!(from >= 0 && to >= 0)) return null;
	const by = to - from;
	const word = by > 1 ? 'ui.blaze.leap' : by > 0 ? 'ui.blaze.up' : by < 0 ? 'ui.blaze.down' : '';
	return (
		<p
			className={cx(css.turn, by > 0 && css.up, by > 1 && css.leap, by < 0 && css.down)}
			role="img"
			aria-label={`${t('ui.blaze')} ${from} → ${to}`}
		>
			<Icon name="blaze" size="1em" />
			<span className={css.wheel}>
				{by !== 0 && <b>{from}</b>}
				<b>{to}</b>
			</span>
			{word && <span className={css.word}>{t(word)}</span>}
		</p>
	);
}

function Signature({ place, send }: { place: number; send: ScreenProps['send'] }) {
	const t = useT();
	const [name, setName] = useState('');
	const [signed, setSigned] = useState(false);
	function sign(event: FormEvent) {
		event.preventDefault();
		if (!name.trim() || signed) return;
		send({ cmd: 'name_score', name: name.trim() });
		setSigned(true);
	}
	return (
		<form className={css.sign} onSubmit={sign}>
			<b>{t('ui.place', { n: place + 1 })}</b>
			<input
				aria-label={t('ui.name')}
				placeholder={t('ui.name')}
				value={name}
				maxLength={8}
				disabled={signed}
				autoCapitalize="characters"
				autoComplete="off"
				spellCheck={false}
				// The table on disk holds eight ASCII bytes and nothing else.
				onChange={(event) =>
					setName(
						event.target.value
							.replace(/[^\x20-\x7e]/g, '')
							.toUpperCase()
							.slice(0, 8),
					)
				}
			/>
			<Button type="submit" tone="hot" disabled={signed || !name.trim()} aria-label={t('ui.sign')}>
				<Mark name="check" />
			</Button>
		</form>
	);
}
