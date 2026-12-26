import { useEffect, useState } from 'react';
import {
	ACTIONS,
	type Action,
	DEFAULT_KEYS,
	isFlat,
	LIMITS,
	PRESETS,
	type Preset,
	presetOf,
	rebind,
	useSettings,
} from '../app/settings';
import { pickStage, type StageName } from '../battle/stagecraft';
import type { Handling } from '../core/types';
import { type Lang, useLang, useT } from '../i18n';
import { codeOf } from '../input/codes';
import { useKeyboard } from '../input/hands';
import { Button } from '../ui/Button';
import { Press } from '../ui/Cast';
import { Choice, Dial, Toggle } from '../ui/Control';
import { cx } from '../ui/cx';
import { keyLabel } from '../ui/keyLabel';
import { Mark } from '../ui/Mark';
import { Screen, Top } from '../ui/Screen';
import { Sure } from '../ui/Sure';
import { TakeLog } from '../ui/TakeLog';
import css from './Settings.module.css';
import type { ScreenProps } from './types';

const dials = ['das', 'arr', 'dcd', 'sdf'] as const;

export function Settings({ send, go }: ScreenProps) {
	const t = useT();
	const { lang, setLang } = useLang();
	const own = useSettings();
	const [fine, setFine] = useState(false);
	const keyboard = useKeyboard();
	const back = () => go('home');

	function handle(handling: Handling) {
		own.set({ handling });
		send({ cmd: 'handling', handling: useSettings.getState().handling });
	}

	return (
		<Screen name={t('ui.settings')} onBack={back} className={css.settings}>
			<Top title={t('ui.settings')} onBack={back} />
			<div className={css.groups}>
				<section className={css.feel}>
					<h2>{t('ui.feel')}</h2>
					<Choice<Preset>
						label={t('ui.feel')}
						value={presetOf(own.handling)}
						options={(Object.keys(PRESETS) as Preset[]).map((value) => ({
							value,
							label: t(`ui.preset.${value}`),
						}))}
						onPick={(preset) => handle(PRESETS[preset])}
					/>
					<Press className={css.unfold} aria-expanded={fine} onClick={() => setFine(!fine)}>
						{t('ui.fine')}
						<Mark name="down" className={cx(fine && css.up)} />
					</Press>
					{fine &&
						dials.map((field) => (
							<Dial
								key={field}
								label={field.toUpperCase()}
								value={own.handling[field]}
								min={LIMITS[field][0]}
								max={LIMITS[field][1]}
								show={(value) => (field === 'sdf' ? (value >= 40 ? '∞' : `×${value}`) : String(value))}
								onChange={(value) => handle({ ...own.handling, [field]: value })}
							/>
						))}
				</section>
				<section className={css.sound}>
					<h2>{t('ui.sound')}</h2>
					<Dial
						label={t('ui.effectsSound')}
						value={own.sound}
						min={0}
						max={100}
						step={5}
						onChange={(sound) => own.set({ sound })}
					/>
					<Dial
						label={t('ui.music')}
						value={own.music}
						min={0}
						max={100}
						step={5}
						onChange={(music) => own.set({ music })}
					/>
				</section>
				<section className={css.sight}>
					<h2>{t('ui.sight')}</h2>
					<Choice<StageName>
						label={t('ui.view')}
						value={pickStage(own.view, isFlat())}
						options={[
							{ value: '2d', label: '2D' },
							{ value: '3d', label: '3D' },
						]}
						onPick={(view) => own.set({ view })}
					/>
					<Dial
						label={t('ui.shake')}
						value={Math.round(own.shake * 100)}
						min={0}
						max={100}
						step={10}
						onChange={(shake) => own.set({ shake: shake / 100 })}
					/>
					<Dial
						label={t('ui.effects')}
						value={Math.round(own.effects * 100)}
						min={0}
						max={100}
						step={10}
						onChange={(effects) => own.set({ effects: effects / 100 })}
					/>
					<Toggle label={t('ui.ghost')} on={own.ghost} onChange={(ghost) => own.set({ ghost })} />
				</section>
				{keyboard && <Bindings />}
				<section className={css.last}>
					<Choice<Lang>
						label={t('ui.language')}
						value={lang}
						options={[
							{ value: 'ko', label: '한국어' },
							{ value: 'en', label: 'English' },
						]}
						onPick={setLang}
					/>
					<Toggle label={t('ui.log')} on={own.log} onChange={(log) => own.set({ log })} />
					<TakeLog all />
					<Sure
						labels={[t('ui.wipe'), t('ui.wipeSure'), t('ui.wipeLast')]}
						gap={900}
						onSure={() => send({ cmd: 'wipe_save' })}
					/>
				</section>
			</div>
		</Screen>
	);
}

function Bindings() {
	const t = useT();
	const { keys, set } = useSettings();
	const [waiting, setWaiting] = useState<{ action: Action; slot: 0 | 1 } | null>(null);
	const [refused, setRefused] = useState<Action | null>(null);

	useEffect(() => {
		if (!waiting) return;
		// Ahead of the screen's own keys: the next press is an answer.
		function onKey(event: KeyboardEvent) {
			event.preventDefault();
			event.stopImmediatePropagation();
			const code = codeOf(event);
			if (!waiting || event.repeat || !code) return;
			const next = rebind(useSettings.getState().keys, waiting.action, waiting.slot, code);
			if (next) set({ keys: next });
			setRefused(next ? null : waiting.action);
			setWaiting(null);
		}
		window.addEventListener('keydown', onKey, true);
		return () => window.removeEventListener('keydown', onKey, true);
	}, [waiting, set]);

	return (
		<section className={css.keys}>
			<h2>
				{t('ui.keys')}
				<Button className={css.reset} onClick={() => set({ keys: structuredClone(DEFAULT_KEYS) })}>
					{t('ui.reset')}
				</Button>
			</h2>
			<ul>
				{ACTIONS.map((action) => (
					<li key={action} className={cx(refused === action && css.refused)}>
						<span>{t(`ui.key.${action}`)}</span>
						{([0, 1] as const).map((slot) => {
							const live = waiting?.action === action && waiting.slot === slot;
							const code = keys[action][slot];
							return (
								<Press
									key={slot}
									tone={live ? 'white' : 'black'}
									className={css.cap}
									aria-label={`${t(`ui.key.${action}`)} ${slot + 1}: ${code ? keyLabel(code) : '—'}`}
									onClick={() => {
										setRefused(null);
										setWaiting(live ? null : { action, slot });
									}}
									onBlur={() => live && setWaiting(null)}
								>
									{live ? '…' : code ? keyLabel(code) : '+'}
								</Press>
							);
						})}
					</li>
				))}
			</ul>
		</section>
	);
}
