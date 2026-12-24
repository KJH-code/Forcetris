import type { Note } from './sound';

const files = import.meta.glob<string>('./files/*.m4a', { query: '?url', import: 'default', eager: true });
const urlOf = (name: string) => files[`./files/${name}.m4a`];

// What the first seconds of a room need, ahead of the rest.
const FIRST = ['move', 'rotate', 'lock', 'drop', 'clear', 'hit', 'hold', 'combo1'];
const CLOSE = 0.03; // Seconds: the same note twice inside this is one note, louder.

// A slider in hundredths as a gain: ears are not linear, sliders are.
export const shape = (percent: number): number => (Math.min(100, Math.max(0, percent)) / 100) ** 1.6;

type Session = { audioSession?: { type: string } };

export class Voices {
	private readonly buffers = new Map<string, AudioBuffer>();
	private readonly struck = new Map<string, number>();
	private readonly effects: GainNode;
	private readonly music: GainNode;
	private readonly dip: GainNode;
	private readonly filter: BiquadFilterNode;
	private readonly band: HTMLAudioElement;
	private loud = 0;

	static open(): Voices | null {
		const Context = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Context) return null;
		try {
			return new Voices(new Context({ latencyHint: 'interactive' }));
		} catch {
			return null; // Out of audio hardware: the game plays on in silence.
		}
	}

	private constructor(private readonly context: AudioContext) {
		// A game is not a podcast: the phone's silent switch should win.
		const session = (navigator as Session).audioSession;
		if (session) session.type = 'ambient';
		const squash = context.createDynamicsCompressor();
		squash.threshold.value = -14;
		squash.ratio.value = 6;
		squash.connect(context.destination);
		this.effects = context.createGain();
		this.effects.connect(squash);
		this.dip = context.createGain();
		this.dip.connect(squash);
		this.music = context.createGain();
		this.music.gain.value = 0;
		this.music.connect(this.dip);
		this.filter = context.createBiquadFilter();
		this.filter.type = 'lowpass';
		this.filter.frequency.value = 300;
		this.filter.connect(this.music);
		// Streamed, not decoded: five minutes of samples is sixty megabytes.
		this.band = new Audio();
		this.band.loop = true;
		this.band.preload = 'none';
		this.band.src = urlOf('music') ?? '';
		context.createMediaElementSource(this.band).connect(this.filter);
		void this.fetch();
	}

	private async fetch(): Promise<void> {
		const names = Object.keys(files).map((path) => path.slice(8, -4)).filter((name) => name !== 'music');
		names.sort((a, b) => Number(FIRST.includes(b)) - Number(FIRST.includes(a)));
		const load = async (name: string) => {
			try {
				const data = await (await fetch(urlOf(name)!)).arrayBuffer();
				this.buffers.set(name, await this.context.decodeAudioData(data));
			} catch {
				// One sound missing is one sound missing.
			}
		};
		await Promise.all(names.splice(0, FIRST.length).map(load));
		while (names.length) await Promise.all(names.splice(0, 4).map(load));
	}

	resume(): void {
		if (this.context.state !== 'running') void this.context.resume().catch(() => {});
		if (this.loud > 0 && this.band.paused) void this.band.play().catch(() => {});
	}

	suspend(): void {
		this.band.pause();
		void this.context.suspend().catch(() => {});
	}

	mix({ sound, music, cutoff }: { sound: number; music: number; cutoff: number }): void {
		const now = this.context.currentTime;
		this.effects.gain.setTargetAtTime(sound, now, 0.02);
		this.music.gain.setTargetAtTime(music, now, 0.25);
		this.filter.frequency.setTargetAtTime(cutoff, now, 0.18);
		this.loud = music;
		if (music <= 0) this.band.pause();
		else if (this.context.state === 'running') this.resume();
	}

	duck(seconds: number): void {
		const { gain } = this.dip;
		const now = this.context.currentTime;
		gain.cancelScheduledValues(now);
		gain.setTargetAtTime(0.35, now, 0.015);
		gain.setTargetAtTime(1, now + seconds, 0.12);
	}

	strike({ name, gain = 1, rate = 1, after = 0 }: Note): void {
		const buffer = this.buffers.get(name);
		if (!buffer || this.context.state !== 'running') return;
		const at = this.context.currentTime + after;
		const key = `${name}${rate}`;
		if (at - (this.struck.get(key) ?? -1) < CLOSE) return;
		this.struck.set(key, at);
		const source = this.context.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.value = rate;
		const level = this.context.createGain();
		level.gain.value = gain;
		source.connect(level).connect(this.effects);
		source.start(at);
	}
}
