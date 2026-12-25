#!/usr/bin/env python3
"""Korobeiniki, a Russian folk song, arranged and played by arithmetic.

One arrangement for each chapter, a layer to lay over it when a boss is in
the room, and the few effects sound/ has no file for. Nothing is sampled and
nothing is borrowed: every wave below starts as a sine or as seeded noise, so
the same script writes the same bytes. Only numpy.

    python3 scripts/build-music.py OUT_DIR

Everything is played on to a ring as long as the loop. What rings past the
end comes in again at the start, and every filter is a product of spectra,
which is a ring as well: there is no seam to hide.
"""
import sys
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np

SR = 32000  # What the page decodes at: memory is counted in samples.
LEAD = 0.25  # Seconds of the ring repeated at either end, for band.ts to loop inside.
LOUD = -24.0  # LUFS, by the side of music.ogg's -25.
BOSS = -27.0

# --- The tune, in sixteenths. ----------------------------------------------

A = '''E5:4 B4:2 C5:2 D5:4 C5:2 B4:2 | A4:4 A4:2 C5:2 E5:4 D5:2 C5:2
B4:6 C5:2 D5:4 E5:4 | C5:4 A4:4 A4:4 -:4
D5:6 F5:2 A5:4 G5:2 F5:2 | E5:6 C5:2 E5:4 D5:2 C5:2
B4:4 B4:2 C5:2 D5:4 E5:4 | C5:4 A4:4 A4:4 -:4'''
A2 = '''E5:4 B4:2 C5:2 D5:2 E5:1 D5:1 C5:2 B4:2 | A4:4 A4:2 C5:2 E5:4 D5:2 C5:2
B4:6 C5:2 D5:4 E5:4 | C5:4 A4:4 A4:4 -:4
-:2 D5:4 F5:2 A5:4 G5:2 F5:2 | E5:6 C5:2 E5:4 D5:2 C5:2
B4:4 B4:2 C5:2 D5:4 E5:4 | C5:4 A4:4 A4:4 C5:2 D5:2'''
B = '''E5:8 C5:8 | D5:8 B4:8 | C5:8 A4:8 | G#4:8 B4:8
E5:8 C5:8 | D5:8 B4:8 | C5:4 E5:4 A5:8 | G#5:16'''
B2 = '''E5:6 D5:2 C5:8 | D5:6 C5:2 B4:8 | C5:6 B4:2 A4:8 | G#4:4 A4:4 B4:8
E5:6 D5:2 C5:8 | D5:6 C5:2 B4:8 | C5:4 E5:4 A5:8 | G#5:12 E5:4'''
V = '''E5:2 F5:1 E5:1 B4:2 C5:2 D5:2 E5:1 D5:1 C5:2 B4:2
A4:2 B4:1 A4:1 A4:2 C5:2 E5:2 F5:1 E5:1 D5:2 C5:2
B4:2 G#4:2 B4:2 C5:2 D5:2 B4:2 E5:4 | C5:2 E5:2 A4:4 A4:4 -:4
D5:4 E5:2 F5:2 A5:2 B5:1 A5:1 G5:2 F5:2 | E5:4 D5:2 C5:2 E5:2 F5:1 E5:1 D5:2 C5:2
B4:2 C5:1 B4:1 B4:2 C5:2 D5:2 C5:2 E5:4 | C5:4 A4:4 A4:4 -:4'''
# Over the top, for a boss: long notes that answer the tune's short ones.
OVER_A = '''B5:12 -:4 | C6:8 B5:4 A5:4 | G#5:12 B5:4 | A5:12 -:4
F6:8 D6:8 | E6:8 C6:8 | D6:4 B5:4 G#5:8 | A5:12 -:4'''
OVER_B = '''-:8 E6:4 C6:4 | -:8 D6:4 B5:4 | -:8 C6:4 A5:4 | B5:12 -:4
-:8 E6:4 C6:4 | -:8 D6:4 B5:4 | A5:8 C6:8 | B5:12 -:4'''

HARMONY_A = 'E Am E Am Dm C E Am'
HARMONY_B = 'Am E Am E Am E Am E'
HARMONY_B2 = 'C G Am E C G F E'  # The same tune with the shutters open.
CHORDS = {
	'Am': (57, 60, 64), 'E': (56, 59, 64), 'Dm': (57, 62, 65),
	'C': (55, 60, 64), 'G': (55, 59, 62), 'F': (57, 60, 65),
}
ROOTS = {'Am': 33, 'E': 40, 'Dm': 38, 'C': 36, 'G': 43, 'F': 41}
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(name):
	return 12 * (int(name[-1]) + 1) + NAMES[name[0]] + ('#' in name)


def hz(note):
	return 440.0 * 2 ** ((note - 69) / 12)


def read(tune):
	"""(start, length, note) for every note, in sixteenths."""
	at, out = 0, []
	for word in tune.replace('|', ' ').split():
		name, length = word.split(':')
		if name != '-':
			out.append((at, int(length), midi(name)))
		at += int(length)
	assert at == 128, at
	return out


# --- Spectra. ----------------------------------------------------------------


def shaped(x, response):
	"""x through a filter given as a function of frequency, on the ring."""
	return np.fft.irfft(np.fft.rfft(x) * response(np.fft.rfftfreq(len(x), 1 / SR)), len(x))


# As circuits, not as brick walls: these ring after a hit and never before it.
def low(cut):
	return lambda f: 1 / (1 + 1.414j * f / cut - (f / cut) ** 2)


def high(cut):
	return lambda f: -((f / cut) ** 2) / (1 + 1.414j * f / cut - (f / cut) ** 2)


def bell(mid, db, wide):
	gain = 10 ** (db / 40)

	def response(f):
		s = 1j * f / mid
		return (s * s + s * gain * wide + 1) / (s * s + s / gain * wide + 1)

	return response


def through(*filters):
	return lambda f: np.prod([one(f) for one in filters], axis=0)


def driven(x, drive):
	"""Bent at twice the rate, or the new harmonics fold back as mud."""
	n = len(x)
	wide = np.fft.irfft(np.fft.rfft(x), 2 * n) * 2
	bent = np.fft.rfft(np.tanh(wide * drive)) / 2
	return np.fft.irfft(bent[: n // 2 + 1], n) / np.tanh(drive)


# --- Instruments: each hands back one note. ----------------------------------


def seconds(length):
	return np.arange(int(length * SR)) / SR


def gate(n, attack=0.004, release=0.03):
	"""Open for n samples and shut after them."""
	tail = int(release * SR)
	shape = np.ones(n + tail)
	rise = min(n, max(1, int(attack * SR)))
	shape[:rise] = 0.5 - 0.5 * np.cos(np.pi * np.arange(rise) / rise)
	shape[n:] = 0.5 + 0.5 * np.cos(np.pi * np.arange(tail) / tail)
	return shape


@lru_cache(None)
def cycle(harmonics, kind, cut):
	"""One turn of a wave with only the harmonics there is room for."""
	h = np.arange(1, harmonics + 1)
	size = {'saw': 1 / h, 'square': (h % 2) / h, 'round': 1 / h**2.0}[kind]
	size = size / np.sqrt(1 + (h / cut) ** 4)
	spectrum = np.zeros(1025, complex)
	spectrum[1 : harmonics + 1] = -1j * size
	turn = np.fft.irfft(spectrum) * 1024
	return np.append(turn, turn[0])


def wave_of(f, n, kind, cut, cents=0.0, phase=0.0, sway=0.0):
	f = f * 2 ** (cents / 1200)
	turn = cycle(max(1, min(1000, int(13000 / f))), kind, max(1.0, round(cut / f, 2)))
	t = np.arange(n) / SR
	at = phase + f * t + (sway * f / 5.5 * np.sin(2 * np.pi * 5.5 * t) * np.minimum(1, t / 0.4) if sway else 0)
	at = (at % 1) * 2048
	i = at.astype(int)
	return turn[i] + (turn[i + 1] - turn[i]) * (at - i)


@lru_cache(None)
def pluck(note, length, bright=4500.0, ring=1.4, seed=1):
	"""Karplus-Strong: a period of noise that goes round and loses its edge."""
	f = hz(note)
	size = max(64, int(round(4 * SR / f)))
	rng = np.random.default_rng(seed * 1000 + note)
	h = np.arange(1, max(2, int(9000 / f)))
	spectrum = np.zeros(size // 2 + 1, complex)
	# Plucked a fifth of the way along, and never the same two harmonics alike.
	force = np.abs(np.sin(np.pi * h * 0.21)) / h**0.6 / np.sqrt(1 + (h * f / bright) ** 4)
	force[0] = max(force[0], 0.75)
	spectrum[h] = force * rng.uniform(0.7, 1.0, len(h)) * np.exp(2j * np.pi * rng.random(len(h)))
	turn = np.fft.irfft(spectrum, size)
	turn /= np.abs(turn).max()
	turns = int(f * length) + 3
	keep = 10 ** (-3 / (ring * f))
	out = np.empty((turns, size))
	for i in range(turns):
		out[i] = turn
		turn = keep * 0.5 * (turn + np.roll(turn, 1))
	out = out.ravel()
	# The averaging holds every turn back by half a step; read that much
	# faster, it is in tune.
	n = int(length * SR)
	at = np.arange(n) * (f * (size + 0.5) / SR)
	body = np.interp(at, np.arange(len(out)), out)
	return body * gate(n - 640, 0.001, 0.02)[:n]


@lru_cache(None)
def glass(note, length, index=1.6):
	"""Two sines, one bending the other, and a third that is only the strike."""
	f = hz(note)
	t = seconds(length)
	bend = index * np.exp(-t * 7) * np.sin(2 * np.pi * 2 * f * t)
	ping = 0.10 * np.exp(-t * 26) * np.sin(2 * np.pi * 5.4 * f * t) if f * 5.4 < 14000 else 0
	body = np.sin(2 * np.pi * f * t + bend) * np.exp(-t * 2.6) + ping
	return body * gate(len(t) - 960, 0.002, 0.03)[: len(t)]


@lru_cache(None)
def struck(partials, length, noise=0.0, seed=3):
	"""Metal: partials that are nobody's harmonics, the high ones gone first."""
	t = seconds(length)
	rng = np.random.default_rng(seed)
	out = sum(a * np.exp(-t * d) * np.sin(2 * np.pi * f * t + p) for (f, a, d), p in zip(partials, rng.uniform(0, 6, 99)))
	click = rng.standard_normal(len(t)) * np.exp(-t * 180) * noise
	return (out + click) * gate(len(t) - 640, 0.0006, 0.02)[: len(t)]


ANVIL = ((523, 0.35, 22), (1391, 0.22, 26), (4470, 0.5, 16), (5930, 0.55, 13), (7610, 0.4, 19), (9870, 0.3, 28))
ANVIL2 = ((466, 0.35, 25), (1240, 0.2, 30), (3980, 0.4, 20), (5290, 0.5, 17), (6790, 0.4, 22), (8800, 0.3, 30))
BARREL = ((92, 1.0, 11), (147, 0.55, 13), (218, 0.45, 15), (331, 0.3, 19), (487, 0.22, 24), (742, 0.12, 30))
BARREL2 = ((121, 1.0, 13), (193, 0.55, 15), (286, 0.45, 18), (434, 0.3, 22), (639, 0.2, 27), (971, 0.1, 34))


@lru_cache(None)
def kick(top=130.0, floor=48.0, length=0.3, click=0.25):
	t = seconds(length)
	turn = floor * t + (top - floor) / 38 * (1 - np.exp(-38 * t))
	out = np.sin(2 * np.pi * turn) * np.exp(-t * 11)
	# A phone has no fifty hertz. The bend gives it a hundred and fifty.
	out = np.tanh(out * 2.4 + 0.35) - np.tanh(0.35) + click * np.exp(-t * 220) * np.sin(2 * np.pi * 900 * t)
	return out * gate(len(t) - 640, 0.0008, 0.02)[: len(t)]


@lru_cache(None)
def hat(length=0.05, cut=7000.0, seed=11):
	t = seconds(length + 0.02)
	noise = shaped(np.random.default_rng(seed).standard_normal(len(t)), high(cut))
	return noise * np.exp(-t * 3.5 / length) * gate(len(t) - 320, 0.0006, 0.01)[: len(t)]


@lru_cache(None)
def snare(seed=17, length=0.22):
	t = seconds(length)
	noise = np.random.default_rng(seed).standard_normal(len(t))
	noise = shaped(noise, through(high(300), low(1100))) + 0.5 * shaped(noise, high(6000))
	body = np.sin(2 * np.pi * (175 * t + 1.4 * (1 - np.exp(-40 * t))))
	return (0.8 * noise * np.exp(-t * 20) + 0.7 * body * np.exp(-t * 24)) * gate(len(t) - 640, 0.0008, 0.02)[: len(t)]


# --- The ring. ---------------------------------------------------------------


class Song:
	def __init__(self, step, form):
		self.step = step  # Samples in a sixteenth: whole, so that the loop is.
		self.form = form
		self.n = step * 128 * len(form)
		self.buses = {}

	def bus(self, name):
		return self.buses.setdefault(name, np.zeros((2, self.n)))

	def put(self, bus, at, sound, gain=1.0, pan=0.0, late=0.0):
		"""`at` in sixteenths from the top; pan -1..1."""
		start = int(round(at * self.step + late * SR)) % self.n
		ring = self.bus(bus)
		left, right = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
		done = 0
		while done < len(sound):
			some = sound[done : done + self.n - start]
			ring[0, start : start + len(some)] += some * gain * left
			ring[1, start : start + len(some)] += some * gain * right
			done += len(some)
			start = 0

	def every(self, section, pattern, bars=range(8)):
		"""Where a bar's pattern strikes: a digit is how hard, out of 9."""
		for bar in bars:
			for i, c in enumerate(pattern):
				if c != '.':
					yield section * 128 + bar * 16 + i, int(c) / 9

	def filtered(self, name, response):
		ring = self.bus(name)
		for side in ring:
			side[:] = shaped(side, response)

	def ducked(self, names, hits, depth=0.5, back=0.14):
		"""Everything under the drum steps aside for it."""
		t = seconds(back * 3)
		dip = np.zeros(self.n)
		for at in hits:
			i = (int(at * self.step) + np.arange(len(t))) % self.n
			dip[i] = np.maximum(dip[i], np.exp(-t / back) * np.minimum(1, t / 0.004))
		for name in names:
			self.bus(name)[:] *= 1 - depth * dip

	def hall(self, sends, length, cut, seed, gain):
		"""A room made of noise dying away, a different one for each ear."""
		wet = sum(self.bus(name) * much for name, much in sends.items())
		t = np.arange(self.n) / SR
		rng = np.random.default_rng(seed)
		out = self.bus('hall')
		f = np.fft.rfftfreq(self.n, 1 / SR)
		for ear in range(2):
			walls = np.zeros(self.n)
			some = int(min(length * 1.3, 4) * SR)
			walls[:some] = rng.standard_normal(some) * np.exp(-t[:some] * 6.9 / length) * np.minimum(1, t[:some] / 0.012)
			walls /= np.sqrt((walls**2).sum())
			walls = np.fft.rfft(walls) * low(cut)(f) * high(220)(f)
			out[ear] += gain * np.fft.irfft(np.fft.rfft(0.7 * wet[ear] + 0.3 * wet[1 - ear]) * walls, self.n)


def harmony(chords):
	return chords.split()


def lead_in(song, section, bus, gain, seed):
	"""Noise climbing through the last bar, so that the next part arrives."""
	n = song.step * 16
	noise = np.random.default_rng(seed).standard_normal(n)
	climb = (np.arange(n) / n) ** 2.5
	sound = shaped(noise, through(high(5200), low(9000))) * climb * gate(n - 200, 0.01, 200 / SR)[:n]
	song.put(bus, section * 128 + 112, sound, gain)


def loudness(x):
	"""BS.1770: weighed like an ear, and the quiet parts not counted."""
	f = np.fft.rfftfreq(x.shape[-1], 1 / SR)
	z = np.exp(-2j * np.pi * f / 48000)
	shelf = (1.53512485958697 - 2.69169618940638 * z + 1.19839281085285 * z**2) / (1 - 1.69065929318241 * z + 0.73248077421585 * z**2)
	floor = (1 - z) ** 2 / (1 - 1.99004745483398 * z + 0.99007225036621 * z**2)
	power = sum(np.fft.irfft(np.fft.rfft(side) * shelf * floor, x.shape[-1]) ** 2 for side in np.atleast_2d(x))
	total = np.concatenate([[0], np.cumsum(power)])
	size, hop = int(0.4 * SR), int(0.1 * SR)
	blocks = (total[size::hop] - total[:-size:hop][: len(total[size::hop])]) / size
	blocks = blocks[blocks > 10 ** ((-70 + 0.691) / 10)]
	blocks = blocks[blocks > blocks.mean() / 10]
	return -0.691 + 10 * np.log10(blocks.mean())


def mastered(song, mix, target, dip):
	"""One to four thousand is where the blows are heard: the band stays low there."""
	total = sum(song.buses[name] * gain for name, gain in mix.items())
	tone = through(high(34), bell(2100, dip, 1.5))
	total = np.stack([shaped(side, tone) for side in total])
	total *= 10 ** ((target - loudness(total)) / 20)
	# Only the tallest drum hits reach the bend.
	total = np.stack([driven(side / 0.5, 1.0) * 0.5 * np.tanh(1.0) for side in total])
	return total * 10 ** ((target - loudness(total)) / 20)


# --- 1. The yard: strings, a barrel and the rain. ------------------------------


def yard():
	song = Song(3810, 'A A2 B B2 V A2'.split())  # 126 bpm.
	tunes = [A, A2, B, B2, V, A2]
	chords = [harmony(one) for one in (HARMONY_A, HARMONY_A, HARMONY_B, HARMONY_B2, HARMONY_A, HARMONY_A)]
	kicks = []
	step = song.step / SR
	for part, tune in enumerate(tunes):
		top = part * 128
		for at, length, note in read(tune):
			hard = 1.0 if at % 8 == 0 else 0.84
			if part in (2, 3) and length >= 6:
				# The long notes shiver, the way a balalaika holds one.
				for i in range(length):
					song.put('tune', top + at + i, pluck(note, step * 2.2, seed=1 + i % 2), hard * (0.95 if i == 0 else 0.5 + 0.2 * (i % 2 == 0)))
			else:
				song.put('tune', top + at, pluck(note, min(1.3, step * length + 0.25)), hard)
			# A second string under it once the feet have found the beat.
			if part in (1, 4, 5):
				song.put('second', top + at, pluck(note - 12, min(1.2, step * length + 0.2), 2600.0, seed=5), 0.5 * hard, -0.35)
			if part == 3 and at % 8 == 0:
				song.put('second', top + at, pluck(note - 12, 1.2, 2600.0, seed=5), 0.7, -0.35)
		for bar, name in enumerate(chords[part]):
			here = top + bar * 16
			root, tones = ROOTS[name], CHORDS[name]
			quiet = part == 4 and bar < 4
			walk = {0: root, 8: root + 7 if root < 38 else root - 5}
			if part in (1, 3, 5):
				walk |= {6: root, 14: root + 12}
			for at, note in walk.items():
				n = int(step * (3.4 if len(walk) > 2 else 6) * SR)
				tone = wave_of(hz(note), n + 1920, 'round', 700) * gate(n, 0.006, 0.06)
				song.put('bass', here + at, tone * np.exp(-np.arange(len(tone)) / SR * 2.2), 0.55 if quiet else 0.8)
			if part in (1, 4, 5) and not quiet:
				for at in (4, 12):  # Oom, and here is the pah.
					for i, note in enumerate(tones):
						song.put('chop', here + at, pluck(note, 0.16, 2200.0, 0.5, 7), 0.42, 0.4, i * 0.007)
			if part in (2, 3):
				for i in range(0, 16, 2 if part == 2 else 1):
					note = (*tones, tones[1] + 12 if part == 3 else tones[1])[(i // (2 if part == 2 else 1)) % 4]
					song.put('chop', here + i, pluck(note, 0.5, 1900.0, 0.9, 7), 0.3 if i % 4 else 0.42, 0.45 if i % 4 < 2 else 0.15)
				for i, note in enumerate(tones):
					n = song.step * 16
					for cents, pan in ((-7, -0.7), (6, 0.7)):
						song.put('air', here, wave_of(hz(note), n + 6400, 'saw', 520, cents, i * 0.3) * gate(n, 0.18, 0.2), 0.1, pan)
	thump, drum, drum2 = kick(110, 46, 0.32, 0.15), struck(BARREL, 0.5, 0.25), struck(BARREL2, 0.4, 0.2, 4)
	for part in range(6):
		beat = ['9.......8.......', '9.....5.8.......', '9...............', '9.....5.8.....4.', '9.......8.......', '9.....5.8...5...'][part]
		for at, hard in song.every(part, beat):
			song.put('drum', at, thump, hard)
			kicks.append(at)
		can = ['....7.......7...', '....8..3....8.3.', '............7...', '....8..3....8.35', '....6.......7..3', '....9..3....9.35'][part]
		for i, (at, hard) in enumerate(song.every(part, can)):
			song.put('can', at, drum if i % 2 == 0 else drum2, hard * 0.75, 0.25 if i % 2 else -0.2)
		if part != 0:
			for i, (at, hard) in enumerate(song.every(part, '..5...5...5...5.' if part in (2, 4) else '3.6.3.6.3.6.3.6.')):
				song.put('drip', at, hat(0.03, 7000.0, 11 + i % 3), hard * 0.16, 0.5 if i % 2 else 0.3)
	for part in (0, 1, 3, 4, 5):  # A roll on the barrels over every doorstep.
		for i, at in enumerate((120, 122, 124, 125, 126, 127)):
			song.put('can', part * 128 + at, drum2 if i % 2 else drum, 0.35 + 0.07 * i, 0.3 * (-1) ** i)
	# Rain on the far side of the yard, thicker while the strings hold long notes.
	rng = np.random.default_rng(126)
	t = np.arange(song.n) / song.n
	for ear in range(2):
		noise = shaped(rng.standard_normal(song.n), through(high(350), low(1000)))
		noise += 0.55 * shaped(rng.standard_normal(song.n), through(high(5200), low(8500)))
		song.bus('rain')[ear] = noise * (0.8 + 0.2 * np.sin(2 * np.pi * (3 * t + 0.25 * ear)) + 0.35 * np.exp(-(((t - 0.45) / 0.12) ** 2)))
	song.filtered('tune', through(high(200), bell(520, 2, 1.2)))
	song.ducked(['bass', 'air'], kicks, 0.4)
	song.hall({'tune': 0.7, 'second': 0.4, 'chop': 0.5, 'can': 0.5, 'drip': 0.5}, 1.5, 2600, 1, 0.5)
	mix = {'tune': 0.95, 'second': 0.8, 'chop': 0.75, 'bass': 0.62, 'air': 0.9, 'drum': 0.5, 'can': 0.62, 'drip': 2.6, 'rain': 0.05, 'hall': 0.6}
	return song, mastered(song, mix, LOUD, -4), tunes, chords, kicks


# --- 2. The deep forge: the anvil keeps the time. --------------------------------


def forge():
	song = Song(3333, 'A A2 B B2 V A2 B2'.split())  # 144 bpm.
	tunes = [A, A2, B, B2, V, A2, B2]
	chords = [harmony(one) for one in (HARMONY_A, HARMONY_A, HARMONY_B, HARMONY_B2, HARMONY_A, HARMONY_A, HARMONY_B2)]
	kicks = []
	step = song.step / SR

	def lead(bus, at, length, note, gain, pan=0.0):
		n = int(step * length * SR * (0.9 if length > 1 else 0.95))
		f = hz(note)
		tone = sum(wave_of(f, n + 960, 'saw', 2400, cents, 0.37 * i, 0.006 if length >= 6 else 0) for i, cents in enumerate((-6, 0, 7)))
		tone = tone / 3 + 0.3 * wave_of(f, n + 960, 'square', 1200, 3)
		song.put(bus, at, tone * gate(n, 0.005, 0.03), gain, pan)

	for part, tune in enumerate(tunes):
		top = part * 128
		for at, length, note in read(tune):
			if part == 4 and at < 64:
				lead('second', top + at, length, note - 12, 0.75)  # Down in the pit for half a verse.
			else:
				lead('tune', top + at, length, note, 1.0 if at % 8 == 0 else 0.86)
			if part in (5, 6):
				# A third or a fourth below, whichever the chord has.
				name = chords[part][at // 16]
				under = max(n for tone in CHORDS[name] for n in (tone, tone + 12) if n < note - 2)
				lead('second', top + at, length, under, 0.55)
		for bar, name in enumerate(chords[part]):
			here = top + bar * 16
			root = ROOTS[name]
			gallop = '9.679.679.679.67' if part in (1, 3, 5, 6) else '9.7.8.7.9.7.8.7.'
			if part == 2:
				gallop = '9.....7.9.....7.'
			for i, c in enumerate(gallop):
				if c == '.':
					continue
				hold = 5 if part == 2 else 1.5 if part in (0, 4) else 0.85
				n = int(step * hold * SR)
				note = root + (12 if i in (6, 14) and part in (0, 4) else 0)
				for cents, pan in ((-11, -0.4), (0, 0.0), (12, 0.4)):
					grit = wave_of(hz(note), n + 640, 'saw', 620, cents, cents * 0.05 + 0.5)
					song.put('bass', here + i, grit * gate(n, 0.003, 0.02) * (0.65 + 0.35 * np.exp(-np.arange(n + 640) / SR * 14)), int(c) / 9 * 0.4, pan)
			if part in (2, 3, 6):
				for i, tone in enumerate(CHORDS[name]):
					n = song.step * 16
					for cents, pan in ((-9, -0.8), (8, 0.8)):
						song.put('air', here, wave_of(hz(tone), n + 3200, 'saw', 650, cents, i * 0.27) * gate(n, 0.05, 0.1), 0.13, pan)
	thump, crack = kick(165, 50, 0.26, 0.45), snare()
	hits, hits2 = struck(ANVIL, 0.42, 0.5), struck(ANVIL2, 0.34, 0.45, 5)
	for part in range(7):
		beat = ['9...9...9...9...', '9...9...9...9.6.', '9.....6.9.......', '9...9...9...9...', '9.......9.......', '9..59...9..59.6.', '9...9.6.9...9.6.'][part]
		for at, hard in song.every(part, beat):
			song.put('drum', at, thump, hard)
			kicks.append(at)
		iron = ['....9.......9..5', '....9..4....9.45', '....8.......8...', '..4.9..4..4.9.45', '9..6..5.9..6.5.6', '..4.9..4..4.9.45', '..4.9..4..4.9.45'][part]
		for at, hard in song.every(part, iron):
			main = at % 8 == 4 or (part == 4 and at % 8 == 0)
			song.put('iron', at, hits if main else hits2, hard * (0.7 if main else 0.5), -0.15 if main else 0.35)
		if part not in (2, 4):
			for at, hard in song.every(part, '....8.......8...'):
				song.put('snap', at, crack, hard * 0.5)
		if part not in (0, 4):
			for i, (at, hard) in enumerate(song.every(part, '..7...7...7...7.' if part in (2, 3) else '4.7.4.7.4.7.4.7.')):
				song.put('hiss', at, hat(0.045, 6800.0, 21 + i % 3), hard * 0.17, -0.3)
		for i, at in enumerate((120, 121, 122, 124, 125, 126, 127) if part in (1, 3, 4, 6) else (124, 126)):
			song.put('snap', part * 128 + at, crack, 0.2 + 0.05 * i)
		if part in (1, 4):
			lead_in(song, part, 'hiss', 0.25, 40 + part)
	for name, drive in (('tune', 2.2), ('second', 1.8), ('bass', 1.7)):
		ring = song.bus(name)
		for side in ring:
			side[:] = driven(side, drive)
	song.filtered('tune', through(high(260), low(3600), bell(2200, -5, 1.2), bell(620, 3, 1.0)))
	song.filtered('second', through(high(150), low(2000)))
	song.filtered('bass', through(high(38), low(1100), bell(150, 2, 1.2)))
	song.ducked(['bass', 'air'], kicks, 0.6, 0.1)
	song.hall({'tune': 0.5, 'second': 0.4, 'iron': 0.8, 'snap': 0.5}, 1.1, 3000, 2, 0.4)
	mix = {'tune': 0.5, 'second': 0.36, 'bass': 0.5, 'air': 0.75, 'drum': 0.72, 'iron': 0.85, 'snap': 1.15, 'hiss': 2.0, 'hall': 0.5}
	return song, mastered(song, mix, LOUD, -4), tunes, chords, kicks


# --- 3. The white heart: glass, and a pulse under it. ----------------------------


def heart():
	song = Song(3038, 'A A2 B B2 V A2 B2 A'.split())  # 158 bpm.
	tunes = [A, A2, B, B2, V, A2, B2, A]
	names = (HARMONY_A, HARMONY_A, HARMONY_B, HARMONY_B2, HARMONY_A, HARMONY_A, HARMONY_B2, HARMONY_A)
	chords = [harmony(one) for one in names]
	kicks = []
	step = song.step / SR
	for part, tune in enumerate(tunes):
		top = part * 128
		for at, length, note in read(tune):
			hard = 1.0 if at % 8 == 0 else 0.85
			song.put('tune', top + at, glass(note, step * length + 0.12), hard)
			if part in (3, 5, 6):  # The same bell an octave down gives it a body.
				song.put('second', top + at, glass(note - 12, max(0.4, step * length + 0.2), 1.0), 0.6 * hard, 0.25)
			if part == 6 and length >= 6:
				song.put('tune', top + at + 4, glass(note, 0.5), 0.4, 0.4)
				song.put('tune', top + at + 6, glass(note, 0.4), 0.22, -0.4)
		for bar, name in enumerate(chords[part]):
			here = top + bar * 16
			root, tones = ROOTS[name], CHORDS[name]
			n = song.step * 16
			for i, tone in enumerate((tones[0] - 12, *tones, tones[1] + 12)):
				for cents, pan in ((-14, -0.95), (-5, -0.4), (6, 0.4), (13, 0.95)):
					bright = 480 if part in (0, 4) else 760
					song.put('air', here, wave_of(hz(tone), n + 4800, 'saw', bright, cents, 0.21 * i + pan) * gate(n, 0.08, 0.15), 0.075, pan)
			sub = wave_of(hz(root), n + 1600, 'round', 420) + 0.4 * wave_of(hz(root + 12), n + 1600, 'saw', 420)
			song.put('bass', here, sub * gate(n, 0.01, 0.05), 0.6)
			if part in (0, 4) and bar < 4:
				continue
			ladder = (tones[0], tones[1], tones[2], tones[0] + 12, tones[1] + 12, tones[0] + 12, tones[2], tones[1])
			for i in range(16):
				if part == 2 and i % 2:
					continue
				note = ladder[(i + (bar % 2) * 3) % 8]
				song.put('run', here + i, glass(note, 0.3, 0.7), 0.5 if i % 4 == 0 else 0.34, 0.75 * np.sin(i * 1.9 + bar))
	# Lub, dub.
	lub, dub = kick(120, 47, 0.32, 0.2), kick(95, 54, 0.24, 0.1)
	for part in range(8):
		slow = part in (0, 4)
		for at, hard in song.every(part, '9.......9.......' if not slow else '9...............'):
			song.put('drum', at, lub, hard)
			song.put('drum', at + 3, dub, hard * 0.72)
			kicks += [at, at + 3]
		if part not in (0, 2):
			for at, hard in song.every(part, '....8.......8...', range(4, 8) if part == 4 else range(8)):
				song.put('snap', at, snare(19, 0.18), hard * 0.6)
		if part != 0:
			for i, (at, hard) in enumerate(song.every(part, '..7...7...7...7.' if part in (2, 4) else '5.7.5.7.5.7.5.75')):
				song.put('hiss', at, hat(0.035, 7600.0, 31 + i % 3), hard * 0.15, 0.35 * (-1) ** i)
		if part in (1, 4, 5, 7):
			for i, at in enumerate(range(112, 128)):
				song.put('snap', part * 128 + at, snare(19, 0.18), 0.08 + 0.025 * i)
			lead_in(song, part, 'hiss', 0.22, 50 + part)
	song.filtered('tune', high(250))
	song.filtered('run', through(high(180), low(2200)))
	song.filtered('air', high(120))
	song.ducked(['bass', 'air', 'run'], kicks, 0.5, 0.12)
	song.hall({'tune': 0.9, 'second': 0.4, 'run': 0.6, 'snap': 0.5, 'air': 0.2}, 2.4, 3400, 3, 0.5)
	mix = {'tune': 0.62, 'second': 0.5, 'run': 0.42, 'air': 0.85, 'bass': 0.5, 'drum': 0.72, 'snap': 1.1, 'hiss': 2.4, 'hall': 0.6}
	return song, mastered(song, mix, LOUD, -4), tunes, chords, kicks


# --- What a boss brings along. ---------------------------------------------------


def boss(place, song, chords):
	"""Same ring, same beat, one voice down the middle: it is laid over the song."""
	over = Song(song.step, song.form)
	step = over.step / SR
	stabs = ['9.....7.....6...', '9..7..7...9..7..', '9.....9.....9.6.'][place - 1]
	toms = ['9..6..7.9..6.7.7', '9.779.779.779.77', '9..9..6.9..9.6.6'][place - 1]
	deep = [struck(BARREL, 0.5, 0.2), kick(210, 82, 0.24, 0.2), kick(150, 62, 0.3, 0.1)][place - 1]
	for part, form in enumerate(over.form):
		top = part * 128
		for bar, name in enumerate(chords[part]):
			root = ROOTS[name]
			for i, c in enumerate(stabs):
				if c == '.':
					continue
				n = int(step * 2 * SR)
				for note, size in ((root, 0.5), (root + 12, 0.45), (root + 19, 0.3)):
					for cents in (-9, 8):
						blow = wave_of(hz(note), n + 1600, 'saw', 700, cents, 0.3 + cents * 0.04)
						over.put('stab', top + bar * 16 + i, blow * gate(n, 0.004, 0.05) * np.exp(-np.arange(n + 1600) / SR * 7), size * int(c) / 9)
		for i, (at, hard) in enumerate(over.every(part, toms)):
			over.put('toms', at, deep, hard * (0.8 if i % 3 else 1.0))
		for i, (at, hard) in enumerate(over.every(part, '4454445444544455')):
			over.put('shake', at, hat(0.03, 7200.0, 61 + i % 4), hard * 0.3)
		for at, length, note in read(OVER_B if form[0] == 'B' else OVER_A):
			n = int(step * length * SR * 0.95)
			if place == 1:
				for i in range(length):  # It shivers too.
					over.put('high', top + at + i, pluck(note, step * 2, 3000.0, seed=9 + i % 2), 0.55 if i else 0.9)
			elif place == 2:
				horn = wave_of(hz(note), n + 1600, 'saw', 1500, -5, 0, 0.005) + wave_of(hz(note), n + 1600, 'saw', 1500, 6, 0.4, 0.005)
				over.put('high', top + at, horn * gate(n, 0.03, 0.05), 0.45)
			else:
				over.put('high', top + at, glass(note, max(0.8, step * length + 0.5), 0.8), 0.8)
	over.filtered('high', low(2600))
	over.filtered('stab', through(high(45), low(1400)))
	over.hall({'high': 0.8, 'toms': 0.3, 'stab': 0.3}, 1.6, 2800, 70 + place, 0.4)
	mix = {'stab': 0.6, 'toms': 0.5, 'shake': 1.6, 'high': 0.28, 'hall': 0.4}
	return over, mastered(over, mix, BOSS, -3)


# --- Blows that sound/ has no file for. --------------------------------------------


def effects():
	rng = np.random.default_rng(2024)

	def noise(t, *filters):
		# Twice as long as it is heard, for a filter's ring must not come round.
		out = shaped(rng.standard_normal(2 * len(t)), through(*filters))[len(t) :]
		return out / np.sqrt((out**2).mean())

	def finish(x, peak):
		x = x * gate(len(x) - 1600, 0.0006, 0.05)[: len(x)]
		return x / np.abs(x).max() * 10 ** (peak / 20)

	made = {}
	t = seconds(1.7)
	sub = np.sin(2 * np.pi * (36 * t + 75 / 9 * (1 - np.exp(-9 * t)))) * np.exp(-t * 3)
	blast = noise(t, low(3000)) * np.exp(-t * 16) + 0.7 * noise(t, high(90), low(520)) * np.exp(-t * 4) + 0.2 * noise(t, high(1500)) * np.exp(-t * 9)
	made['boom'] = finish(np.tanh(1.4 * sub + 0.9 * blast), -1.5)

	t = seconds(1.5)
	crack = np.zeros(len(t))
	for at, size in ((0, 1.0), (0.035, 0.55), (0.06, 0.8), (0.12, 0.4)):
		i = int(at * SR)
		crack[i:] += size * (noise(t, high(1200)) * np.exp(-t * 55))[: len(t) - i]
	roll = noise(t, high(50), low(260)) * np.exp(-t * 2.8) * (0.7 + 0.3 * np.sin(2 * np.pi * 7 * t + 1)) * np.minimum(1, t / 0.05)
	made['bolt'] = finish(np.tanh(0.9 * crack + 0.9 * roll), -3)

	t = seconds(1.3)
	swell = np.minimum(1, t / 0.16) * np.exp(-np.maximum(0, t - 0.3) * 3.6)
	flow = noise(t, high(160), low(620)) * (0.75 + 0.25 * np.sin(2 * np.pi * 11 * t))
	fizz = noise(t, high(4200)) * np.maximum(0, rng.standard_normal(len(t) // 160 + 1).repeat(160)[: len(t)]) * 0.3
	made['pour'] = finish(np.tanh((flow + fizz) * swell), -4)

	t = seconds(0.75)
	made['heart'] = np.zeros(len(t))
	for at, size, top in ((0, 1.0, 104), (0.23, 0.72, 128)):
		i = int(at * SR)
		thud = np.sin(2 * np.pi * (top * t - 60 * t * t * (t < 0.2))) * np.exp(-t * 17)
		thud = np.tanh(3 * thud + 0.5) - np.tanh(0.5) + 0.35 * noise(t, high(90), low(420)) * np.exp(-t * 30)
		made['heart'][i:] += size * thud[: len(t) - i]
	made['heart'] = finish(made['heart'], -2.5)

	made['tick'] = finish(struck(((1050, 0.6, 70), (2310, 1.0, 60), (3870, 0.5, 90), (6200, 0.25, 120)), 0.14, 0.4, 8), -5)

	t = seconds(1.0)
	plate = np.zeros(len(t))
	slab = struck(((196, 1.0, 9), (411, 0.8, 11), (693, 0.6, 14), (1127, 0.45, 18), (2210, 0.3, 24)), 0.6, 0.8, 9)
	plate[: len(slab)] = slab
	for i in range(11):  # And what was behind it runs out over the floor.
		at = int((0.09 + 0.055 * i + rng.uniform(0, 0.03)) * SR)
		f = rng.uniform(2600, 4600)
		coin = struck(((f, 0.5, 26), (f * 1.52, 0.4, 32), (f * 2.31, 0.2, 40)), 0.2, 0.1, 80 + i)
		plate[at : at + len(coin)] += coin[: len(t) - at] * 0.75 * 0.93**i
	made['vault'] = finish(plate, -3)

	# The weapons. After everything else, so that nothing above has changed.
	# The awl: iron dragged along iron, faster and higher, and out at the far side.
	t = seconds(0.55)
	run = np.minimum(1, t / 0.038)
	f = 2100 + 2900 * run**2
	turn = 2 * np.pi * np.cumsum(f) / SR
	teeth = 0.55 + 0.45 * np.sign(np.sin(2 * np.pi * np.cumsum(90 + 260 * run) / SR))
	scrape = (np.sin(turn) + 0.7 * np.sin(1.483 * turn + 1) + 0.45 * np.sin(2.27 * turn)) * teeth
	scrape = (0.5 * scrape + 0.5 * noise(t, high(2600), low(9000)) * teeth) * (0.25 + 0.75 * run) * np.exp(-np.maximum(0, t - 0.035) * 40)
	ring = struck(((3170, 0.8, 15), (4720, 0.65, 18), (6890, 0.4, 24), (9100, 0.22, 30)), 0.45, 0.9, 21)
	thud = np.sin(2 * np.pi * 150 * t - 14 * t) * np.exp(-t * 34)
	stab = 0.8 * scrape
	at = int(0.035 * SR)
	stab[at : at + len(ring)] += 0.62 * ring[: len(t) - at]
	stab[at:] += 0.8 * thud[: len(t) - at]
	made['awl'] = finish(np.tanh(1.3 * stab), -3)

	# The chain: the crack of its end, and the links running up behind it.
	t = seconds(0.62)
	lash = noise(t, high(1700), low(8500)) * np.exp(-t * 70) * 1.5
	lash += 0.5 * noise(t, bell(1900, 14, 0.5), high(700)) * np.exp(-t * 30)
	lash += 0.9 * np.sin(2 * np.pi * (95 * t + 5 * (1 - np.exp(-28 * t)))) * np.exp(-t * 20)
	at = 0.012
	for i in range(11):
		own = rng.uniform(0.88, 1.16)
		link = struck(tuple((f * own, a, d) for f, a, d in ((1130, 0.6, 42), (1870, 0.8, 36), (3240, 0.7, 44), (5310, 0.4, 60))), 0.16, 0.5, 40 + i)
		k = int(at * SR)
		lash[k : k + len(link)] += (0.8 * 0.86**i * link)[: len(t) - k]
		at += rng.uniform(0.022, 0.044)
	made['chain'] = finish(np.tanh(1.2 * lash), -2.5)

	# The torch: a mouthful of air catching, and the roar it leaves.
	t = seconds(0.85)
	catch = np.minimum(1, t / 0.035) * np.exp(-np.maximum(0, t - 0.05) * 6.5)
	flap = 0.72 + 0.28 * np.sin(2 * np.pi * (19 * t + 3 * t * t))
	whoof = 1.1 * noise(t, high(70), low(420)) * catch * flap
	whoof += 0.55 * noise(t, high(500), low(2400)) * np.minimum(1, t / 0.02) * np.exp(-t * 9) * flap
	whoof += 0.8 * np.sin(2 * np.pi * (52 * t + 4.5 * (1 - np.exp(-14 * t)))) * np.exp(-t * 9)
	spit = noise(t, high(3000)) * (rng.random(len(t) // 200 + 1).repeat(200)[: len(t)] > 0.93) * np.exp(-t * 4)
	made['torch'] = finish(np.tanh(whoof + 0.35 * spit), -2.5)
	return made


# --- Out. -----------------------------------------------------------------------


def write(path, x):
	x = np.atleast_2d(x)
	with wave.open(str(path), 'wb') as out:
		out.setnchannels(len(x))
		out.setsampwidth(2)
		out.setframerate(SR)
		out.writeframes((np.clip(x.T, -1, 1) * 32767).round().astype('<i2').tobytes())


def ringed(x):
	lead = int(LEAD * SR)
	return np.concatenate([x[:, -lead:], x, x[:, :lead]], axis=1)


SONGS = (yard, forge, heart)


def main(out):
	out.mkdir(parents=True, exist_ok=True)
	for place, play in enumerate(SONGS, 1):
		song, whole, _, chords, _ = play()
		over, more = boss(place, song, chords)
		assert over.n == song.n
		# The layer goes on both ears alike, at most as loud as it was written.
		assert np.abs(whole + more.mean(0)).max() < 0.85, 'no room for the boss'
		write(out / f'song{place}.wav', ringed(whole))
		write(out / f'song{place}_boss.wav', ringed(more.mean(0, keepdims=True)))
		print(f'song{place}: {song.n / SR:.6f} s, {60 * SR / song.step / 4:.2f} bpm')
	for name, sound in effects().items():
		write(out / f'{name}.wav', sound)


if __name__ == '__main__':
	main(Path(sys.argv[1]))
