import type { Place } from '../core/types';

// Each song file is a ring with this much of itself repeated at either end.
// Codecs pad the front of a file by amounts of their own; looped this far
// inside it, a few milliseconds either way are still the same ring.
export const LEAD = 0.25;
// Seconds round each ring, as scripts/build-music.py prints them.
export const LOOPS = { 1: 91.44, 2: 93.324, 3: 97.216 } as const;
// The files' own rate. Decoded at the phone's 48000 they would only be half
// as large again in memory: a song and its boss are 36 MB as it is.
const RATE = 32000;
const FADE = 0.45; // Seconds, as a time constant: gone in about four of them.
const GONE = 2.5;

type Own = keyof typeof LOOPS;
interface Strand {
	source: AudioBufferSourceNode;
	level: GainNode;
}
interface Song {
	place: Own;
	from: number; // On the context's clock: when the top of the ring was played.
	base: Strand;
	boss: Strand | null;
}

// Whichever song belongs here. Place 0 has the long recording, streamed; the
// chapters have rings of their own, fetched the first time one is wanted, and
// until it is here the last song goes on.
export class Band {
	private readonly stream = new Audio();
	private readonly streamed: GainNode;
	private song: Song | null = null;
	private place: Place = 0;
	private boss = 0;
	private loud = false;
	private asleep = false;
	private streaming = false;
	private resting: ReturnType<typeof setTimeout> | undefined;
	private readonly coming = new Set<string>();
	private readonly missing = new Map<string, 'lost' | 'unreadable'>(); // Would not come.

	constructor(
		private readonly context: AudioContext,
		private readonly out: AudioNode,
		private readonly urlOf: (name: string) => string | undefined,
	) {
		// Streamed, not decoded: five minutes of samples is sixty megabytes.
		this.stream.loop = true;
		this.stream.preload = 'none';
		this.stream.src = urlOf('music') ?? '';
		this.streamed = context.createGain();
		context.createMediaElementSource(this.stream).connect(this.streamed).connect(out);
	}

	// `boss`: how far forward its layer stands, 0 for none.
	play(place: Place, boss: number, loud: boolean): void {
		this.place = place;
		this.boss = boss;
		this.loud = loud;
		this.tune();
	}

	// The line may be back by now. A browser that could not read a song will
	// not have learnt to.
	retry(): void {
		for (const [name, why] of this.missing) if (why === 'lost') this.missing.delete(name);
	}

	sleep(on: boolean): void {
		this.asleep = on;
		if (on) this.stream.pause();
		else this.tune();
	}

	private tune(): void {
		const { place, boss, song } = this;
		if (!this.loud) {
			// Nothing is played to nobody, and nothing is fetched for it.
			this.drop();
			this.rest();
			this.stream.pause();
			return;
		}
		if (!place) {
			this.drop();
			this.flow();
		} else if (song?.place !== place) {
			if (!song) this.flow();
			void this.fetch(`song${place}`, (buffer) => this.begin(place, buffer));
		} else if (!boss) {
			if (song.boss) this.fade(song.boss);
			song.boss = null;
		} else if (song.boss) {
			song.boss.level.gain.setTargetAtTime(boss, this.context.currentTime, FADE);
		} else {
			void this.fetch(`song${place}_boss`, (buffer) => this.join(place, buffer));
		}
	}

	private async fetch(name: string, ready: (buffer: AudioBuffer) => void): Promise<void> {
		if (this.coming.has(name) || this.missing.has(name)) return;
		this.coming.add(name);
		let buffer: AudioBuffer | null = null;
		let why: 'lost' | 'unreadable' = 'lost';
		try {
			const answer = await fetch(this.urlOf(name)!);
			if (!answer.ok) throw new Error(name);
			const bytes = await answer.arrayBuffer();
			why = 'unreadable';
			buffer = await this.decoder().decodeAudioData(bytes);
		} catch {
			// The song that is on goes on. Every key pressed comes by here, so
			// it is not sent for again before `retry`.
			this.missing.set(name, why);
		}
		this.coming.delete(name);
		if (buffer) ready(buffer);
	}

	private decoder(): BaseAudioContext {
		try {
			return new OfflineAudioContext(1, 1, RATE);
		} catch {
			return this.context;
		}
	}

	private begin(place: Own, buffer: AudioBuffer): void {
		// The player may have walked on while it was on its way.
		if (!this.loud || this.place !== place || this.song?.place === place) return;
		this.drop();
		this.rest();
		const from = this.context.currentTime + 0.05;
		this.song = { place, from, base: this.strand(place, buffer, from, 0, 1), boss: null };
		this.tune();
	}

	private join(place: Own, buffer: AudioBuffer): void {
		const { song } = this;
		if (!this.loud || !this.boss || song?.place !== place || song.boss) return;
		// Two sources on one clock do not drift apart, so it is enough that
		// this one starts where the other will be by then.
		const at = Math.max(song.from, this.context.currentTime + 0.05);
		song.boss = this.strand(place, buffer, at, (at - song.from) % LOOPS[place], this.boss);
	}

	private strand(place: Own, buffer: AudioBuffer, at: number, into: number, gain: number): Strand {
		const source = this.context.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.loopStart = LEAD;
		source.loopEnd = LEAD + LOOPS[place];
		const level = this.context.createGain();
		level.gain.value = 0;
		level.gain.setTargetAtTime(gain, at, FADE);
		source.connect(level).connect(this.out);
		source.start(at, LEAD + into);
		return { source, level };
	}

	private fade({ source, level }: Strand): void {
		const now = this.context.currentTime;
		level.gain.cancelScheduledValues(now);
		level.gain.setTargetAtTime(0, now, FADE);
		source.onended = () => {
			source.disconnect();
			level.disconnect();
		};
		source.stop(now + GONE);
	}

	private drop(): void {
		if (!this.song) return;
		this.fade(this.song.base);
		if (this.song.boss) this.fade(this.song.boss);
		this.song = null;
	}

	private flow(): void {
		if (!this.streaming) {
			clearTimeout(this.resting);
			this.streaming = true;
			this.streamed.gain.setTargetAtTime(1, this.context.currentTime, FADE);
		}
		// Asked every time: a phone may have stopped it for a call.
		if (!this.asleep && this.stream.paused) void this.stream.play().catch(() => {});
	}

	private rest(): void {
		if (!this.streaming) return;
		this.streaming = false;
		this.streamed.gain.setTargetAtTime(0, this.context.currentTime, FADE);
		this.resting = setTimeout(() => this.stream.pause(), GONE * 1000);
	}
}
