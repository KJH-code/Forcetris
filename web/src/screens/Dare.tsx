import { type CSSProperties, useState } from 'react';
import { useDare } from '../app/dare';
import type { DareInfo } from '../core/types';
import { FoeArt } from '../foes/FoeArt';
import { useT } from '../i18n';
import { Icon } from '../icons/Icon';
import { Blaze } from '../ui/Blaze';
import { Button } from '../ui/Button';
import { metalOf } from '../ui/CardRow';
import { Press, type Tone } from '../ui/Cast';
import { stacks } from '../ui/families';
import { Screen, Top } from '../ui/Screen';
import css from './Dare.module.css';
import { featOf, markText } from './feat';
import type { ScreenProps } from './types';

interface Piece {
	icon: string;
	word: string; // `${word}.name` and `${word}.text`.
	tone: Tone;
	count: number;
}

// Everything the answer is fought with, as it was the first time.
function kitOf({ weapon, rule, tool, tempers }: DareInfo): Piece[] {
	const kit: Piece[] = [];
	if (weapon) kit.push({ icon: weapon, word: `weapon.${weapon}`, tone: 'white', count: 1 });
	if (rule) kit.push({ icon: `rule.${rule}`, word: `rule.${rule}`, tone: 'straw', count: 1 });
	if (tool) kit.push({ icon: tool, word: `anvil.${tool}`, tone: 'cold', count: 1 });
	return kit.concat(stacks(tempers).map(({ id, count }) => ({ icon: id, word: `card.${id}`, tone: 'family', count })));
}

// Somebody's challenge, straight from a link. Whoever sees it may never have
// played: whose it is, what they beat, how well, and one button.
export function Dare({ state, send, go }: ScreenProps) {
	const t = useT();
	const from = useDare((own) => own.from) || t('ui.dare.nobody');
	const [held, setHeld] = useState(0);
	const { dare } = state;
	function leave() {
		send({ cmd: 'dare_drop' });
		go('home');
	}
	if (!dare) return <Screen name={t('ui.dare')} onBack={leave}>{null}</Screen>;

	const kit = kitOf(dare);
	const shown = kit[held];
	const mark = markText(dare.by, dare.mark);
	const empty = dare.goal === 'dig' || dare.goal === 'survive';
	return (
		<Screen name={t('ui.dare')} onBack={leave} place={dare.place} className={css.dare}>
			<Top title={<Whose line="ui.dare.title" who={from} />} onBack={leave} />
			<div className={css.slab}>
				{dare.mode !== 'road' || empty ? (
					<Icon name={dare.mode === 'road' ? dare.goal : dare.mode} className={css.foe} />
				) : (
					<FoeArt foe={dare.stage} pose="idle" heat={0.6} hurt={0} crowned={dare.kind === 'elite'} className={css.foe} />
				)}
				<p className={css.what}>
					{t(featOf(dare))}
					<Blaze value={dare.blaze} />
				</p>
				<div className={css.mark} style={{ '--digits': mark.length } as CSSProperties}>
					<span>
						<Whose line="ui.dare.mark" who={from} />
					</span>
					<strong>{mark}</strong>
					<b>{t(`ui.dare.${dare.by}`)}</b>
				</div>
			</div>
			<div className={css.foot}>
				{shown && (
					<div className={css.kit}>
						<p>{t('ui.dare.kit')}</p>
						<div className={css.pieces}>
							{kit.map(({ icon, word, tone, count }, at) => (
								<Press
									key={word}
									tone={tone}
									aria-pressed={held === at}
									aria-label={t(`${word}.name`)}
									className={css.piece}
									style={tone === 'family' ? metalOf(icon) : undefined}
									onClick={() => setHeld(at)}
								>
									<Icon name={icon} size={28} />
									{count > 1 && <small>×{count}</small>}
								</Press>
							))}
						</div>
						<p className={css.says}>
							<b>{t(`${shown.word}.name`)}</b> {t(`${shown.word}.text`)}
						</p>
					</div>
				)}
				<Button
					tone="hot"
					big
					wide
					main
					className={css.take}
					onClick={() => {
						send({ cmd: 'dare_go' });
						go('battle');
					}}
				>
					{t('ui.dare.take')}
				</Button>
			</div>
		</Screen>
	);
}

// A name somebody typed keeps to itself, whichever way it is written.
function Whose({ line, who }: { line: string; who: string }) {
	const [before, after] = useT()(line).split('{who}');
	return (
		<>
			{before}
			<bdi>{who}</bdi>
			{after}
		</>
	);
}
