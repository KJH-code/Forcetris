#!/usr/bin/env python3
"""The band: iron, two guitars and drums, played by arithmetic.

One song for the menus and the quick games, one for each chapter, and a layer
to lay over each when it gets serious: a boss, or a game against the clock.
The first two are built on Korobeiniki, a Russian folk song, with a chorus of
our own; the other two are ours altogether. Nothing is sampled and nothing is
borrowed: every wave below starts as a sine or as seeded noise, so the same
script writes the same bytes. Only numpy.

    python3 scripts/build-music.py OUT_DIR

Everything is played on to a ring as long as the loop. What rings past the
end comes in again at the start, and every filter is a product of spectra,
which is a ring as well: there is no seam to hide.
"""
import sys
import wave
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np

SR = 32000  # What the page decodes at: memory is counted in samples.
LEAD = 0.25  # Seconds of the ring repeated at either end, for band.ts to loop inside.
LOUD = -24.0  # LUFS: the blows are played over it.
BOSS = -23.0  # Written for two ears and folded into one, which costs it three.

# --- The tunes, in sixteenths. ---------------------------------------------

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
# Ours. The folk tune runs; this one stands still and swings the hammer.
N = '''A4:3 B4:1 C5:4 E5:6 D5:2 | C5:3 D5:1 C5:4 A4:8
G4:3 A4:1 C5:4 E5:6 G5:2 | D5:12 B4:2 C5:2
D5:3 E5:1 F5:4 A5:6 G5:2 | E5:3 F5:1 E5:4 C5:8
A4:4 C5:4 F5:4 E5:2 D5:2 | E5:8 G#4:4 B4:4'''
N2 = '''A4:3 B4:1 C5:4 E5:6 D5:2 | C5:3 D5:1 C5:4 A4:6 B4:2
C5:3 D5:1 E5:4 G5:6 A5:2 | B5:8 G5:4 D5:4
D5:3 E5:1 F5:4 A5:6 G5:2 | E5:3 F5:1 E5:4 C5:4 E5:4
A5:4 G5:2 F5:2 E5:4 D5:4 | E5:12 G#4:2 B4:2'''

# The deep forge, in D. A chant for many men, and what they lift with it.
CHANT = '''D4:2 D4:2 F4:3 E4:1 D4:4 -:4 | A3:2 D4:2 F4:3 G4:1 A4:4 -:4
Bb4:3 A4:1 G4:4 F4:4 D4:4 | G4:3 F4:1 D4:4 Bb3:4 -:4
D4:2 D4:2 F4:3 E4:1 D4:4 -:4 | A4:2 A4:2 C5:3 Bb4:1 A4:4 -:4
G4:3 Bb4:1 Eb5:4 D5:4 Bb4:4 | C#5:6 E5:2 A4:8'''
LIFT = '''F5:6 E5:2 D5:4 A4:4 | D5:6 C5:2 Bb4:4 F4:4
A4:4 C5:4 F5:6 G5:2 | E5:12 C5:4
F5:6 E5:2 D5:4 F5:4 | Bb5:6 A5:2 F5:8
G5:4 Bb5:4 A5:4 G5:4 | A5:8 C#5:4 E5:4'''

# The white heart, in E.
CLIMB = '''E5:2 E5:1 F#5:1 G5:2 F#5:2 E5:4 B4:4 | E5:2 E5:1 F#5:1 G5:2 A5:2 B5:4 G5:4
C5:2 C5:1 D5:1 E5:2 D5:2 C5:4 G4:4 | D5:2 D5:1 E5:1 F#5:2 E5:2 D5:4 A4:4
E5:2 E5:1 F#5:1 G5:2 F#5:2 E5:4 B4:4 | E5:2 E5:1 F#5:1 G5:2 B5:2 E6:4 D6:2 B5:2
C6:4 B5:2 A5:2 G5:4 E5:4 | F#5:4 A5:4 B5:4 D#5:4'''
BLAZE = '''B5:6 A5:2 G5:2 A5:2 B5:4 | G5:6 F#5:2 E5:8
D5:4 G5:4 B5:6 C6:2 | A5:10 F#5:2 G5:2 A5:2
B5:6 A5:2 G5:2 A5:2 B5:4 | E6:6 D6:2 C6:4 B5:4
C6:4 B5:2 A5:2 E5:4 A5:4 | B5:8 F#5:4 D#5:4'''

CHORDS_A = 'E Am E Am Dm C E Am'
CHORDS_B = 'Am E Am E Am E Am E'
CHORDS_B2 = 'C G Am E C G F E'  # The same tune with the shutters open.
CHORDS_N = 'Am F C G Dm Am F E'
CHORDS_CHANT = 'Dm Dm Bb Gm Dm Dm Eb A'
CHORDS_LIFT = 'Dm Bb F C Dm Bb Gm A'
CHORDS_CLIMB = 'Em Em C D Em Em Am B'
CHORDS_BLAZE = 'Em C G D Em C Am B'

# What the guitars play when there is nobody to back: `m` is choked with the
# palm. Each goes round until its part is full.
YARD = '''A2:2m A2:1m A2:1m A2:2m A2:1m A2:1m C3:2 B2:2 A2:4 | A2:2m A2:1m A2:1m A2:2m A2:1m A2:1m G2:4 E2:4
F2:2m F2:1m F2:1m F2:2m F2:1m F2:1m A2:2 G2:2 F2:4 | E2:2m E2:1m E2:1m E2:2m E2:1m E2:1m G#2:4 B2:4'''
STOMP = '''D2:1m D2:1m -:1 D2:1m D2:2 F2:2 D2:1m D2:1m -:1 D2:1m Eb2:2 D2:2 | D2:1m D2:1m -:1 D2:1m D2:2 F2:2 G2:3 F2:1 Eb2:4
D2:1m D2:1m -:1 D2:1m D2:2 F2:2 D2:1m D2:1m -:1 D2:1m Eb2:2 D2:2 | Ab2:4 G2:4 F2:4 Eb2:4'''
THRASH = '''E2:1m E2:1m E2:1m E2:1m G2:2 E2:1m E2:1m A2:2 E2:1m E2:1m Bb2:2 A2:2 | E2:1m E2:1m E2:1m E2:1m G2:2 E2:1m E2:1m C3:4 B2:4
E2:1m E2:1m E2:1m E2:1m G2:2 E2:1m E2:1m A2:2 E2:1m E2:1m Bb2:2 A2:2 | F2:2m F2:1m F2:1m F2:4 B2:2m B2:1m B2:1m D#3:4'''
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(name):
	return 12 * (int(name[-1]) + 1) + NAMES[name[0]] + ('#' in name) - ('b' in name)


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


def chord(name):
	"""Its three tones, close together around middle C."""
	minor = name.endswith('m')
	root = NAMES[name[0]] + ('#' in name) - ('b' in name)
	return sorted(55 + (root + third - 55) % 12 for third in (0, 3 if minor else 4, 7))


def root_of(name, lowest):
	return lowest + (NAMES[name[0]] + ('#' in name) - ('b' in name) - lowest) % 12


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


# --- The band. ----------------------------------------------------------------


def bent(x, drive, lean=0.15):
	"""Two valves in a row, at four times the rate: a guitar is mostly what this adds."""
	n = len(x)
	wide = np.fft.irfft(np.fft.rfft(x), 4 * n) * 4
	wide = np.tanh(1.6 * (np.tanh(wide * drive + lean) - np.tanh(lean)))
	return np.fft.irfft((np.fft.rfft(wide) / 4)[: n // 2 + 1], n)


CONE = (high(85), high(70), low(4300), low(5600), bell(125, 3, 1.0), bell(430, -5, 1.1), bell(1500, 3, 1.0), bell(2700, 3, 1.2))


def amped(x, drive, *tone, tight=130):
	"""Trimmed at the bottom before the valves, or it is mud behind them."""
	loud = np.quantile(np.abs(x), 0.95)
	return shaped(bent(shaped(x, through(high(tight), bell(800, 5, 0.9))) / loud, drive), through(*CONE, *tone))


@lru_cache(None)
def sung(note, length, scoop=0.7, shiver=0.2, cut=3200.0):
	"""A string held and shaken: it arrives from below and trembles once it is there."""
	n = int(length * SR)
	t = np.arange(n + 960) / SR
	f = hz(note) * 2 ** ((-scoop * np.exp(-t * 55) + shiver * np.sin(2 * np.pi * 5.7 * t) * np.clip((t - 0.16) / 0.3, 0, 1)) / 12)
	out = 0
	for cents, phase in ((-4, 0.0), (5, 0.4)):
		turn = cycle(max(1, int(11000 / hz(note))), 'saw', round(cut / hz(note), 2))
		at = ((phase + np.cumsum(f) * 2 ** (cents / 1200) / SR) % 1) * 2048
		i = at.astype(int)
		out = out + turn[i] + (turn[i + 1] - turn[i]) * (at - i)
	return out * gate(n, 0.004, 0.03) * (0.82 + 0.18 * np.exp(-t * 9))


@lru_cache(None)
def choir(note, length):
	"""Men behind a wall: a saw through two throats."""
	n = int(length * SR)
	out = sum(wave_of(hz(note), n + 4800, 'saw', 2600, cents, 0.31 * i, 0.004) for i, cents in enumerate((-13, -4, 5, 14)))
	return shaped(np.append(out * gate(n, 0.09, 0.15), np.zeros(1600)), through(high(140), bell(560, 12, 0.35), bell(1050, 9, 0.3), low(2400)))


@lru_cache(None)
def big_snare(seed=17):
	t = seconds(0.42)
	rng = np.random.default_rng(seed)
	wires = shaped(rng.standard_normal(len(t)), through(high(900), low(7500))) * (np.exp(-t * 17) + 0.22 * np.exp(-t * 7))
	shell = np.sin(2 * np.pi * (188 * t + 2.2 * (1 - np.exp(-45 * t)))) * np.exp(-t * 19) + 0.45 * np.sin(2 * np.pi * 331 * t) * np.exp(-t * 28)
	crack = shaped(rng.standard_normal(len(t)), high(2500)) * np.exp(-t * 260)
	return np.tanh(1.5 * (0.75 * wires + 1.0 * shell + 0.9 * crack)) * gate(len(t) - 960, 0.0006, 0.03)[: len(t)]


@lru_cache(None)
def big_kick(seed=5):
	t = seconds(0.3)
	deep = np.sin(2 * np.pi * (52 * t + 150 / 42 * (1 - np.exp(-42 * t)))) * np.exp(-t * 12)
	beater = shaped(np.random.default_rng(seed).standard_normal(len(t)), through(high(2200), low(6500))) * np.exp(-t * 170)
	return (np.tanh(2.2 * deep) + 1.5 * beater + 0.35 * np.sin(2 * np.pi * 1700 * t) * np.exp(-t * 200)) * gate(len(t) - 640, 0.0006, 0.02)[: len(t)]


@lru_cache(None)
def crash(length=2.2, seed=71, bright=3800.0):
	t = seconds(length)
	rng = np.random.default_rng(seed)
	wash = shaped(rng.standard_normal(len(t)), through(high(bright), low(11000)))
	for f, a, p in zip(rng.uniform(2300, 9500, 26), rng.uniform(0.1, 0.4, 26), rng.uniform(0, 6, 26)):
		wash = wash + a * np.sin(2 * np.pi * f * t + p)
	return wash * (np.exp(-t * 2.4) + 0.9 * np.exp(-t * 16)) * gate(len(t) - 3200, 0.001, 0.1)[: len(t)]


@lru_cache(None)
def sheet(seed=31, length=0.7):
	"""A plate as tall as a man, hit with whatever was at hand."""
	rng = np.random.default_rng(seed)
	partials = tuple((f, a, d) for f, a, d in zip(rng.uniform(170, 3400, 22), rng.uniform(0.15, 0.8, 22), rng.uniform(7, 24, 22)))
	return np.tanh(0.9 * struck(partials, length, 1.4, seed))


@lru_cache(None)
def steam(length=0.22, seed=41):
	t = seconds(length)
	return shaped(np.random.default_rng(seed).standard_normal(len(t)), through(high(2600), low(7800))) * np.sin(np.pi * np.clip(t / length, 0, 1)) ** 1.5 * np.exp(-t * 5)


@lru_cache(None)
def drop(length=1.5):
	"""What is felt when the whole band comes in at once."""
	t = seconds(length)
	return np.tanh(1.6 * np.sin(2 * np.pi * (34 * t + 60 / 5 * (1 - np.exp(-5 * t))))) * np.exp(-t * 2.6) * gate(len(t) - 3200, 0.002, 0.1)[: len(t)]


def around(pattern):
	"""A pattern of any whole number of bars, until eight are full."""
	text = ''.join(pattern.replace('|', '').split())
	assert 128 % len(text) == 0, (pattern, len(text))
	return text * (128 // len(text))


def ending(pattern, fill):
	"""The same, with the last bar given to somebody else."""
	return around(pattern)[: 128 - len(fill)] + fill


class Band(Song):
	def strike(self, bus, part, pattern, *sounds, gain=1.0, pan=0.0, loose=0.0):
		"""A digit is how hard, out of 9. Hands are never quite on the beat, nor twice the same."""
		dice = np.random.default_rng(part * 97 + len(bus) * 7 + int(gain * 100))
		for i, c in enumerate(around(pattern)):
			if c != '.':
				self.put(bus, part * 128 + i, sounds[int(dice.integers(len(sounds)))], gain * int(c) / 9 * dice.uniform(0.93, 1.0), pan, loose * dice.uniform(0, 1))

	def kicks(self, part, pattern, gain=1.0):
		self.strike('kick', part, pattern, big_kick(), gain=gain)
		self.hits += [part * 128 + i for i, c in enumerate(around(pattern)) if c != '.']

	def guitars(self, part, notes, gain=1.0, ring=2.6):
		"""Two of them, one at either ear, who never play it quite alike."""
		step = self.step / SR
		for side, seed, pan in (('left', 1, -0.92), ('right', 2, 0.92)):
			dice = np.random.default_rng(part * 13 + seed)
			for at, length, note, mute in notes:
				late = float(dice.uniform(0, 0.007))
				if mute:
					for up, much in ((0, 1.0), (7, 0.7)):
						self.put(side, part * 128 + at, pluck(note + up, min(0.2, step * length * 0.94), 1700.0, 0.2, seed), gain * 0.95 * much, pan, late)
				else:
					for up, much in ((0, 1.0), (7, 0.8), (12, 0.6)):
						self.put(side, part * 128 + at, pluck(note + up, step * length - 0.012, 3600.0, ring, seed), gain * much, pan, late)

	def bassed(self, part, notes, gain=1.0):
		step = self.step / SR
		for at, length, note, mute in notes:
			low_note = note - 12 if note >= 40 else note
			n = int(step * length * SR * (0.6 if mute else 0.96))
			t = np.arange(n + 640) / SR
			growl = 0.7 * wave_of(hz(low_note), n + 640, 'saw', 1100, 0, 0.1) + 0.5 * wave_of(hz(low_note + 12), n + 640, 'round', 900)
			self.put('bass', part * 128 + at, growl * gate(n, 0.003, 0.02) * (0.6 + 0.4 * np.exp(-t * 6)), gain)
			self.put('sub', part * 128 + at, np.sin(2 * np.pi * hz(low_note if low_note >= 33 else low_note + 12) * t) * gate(n, 0.006, 0.02), gain)

	def leads(self, bus, part, tune, up=0, gain=1.0, pan=0.0, shiver=0.2, tie=0.96):
		step = self.step / SR
		for at, length, note in read(tune) if isinstance(tune, str) else tune:
			self.put(bus, part * 128 + at, sung(note + up, step * length * (tie if length > 1 else 0.98), 0.9 if length >= 4 else 0.35, shiver), gain * (1.0 if at % 8 == 0 else 0.9), pan)

	def plucks(self, bus, part, tune, up=0, gain=1.0, pan=0.0, bright=4500.0, shiver=False):
		step = self.step / SR
		for at, length, note in read(tune):
			if shiver and length >= 6:  # The long notes shiver, the way a balalaika holds one.
				for i in range(length):
					self.put(bus, part * 128 + at + i, pluck(note + up, step * 2.2, bright, seed=1 + i % 2), gain * (0.95 if i == 0 else 0.5 + 0.2 * (i % 2 == 0)), pan)
			else:
				self.put(bus, part * 128 + at, pluck(note + up, min(1.4, step * length + 0.3), bright), gain * (1.0 if at % 8 == 0 else 0.86), pan)

	def pads(self, bus, part, chords, gain=1.0, voice=choir, up=0):
		length = self.step * 16 / SR
		for bar, name in enumerate(chords.split()):
			for i, tone in enumerate(chord(name)):
				self.put(bus, part * 128 + bar * 16, voice(tone + up, length), gain, (-0.7, 0.0, 0.7)[i])

	def open(self, part, gain=1.0):
		"""The first beat of something that has been waited for."""
		self.put('cymbal', part * 128, crash(), gain, -0.3)
		self.put('cymbal', part * 128, crash(2.0, 72, 4600.0), 0.7 * gain, 0.4)
		self.put('drop', part * 128, drop(), gain)

	def echo(self, bus, sixteenths, gain, times=3):
		"""Round the ring, each time to the other ear."""
		dry = self.bus(bus).copy()
		for i in range(1, times + 1):
			dry = shaped2(np.roll(dry, sixteenths * self.step, axis=1)[::-1], low(2600)) * gain
			self.bus(bus)[:] += dry


def shaped2(ring, response):
	return np.stack([shaped(side, response) for side in ring])


def alike(ring, change):
	"""One player heard by two ears is only played once."""
	loud = np.sqrt((ring**2).sum(1))
	if not loud.max():
		return
	near, far = int(np.argmax(loud)), int(np.argmin(loud))
	much = loud[far] / loud[near]
	same = np.abs(ring[far, ::97] - ring[near, ::97] * much).max() < 1e-9 * np.abs(ring).max()
	ring[near] = change(ring[near])
	ring[far] = ring[near] * much if same else change(ring[far])


def riff(text):
	"""(start, length, note, choked), until eight bars are full."""
	at, once = 0, []
	for word in text.replace('|', ' ').split():
		name, length = word.split(':')
		if name != '-':
			once.append((at, int(length.strip('m')), midi(name), length.endswith('m')))
		at += int(length.strip('m'))
	assert 128 % at == 0, at
	return [(turn + start, length, note, mute) for turn in range(0, 128, at) for start, length, note, mute in once]


def backing(chords, pattern, lowest=38):
	"""Roots to a pattern: x choked, O left to ring for as long as there are dashes."""
	names, text, out = chords.split(), around(pattern), []
	for i, c in enumerate(text):
		if c in 'xO':
			length = 1
			while c == 'O' and i + length < 128 and text[i + length] == '-':
				length += 1
			while c == 'x' and i + length < (i // 4 + 1) * 4 and text[i + length] == '.':
				length += 1
			out.append((i, length, root_of(names[i // 16], lowest), c == 'x'))
	return out


def under(tune, chords, least=3):
	"""The chord's next tone below the tune, a third at the nearest: the second guitar."""
	names = chords.split()
	out = []
	for at, length, note in read(tune):
		tones = [tone + 12 * octave for tone in chord(names[at // 16]) for octave in range(-1, 4)]
		out.append((at, length, max(tone for tone in tones if tone <= note - least)))
	return out


def over(chords, top=81, pace=8):
	"""Long notes a good way above everybody, moving no further than they must."""
	last, out = top, []
	for bar, name in enumerate(chords.split()):
		tones = [tone + 12 * octave for tone in chord(name) for octave in range(1, 4)]
		for half in range(0, 16, pace):
			want = last + (0 if half == 0 else 4 if bar % 4 < 2 else -3)
			note = min((tone for tone in tones if top - 6 <= tone <= top + 7 and (half == 0 or tone != last)), key=lambda tone: abs(tone - want))
			out.append((bar * 16 + half, pace, note))
			last = note
	return out


def ladder(chords, way=(0, 1, 2, 3, 4, 5, 4, 3, 5, 4, 3, 2, 1, 2, 3, 1), lowest=64):
	"""Sixteenths up and down each chord."""
	out = []
	for bar, name in enumerate(chords.split()):
		tones = sorted(tone + 12 * octave for tone in chord(name) for octave in range(0, 4) if lowest <= tone + 12 * octave)
		out += [(bar * 16 + i, 1, tones[(k + bar % 2) % len(tones)]) for i, k in enumerate(way)]
	return out


def balanced(song, mix, target, dip):
	"""Every bus set by how loud it is heard while it plays, against the others."""
	for name, level in mix.items():
		ring = song.bus(name)
		if np.abs(ring).max() > 0:
			ring *= 10 ** ((level - loudness(ring)) / 20)
	assert set(mix) == set(song.buses), set(mix) ^ set(song.buses)
	return mastered(song, dict.fromkeys(mix, 1.0), target, dip)


def rigged(song, drive=9.0):
	"""The guitars and the bass through their amps, and everybody out of the drum's way."""
	for name in ('left', 'right'):
		alike(song.bus(name), lambda side: amped(side, drive))
	alike(song.bus('bass'), lambda side: shaped(bent(side / np.quantile(np.abs(side), 0.95), 1.8), through(high(45), low(1500), bell(180, 3, 1.0), bell(800, 3, 1.0))))
	song.ducked([name for name in ('bass', 'sub', 'left', 'right', 'air') if name in song.buses], song.hits, 0.4, 0.07)


def singing(song, *names, drive=2.6):
	for name in names:
		alike(song.bus(name), lambda side: amped(side, drive, low(3600), bell(700, 3, 0.9), tight=220))


ANVILS = (struck(ANVIL, 0.42, 0.5), struck(ANVIL2, 0.34, 0.45, 5))
CANS = (struck(BARREL, 0.5, 0.25), struck(BARREL2, 0.4, 0.2, 4))
HATS = tuple(hat(0.045, 6800.0, 21 + i) for i in range(3))
OPEN_HATS = tuple(hat(0.24, 6000.0, 24 + i) for i in range(2))
TOMS = (kick(230, 96, 0.3, 0.25), kick(180, 74, 0.34, 0.2), kick(140, 58, 0.4, 0.2))


def roll(song, part, start, steps, gain=0.9):
	"""Down the toms and over the edge."""
	for i, at in enumerate(range(start, 128, steps)):
		k = min(2, 3 * (at - start) // (128 - start))
		song.put('toms', part * 128 + at, TOMS[k], gain * (0.75 + 0.25 * (i % 2 == 0)), (0.5, 0.0, -0.5)[k])


def machine(song, part, pattern='5.3.5.3.5.3.5.33', gain=1.0):
	"""The works behind the band: steam, and a wheel with a bad tooth."""
	song.strike('works', part, pattern, *HATS, gain=0.5 * gain, pan=0.5)
	song.strike('works', part, '......7.......6.', steam(), steam(0.3, 42), gain=gain, pan=-0.6)


# --- 0. The door: the works by night, and the tune over them. ----------------------


def door():
	song = Band(4320, 'A N A2 B N2'.split())  # 111 bpm.
	song.hits = []
	tunes = [A, N, A2, B, N2]
	chords = [CHORDS_A, CHORDS_N, CHORDS_A, CHORDS_B2, CHORDS_N]
	for part in range(5):
		machine(song, part)
		loud = part in (1, 4)
		song.bassed(part, backing(chords[part], ('x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.O---', 'x.xxx.x.x.xxx.x.', 'O-------O-----x.', 'x.xxx.x.x.xxx.O-')[part]))
		song.kicks(part, ('9.......9.......', '9.....7.9.......', '9.....7.9.....5.', '9...............', ending('9.....7.9..7..7.', '9.7.9.7.9.7.7.77'))[part])
		song.strike('iron', part, ('........8.......', '....9.......9...', '....8.......8..5', '....7.......7...', '....9.......9..6')[part], *ANVILS, pan=-0.2, loose=0.004)
		song.strike('cans', part, ('....6.......6.4.', '..5...5...5...5.', '....7..4....7.44', '..4...4...4...4.', '..6...6...6...66')[part], *CANS, pan=0.3, loose=0.006)
		if loud:
			song.strike('snare', part, '....9.......9...', big_snare(), gain=0.9)
			song.guitars(part, backing(chords[part], 'O---------------' if part == 1 else 'O-----O-O-----O-'))
	song.plucks('tune', 0, A)
	song.plucks('second', 0, A, -12, 0.55, -0.3, 2600.0)
	song.plucks('tune', 2, A2)
	song.plucks('second', 2, A2, -12, 0.6, -0.3, 2600.0)
	song.leads('harm', 2, under(A2, CHORDS_A), -12, 0.7, 0.35)
	song.plucks('tune', 3, B, shiver=True)
	song.pads('air', 3, CHORDS_B2)
	song.pads('air', 4, CHORDS_N, 0.8)
	song.leads('lead', 1, N)
	song.leads('lead', 4, N2)
	song.leads('harm', 4, under(N2, CHORDS_N), 0, 0.9, 0.3)
	song.plucks('second', 1, N, -12, 0.5, -0.3, 2600.0)
	for part in (1, 4):
		song.open(part, 0.8)
	lead_in(song, 0, 'works', 0.7, 80)
	lead_in(song, 3, 'works', 0.9, 81)
	roll(song, 3, 112, 2)
	rigged(song, 7.0)
	singing(song, 'lead', 'harm', drive=1.9)
	song.filtered('tune', through(high(200), bell(520, 2, 1.2)))
	song.echo('lead', 6, 0.33)
	song.hall({'tune': 0.7, 'second': 0.4, 'lead': 0.5, 'harm': 0.4, 'iron': 0.6, 'cans': 0.5, 'snare': 0.6, 'air': 0.4, 'toms': 0.4}, 2.0, 2800, 1, 0.5)
	mix = {
		'tune': -4, 'second': -11, 'lead': -4, 'harm': -10, 'left': -10, 'right': -10, 'bass': -9, 'sub': -11, 'kick': -8, 'snare': -8, 'iron': -13,
		'cans': -13, 'toms': -10, 'cymbal': -14, 'drop': -12, 'works': -21, 'air': -12, 'hall': -13,
	}
	return song, balanced(song, mix, LOUD, -3), tunes, chords


# --- 1. The yard: the folk tune in the rain, with an engine under it. ----------------


def yard():
	song = Band(3600, 'R A N A2 B N2'.split())  # 133 bpm.
	song.hits = []
	tunes = [None, A, N, A2, B, N2]
	chords = ['Am Am F E Am Am F E', CHORDS_A, CHORDS_N, CHORDS_A, CHORDS_B2, CHORDS_N]
	for part in range(6):
		notes = [riff(YARD), backing(CHORDS_A, 'x.xxx.xxx.xxO---'), backing(CHORDS_N, 'O-----O-O---O-O-'), backing(CHORDS_A, 'x.xxx.xxx.xxx.xx'), backing(CHORDS_B2, 'O-------O---x.xx'), backing(CHORDS_N, 'O---O-O-O---O-xx')][part]
		song.guitars(part, notes)
		song.bassed(part, notes if part in (0, 2, 5) else backing(chords[part], 'x.x.x.x.x.x.x.x.'))
		song.kicks(part, (
			ending('9..7..7.9..7..7.', '9.7.9.7.9.9.9999'), '9.....7.9..7..7.', ending('9.....7.9.7...7.', '9.7.9.7.9.7.9.77'),
			'9...9...9...9.7.', '9.......9.....7.', ending('9.779.779.779.77', '9999999999999999'))[part])
		song.strike('snare', part, (
			ending('....9.......9...', '....9.......9.99'), '....9.......9...', ending('....9.......9...', '....9.......9.79'),
			'..8...8...8...8.', '........9.......', ending('....9.......9...', '....9...9.9.9999'))[part], big_snare(), big_snare(18))
		song.strike('hats', part, '7.5.7.5.7.5.7.5.' if part in (1, 3, 4) else '8...8...8...8...', *(HATS if part in (1, 3) else OPEN_HATS), pan=0.35, loose=0.003)
		song.strike('iron', part, ('9.......9.......', '........8.......', '9.......9.......', '....8.......8..5', '....7.......7...', '9...9...9...9...')[part], *ANVILS, pan=-0.35, loose=0.003)
		song.strike('cans', part, '..5...5..5....5.' if part in (0, 1, 4) else '..4...4...4...4.', *CANS, pan=0.45, loose=0.005)
	song.plucks('tune', 1, A)
	song.leads('lead', 1, A, -12, 0.75)
	song.leads('lead', 2, N)
	song.leads('lead', 3, A2)
	song.leads('harm', 3, under(A2, CHORDS_A), 0, 0.9, 0.35)
	song.plucks('tune', 3, A2, 0, 0.7)
	song.plucks('tune', 4, B, shiver=True)
	song.leads('lead', 4, B, -12, 0.6)
	song.leads('lead', 5, N2)
	song.leads('harm', 5, under(N2, CHORDS_N), 0, 0.95, 0.35)
	song.leads('harm', 2, over(CHORDS_N, 76, 16), 0, 0.4, 0.4)
	# The first phrase of the tune, far off, before anybody has said it.
	for at, length, note in read(A):
		if 64 <= at:
			song.put('tune', at, pluck(note, 0.6, 3000.0), 0.5, 0.2)
	song.pads('air', 4, CHORDS_B2)
	song.pads('air', 5, CHORDS_N, 0.8)
	for part in (0, 2, 5):
		song.open(part)
	song.put('cymbal', 128, crash(), 0.6, -0.3)
	song.put('cymbal', 3 * 128, crash(), 0.6, 0.3)
	for part, start in ((0, 120), (1, 112), (4, 96)):
		roll(song, part, start, 2 if part else 1)
	lead_in(song, 4, 'works', 0.9, 90)
	# Rain on the far side of the yard, thicker while the strings hold long notes.
	rng = np.random.default_rng(126)
	t = np.arange(song.n) / song.n
	for ear in range(2):
		noise = shaped(rng.standard_normal(song.n), through(high(350), low(1000)))
		noise += 0.55 * shaped(rng.standard_normal(song.n), through(high(5200), low(8500)))
		song.bus('rain')[ear] = noise * (0.8 + 0.2 * np.sin(2 * np.pi * (3 * t + 0.25 * ear)) + 0.35 * np.exp(-(((t - 0.75) / 0.09) ** 2)))
	rigged(song)
	singing(song, 'lead', 'harm')
	song.filtered('tune', through(high(200), bell(520, 2, 1.2)))
	song.echo('lead', 6, 0.28)
	song.hall({'tune': 0.6, 'lead': 0.4, 'harm': 0.4, 'iron': 0.5, 'cans': 0.4, 'snare': 0.6, 'toms': 0.5, 'air': 0.3}, 1.4, 3000, 1, 0.5)
	mix = {
		'tune': -7, 'lead': -4, 'harm': -9, 'left': -9, 'right': -9, 'bass': -9, 'sub': -11, 'kick': -7, 'snare': -6, 'hats': -20, 'iron': -14,
		'cans': -14, 'toms': -9, 'cymbal': -13, 'drop': -12, 'works': -20, 'air': -14, 'rain': -27, 'hall': -14,
	}
	return song, balanced(song, mix, LOUD, -3), tunes, chords


# --- 2. The deep forge: a stomp in D, sung by many. -----------------------------------


def forge():
	song = Band(3456, 'R V C R2 M V2 C2'.split())  # 139 bpm.
	song.hits = []
	tunes = [None, CHANT, LIFT, None, None, CHANT, LIFT]
	still = 'Dm Dm Dm Dm Dm Dm Dm Eb'
	chords = [still, CHORDS_CHANT, CHORDS_LIFT, still, still, CHORDS_CHANT, CHORDS_LIFT]
	saw = 'xx.xxx.xxx.xxx.x'  # The machine never stops for breath.
	for part in range(7):
		notes = [
			riff(STOMP), backing(CHORDS_CHANT, 'x...x...x...x.xx'), backing(CHORDS_LIFT, 'O-----O-O-----O-'), riff(STOMP),
			None, backing(CHORDS_CHANT, 'x.xxx.x.x.xxO---'), backing(CHORDS_LIFT, 'O---O-O-O---O-O-')][part]
		if notes:
			song.guitars(part, notes)
		song.bassed(part, notes if part in (0, 2, 3, 6) else backing(chords[part], saw), 1.0 if notes else 0.8)
		song.kicks(part, (
			'9...9...9...9...', '9...9...9...9.7.', ending('9.....7.9.7...7.', '9.7.9.7.9.7.9.77'), '9...9...9...9.77',
			'9.......9.......', '9...9...9...9.7.', ending('9.7.9.779.7.9.77', '9.779.7799999999'))[part])
		if part != 4:
			song.strike('snare', part, ending('....9.......9...', '....9.......9.99' if part % 2 else '....9.......9..8'), big_snare(), big_snare(18))
		song.strike('plate', part, ('....9.......9...', '............9...', '9...............', '....9.......9..6', '..7..7....7.9...', '....7.......9...', '9.......9.......')[part], sheet(), sheet(32), sheet(33), pan=-0.3, loose=0.003)
		song.strike('iron', part, ('..5...5...5...55', '6...6...6...6...', '....7.......7...', '..5.5.5...5.5.55', '9..6..7.9..6..77', '6..46..46..46.44', '..7...7...7...7.')[part], *ANVILS, pan=0.4, loose=0.002)
		song.strike('hats', part, '6.4.6.4.6.4.6.4.' if part in (1, 5) else '7...7...7...7...' if part != 4 else '4444444444444444', *(OPEN_HATS if part in (0, 2, 3, 6) else HATS), pan=0.35, loose=0.002)
		machine(song, part, '5535553555355535', 0.8)
	for part, tune in ((1, CHANT), (5, CHANT)):
		song.leads('lead', part, tune, 0, 1.0, 0.0, 0.1)
		for at, length, note in read(tune):  # They all have the same boots on.
			song.put('men', part * 128 + at, choir(note - 12, song.step * length / SR * 0.92), 1.0, -0.4)
			song.put('men', part * 128 + at, choir(note, song.step * length / SR * 0.92), 0.7, 0.4)
	song.leads('harm', 5, under(CHANT, CHORDS_CHANT), 0, 0.8, 0.35, 0.1)
	song.leads('lead', 2, LIFT)
	song.leads('lead', 6, LIFT)
	song.leads('harm', 6, under(LIFT, CHORDS_LIFT), 0, 0.95, 0.35)
	song.pads('air', 2, CHORDS_LIFT, 0.8)
	song.pads('air', 6, CHORDS_LIFT)
	# The works alone, and something large turning over in its sleep.
	song.leads('harm', 4, [(0, 14, 50), (16, 14, 51), (32, 14, 50), (48, 8, 53), (56, 8, 51), (64, 14, 50), (80, 14, 56), (96, 14, 55), (112, 8, 53), (120, 8, 51)], 0, 1.0)
	song.pads('air', 4, 'Dm Eb Dm Eb Dm Eb Dm A', 0.9)
	song.guitars(4, [(at, 16, 38 + (at // 16) % 2, False) for at in range(64, 128, 16)], 0.8)
	for part in (0, 2, 3, 6):
		song.open(part)
	for part, start in ((1, 112), (3, 120), (4, 96), (5, 112)):
		roll(song, part, start, 1 if part == 4 else 2)
	lead_in(song, 1, 'works', 0.9, 91)
	lead_in(song, 4, 'works', 1.0, 92)
	rigged(song, 11.0)
	singing(song, 'lead', 'harm')
	song.echo('lead', 3, 0.25)
	song.hall({'lead': 0.4, 'harm': 0.5, 'iron': 0.7, 'plate': 0.5, 'snare': 0.5, 'toms': 0.5, 'men': 0.6, 'air': 0.3}, 1.7, 2800, 2, 0.5)
	mix = {
		'lead': -5, 'harm': -9, 'men': -7, 'left': -8, 'right': -8, 'bass': -8, 'sub': -11, 'kick': -6, 'snare': -6, 'hats': -20, 'plate': -11, 'iron': -15,
		'toms': -9, 'cymbal': -13, 'drop': -12, 'works': -20, 'air': -14, 'hall': -14,
	}
	return song, balanced(song, mix, LOUD, -3), tunes, chords


# --- 3. The white heart: a pulse, glass, and everything at once. -------------------------


def heart():
	song = Band(3000, 'I R V C S H V2 C2'.split())  # 160 bpm.
	song.hits = []
	solo = 'Em Am D G C Am B B'
	still = 'Em Em Em B Em Em Em B'
	tunes = [None, None, CLIMB, BLAZE, None, BLAZE, CLIMB, BLAZE]
	chords = [CHORDS_BLAZE, still, CHORDS_CLIMB, CHORDS_BLAZE, solo, CHORDS_BLAZE, CHORDS_CLIMB, CHORDS_BLAZE]
	low_e = 40
	for part in range(8):
		notes = [
			None, riff(THRASH), backing(CHORDS_CLIMB, 'xxxxx.xxxxxxx.xx', low_e), backing(CHORDS_BLAZE, 'O-----O-O-----O-', low_e),
			backing(solo, 'x.xxx.xxx.xxx.xx', low_e), None, backing(CHORDS_CLIMB, 'xxxxxxxxxxxxxxxx', low_e), backing(CHORDS_BLAZE, 'O---O-O-O---O-O-', low_e)][part]
		if notes:
			song.guitars(part, notes)
		song.bassed(part, notes if part in (1, 3, 7) else backing(chords[part], 'O---------------' if part in (0, 5) else 'x.x.x.x.x.x.x.x.', low_e), 1.0 if notes else 0.8)
		song.kicks(part, (
			'9..6............', ending('9.7.9.7.9.7.9.7.', '9999999999999999'), '9.7.9.7.9.7.9.77', ending('9.....7.9.7...7.', '9.779.779.779999'),
			'9777977797779777', ending('9..6....9..6....', '9..6....9.9.9999'), '9777977797779777', ending('9.779.779.779.77', '9999999999999999'))[part])
		if part != 0:
			song.strike('snare', part, (
				None, ending('....9.......9...', '....9...9.9.9999'), '....9.......9...', ending('....9.......9...', '....9.......9.99'),
				'..8...8...8...8.', '................' * 7 + '........7.7.8899', '..8...8...8...8.', ending('....9.......9...', '....9...9999999.'))[part], big_snare(), big_snare(18))
		if part not in (0, 5):
			song.strike('hats', part, '7.5.7.5.7.5.7.5.' if part in (2, 4, 6) else '8...8...8...8...', *(HATS if part in (2, 4, 6) else OPEN_HATS), pan=0.35, loose=0.002)
		song.strike('iron', part, ('................', '9.......9.......', '........7.......', '9.......9.......', '....6.......6...', '........5.......', '........7.......', '9...9...9...9...')[part], *ANVILS, pan=-0.4, loose=0.002)
	step = song.step / SR
	for part in (0, 3, 5, 7):  # Glass, running over everything that burns.
		for at, _, note in ladder(CHORDS_BLAZE, lowest=59 if part in (0, 5) else 71):
			song.put('glass', part * 128 + at, glass(note, 0.34, 0.8), 0.55 if at % 4 == 0 else 0.36, 0.75 * np.sin(at * 1.9))
	for part in (0, 5):
		for at, length, note in read(BLAZE):
			if part == 5 or at >= 64:
				song.put('bells', part * 128 + at, glass(note, step * length + 0.7), 1.0 if at % 8 == 0 else 0.85)
				song.put('bells', part * 128 + at, glass(note - 12, step * length + 0.7, 1.0), 0.5, 0.25)
		song.pads('air', part, CHORDS_BLAZE)
	song.leads('lead', 2, CLIMB)
	song.leads('lead', 6, CLIMB)
	song.leads('harm', 6, under(CLIMB, CHORDS_CLIMB), 0, 0.95, 0.35)
	song.leads('lead', 3, BLAZE)
	song.leads('lead', 7, BLAZE)
	song.leads('harm', 7, under(BLAZE, CHORDS_BLAZE), 0, 0.95, 0.35)
	song.leads('harm', 3, over(CHORDS_BLAZE, 76, 16), 0, 0.4, 0.35)
	song.pads('air', 7, CHORDS_BLAZE)
	song.pads('air', 3, CHORDS_BLAZE, 0.7)
	# Up and down the chords as fast as fingers go, and a long cry at the end of it.
	run = [one for one in ladder(solo) if one[0] < 96]
	song.leads('lead', 4, run, 0, 1.0, 0.0, 0.0)
	song.leads('lead', 4, [(96, 6, 83), (102, 2, 81), (104, 4, 78), (108, 4, 75), (112, 14, 83)], 0, 1.1, 0.0, 0.35)
	song.leads('harm', 4, [(at, 1, note) for at, _, note in ladder(solo, lowest=59) if 48 <= at < 96], 0, 0.7, 0.35, 0.0)
	for part in (1, 3, 7):
		song.open(part)
	for part in (2, 4, 6):
		song.put('cymbal', part * 128, crash(), 0.6, 0.3)
	for part, start in ((2, 112), (4, 112), (6, 112)):
		roll(song, part, start, 1)
	lead_in(song, 0, 'works', 0.9, 93)
	lead_in(song, 5, 'works', 1.0, 94)
	machine(song, 0, '3.2.3.2.3.2.3.2.', 0.6)
	machine(song, 5, '3.2.3.2.3.2.3.2.', 0.6)
	rigged(song, 10.0)
	singing(song, 'lead', 'harm')
	song.filtered('bells', high(250))
	song.filtered('glass', through(high(220), low(4200)))
	song.echo('lead', 6, 0.27)
	song.hall({'lead': 0.4, 'harm': 0.4, 'bells': 0.9, 'glass': 0.6, 'iron': 0.5, 'snare': 0.5, 'toms': 0.5, 'air': 0.3}, 2.2, 3400, 3, 0.5)
	mix = {
		'lead': -4, 'harm': -9, 'bells': -7, 'glass': -14, 'left': -9, 'right': -9, 'bass': -9, 'sub': -12, 'kick': -7, 'snare': -6, 'hats': -20,
		'iron': -15, 'toms': -9, 'cymbal': -13, 'drop': -12, 'works': -21, 'air': -13, 'hall': -13,
	}
	return song, balanced(song, mix, LOUD, -3), tunes, chords


# --- What a boss brings along. ---------------------------------------------------


def boss(place, song, chords, tunes):
	"""Same ring, same beat, one voice down the middle: feet that do not stop, a wall of picking, and somebody up above it."""
	more = Band(song.step, song.form)
	more.hits = []
	lowest = 40 if place == 3 else 38
	top = (81, 81, 81, 88)[place]
	for part, names in enumerate(chords):
		heavy = part % 2 == 1
		pick = backing(names, ('x.xxx.xxx.xxx.xx', 'xxxxxxxxxxxxxxxx', 'x.xxxxx.xxx.xxxx', 'xxxxxxxxxxxxxxxx')[place], lowest)
		more.guitars(part, [(at, length, note + 12, mute) for at, length, note, mute in pick], 1.0)
		more.kicks(part, (('9...7...9...7.7.', '9.7.7.7.9.7.7.77'), ('9.779.779.779.77', '9777977797779777'), ('9.7.9.779.7.9.77', '9777977797779777'), ('9777977797779777', '9777977797779777'))[place][heavy])
		more.strike('snare', part, (('....7.......7...', '....9.......9..5'), ('....9..5....9.55', '..8...8...8...8.'), ('....9.......9.55', '....9..6.6..9.66'), ('..8...8...8...8.', '....9.......9.99'))[place][heavy], big_snare(19), big_snare(20))
		more.strike('toms', part, ('9..6..7.9..6.7.7', '9..6..9..6..9.66', '9.6.6.9.6.6.9.66', '9..9..6.9..9.6.6')[place], *TOMS[1:], loose=0.002)
		more.strike('shake', part, '6454645464546455', *HATS, loose=0.002)
		more.strike('plate', part, '9...............|................', sheet(34), sheet(35))
		more.leads('high', part, over(names, top), 0, 1.0, 0.0, 0.3)
		more.pads('men', part, names, 1.0)
	for name in ('left', 'right'):
		alike(more.bus(name), lambda side: amped(side, 9.0, high(160)))
	singing(more, 'high', drive=2.2)
	more.echo('high', 6, 0.25, 2)
	more.ducked(['left', 'right', 'men'], more.hits, 0.35, 0.06)
	more.hall({'high': 0.6, 'snare': 0.5, 'toms': 0.3, 'men': 0.5, 'plate': 0.5}, 1.6, 2800, 70 + place, 0.4)
	mix = {'left': -9, 'right': -9, 'kick': -6, 'snare': -7, 'toms': -10, 'shake': -20, 'plate': -12, 'high': -8, 'men': -11, 'hall': -14}
	return more, balanced(more, mix, BOSS, -3)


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


SONGS = (door, yard, forge, heart)


def play(out, place):
	song, whole, tunes, chords = SONGS[place]()
	over_it, more = boss(place, song, chords, tunes)
	assert over_it.n == song.n
	# The layer goes on both ears alike, at most as loud as it was written.
	assert np.abs(whole + more.mean(0)).max() < 0.95, 'no room for the boss'
	write(out / f'song{place}.wav', ringed(whole))
	write(out / f'song{place}_boss.wav', ringed(more.mean(0, keepdims=True)))
	return f'song{place}: {song.n / SR:.6f} s, {60 * SR / song.step / 4:.2f} bpm'


def main(out):
	out.mkdir(parents=True, exist_ok=True)
	with ProcessPoolExecutor(len(SONGS)) as hands:
		for line in hands.map(play, [out] * len(SONGS), range(len(SONGS))):
			print(line)
	for name, sound in effects().items():
		write(out / f'{name}.wav', sound)


if __name__ == '__main__':
	main(Path(sys.argv[1]))
