import { useEffect, useState } from 'react';
import { casting, drawn } from '../foes/cast';
import { FoeArt, type FoePose } from '../foes/FoeArt';
import { useLang, useT, ko } from '../i18n';
import { Icon, iconNames } from '../icons/Icon';

const POSES: FoePose[] = ['idle', 'windup', 'attack', 'hit', 'stunned', 'down'];
const PACKS = ['c2r1', 'c3r1'];
const STAGES = Object.keys(ko).flatMap((key) => /^stage\.(\w+)\.name$/.exec(key)?.[1] ?? []);
const FOES = [...new Set([...STAGES.filter(drawn), 'vault'])];
const CARDS = Object.keys(ko).flatMap((key) => /^card\.(\w+)\.name$/.exec(key)?.[1] ?? []);

const wrap = { display: 'flex', flexWrap: 'wrap', gap: 'var(--s-3)', padding: 'var(--s-3)' } as const;

// ?lab=foes&show=line|big|poses|phases|icons|cards&at=c1s1, &crowned
export default function FoesLab() {
	const t = useT();
	const { lang, setLang } = useLang();
	const query = new URLSearchParams(location.search);
	const [show, setShow] = useState(query.get('show') ?? 'line');
	const [at, setAt] = useState(query.get('at') ?? 'c1s1');
	const [pose, setPose] = useState<FoePose>('idle');
	const [heat, setHeat] = useState(0);
	const [hurt, setHurt] = useState(0);
	const [phase, setPhase] = useState(Number(query.get('phase') ?? 0));
	const [crowned, setCrowned] = useState(query.has('crowned'));

	useEffect(() => {
		if (pose !== 'windup') return;
		const id = setInterval(() => setHeat((h) => (h >= 1 ? 0 : h + 0.02)), 40);
		return () => clearInterval(id);
	}, [pose]);

	const art = (foe: string, size: number, index = 0) => (
		<figure key={`${foe}.${index}`} style={{ margin: 0, width: size }} onClick={() => setAt(foe)}>
			<div style={{ width: size, height: size }}>
				<FoeArt foe={foe} index={index} pose={pose} heat={heat} hurt={hurt} phase={phase} crowned={crowned} />
			</div>
			<figcaption style={{ fontSize: 'var(--t-small)', textAlign: 'center' }}>
				{t(`foe.${foe}.name`)}
				<br />
				<small>{t(`foe.${foe}.tip`)}</small>
			</figcaption>
		</figure>
	);
	const all = (size: number) =>
		FOES.flatMap((foe) => (PACKS.includes(foe) ? [0, 1, 2] : [0]).map((index) => art(foe, size, index)));

	return (
		<main style={{ height: '100%', overflow: 'auto' }}>
			<nav style={wrap}>
				{['line', 'big', 'poses', 'phases', 'icons', 'cards'].map((name) => (
					<button key={name} onClick={() => setShow(name)} style={{ color: show === name ? 'var(--straw)' : undefined }}>
						{name}
					</button>
				))}
				|
				{POSES.map((name) => (
					<button key={name} onClick={() => setPose(name)} style={{ color: pose === name ? 'var(--straw)' : undefined }}>
						{name}
					</button>
				))}
				<label>
					heat <input type="range" min="0" max="1" step="0.01" value={heat} onChange={(e) => setHeat(+e.target.value)} />
				</label>
				<label>
					hurt <input type="range" min="0" max="1" step="0.01" value={hurt} onChange={(e) => setHurt(+e.target.value)} />
				</label>
				<button onClick={() => setPhase((phase + 1) % 3)}>phase {phase}</button>
				<button onClick={() => setCrowned(!crowned)}>{crowned ? 'crowned' : 'bare'}</button>
				<button onClick={() => setLang(lang === 'ko' ? 'en' : 'ko')}>{lang}</button>
			</nav>
			{show === 'line' && <section style={wrap}>{all(90)}</section>}
			{show === 'big' && <section style={wrap}>{all(320)}</section>}
			{show === 'poses' && (
				<section style={wrap}>
					{POSES.map((name) => (
						<figure key={name} style={{ margin: 0, width: 230 }}>
							<div style={{ width: 230, height: 230 }}>
								<FoeArt foe={at} pose={name} heat={name === 'windup' ? 1 : 0} hurt={name === 'hit' ? 0.5 : 0} crowned={crowned} phase={phase} />
							</div>
							<figcaption>{name}</figcaption>
						</figure>
					))}
				</section>
			)}
			{show === 'phases' && (
				<section style={wrap}>
					{FOES.filter((foe) => /[bm]\d$|c1s8|c2s8|c3s9|vault/.test(foe)).flatMap((foe) =>
						[0, 1, 2].map((n) => (
							<div key={foe + n} data-tint={casting(foe).tint} style={{ width: 200, height: 200 }}>
								<FoeArt foe={foe} pose="idle" heat={0} hurt={n * 0.35} phase={n} crowned={crowned} />
							</div>
						)),
					)}
				</section>
			)}
			{show === 'icons' && (
				<section style={wrap}>
					{iconNames.map((name) => (
						<figure key={name} style={{ margin: 0, width: 104, textAlign: 'center' }}>
							<Icon name={name} size={64} /> <Icon name={name} size={24} />
							<figcaption style={{ fontSize: 'var(--t-small)' }}>{name}</figcaption>
						</figure>
					))}
				</section>
			)}
			{show === 'cards' && (
				<section style={wrap}>
					{CARDS.map((id) => (
						<article key={id} style={{ width: 230, padding: 'var(--s-3)', background: 'var(--soot-700)' }}>
							<Icon name={id} size={40} />
							<h3 style={{ fontFamily: 'var(--display)', fontWeight: 400 }}>{t(`card.${id}.name`)}</h3>
							<p>{t(`card.${id}.text`)}</p>
						</article>
					))}
				</section>
			)}
		</main>
	);
}
