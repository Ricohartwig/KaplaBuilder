"""Erzeugt Musik, Umgebungsklänge und Geräusche von KaplaStudio.

Alles ist hier komponiert und berechnet, es stecken keine fremden Aufnahmen darin.
Aufruf: python3 tools/klang.py   (braucht numpy, scipy und ffmpeg, schreibt nach public/klang)
"""
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'klang')
rng = np.random.default_rng(7)

NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(name):
    """'F#4' -> 66"""
    step = NAMES[name[0]]
    rest = name[1:]
    while rest[0] in '#b':
        step += 1 if rest[0] == '#' else -1
        rest = rest[1:]
    return 12 * (int(rest) + 1) + step


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def lowpass(x, f, order=2):
    return sosfilt(butter(order, min(f, SR * 0.45), 'low', fs=SR, output='sos'), x)


def highpass(x, f, order=2):
    return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x)


def bandpass(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)


def fade(x, a=0.004, r=0.03):
    n, m = min(int(a * SR), len(x) // 3), min(int(r * SR), len(x) // 2)
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m)
    return x


# ---------------------------------------------------------------- Instrumente

def piano(note, dur, vel):
    """Klavier mit Filzdämpfer: weicher Anschlag, wenig Höhen, langer Ausklang."""
    f = hz(note)
    length = min(6.5, dur + 1.6 + 60 / f)
    t = np.arange(int(length * SR)) / SR
    x = np.zeros_like(t)
    stiff = 0.00035 * (f / 261) ** 0.6
    for n in range(1, 15):
        fn = n * f * np.sqrt(1 + stiff * n * n)
        if fn > 9000:
            break
        amp = abs(np.sin(np.pi * n * 0.12)) / n ** 1.05 * np.exp(-fn / (900 + 2300 * vel))
        slow = (0.42 + 0.16 * n) * (f / 261) ** 0.45
        for detune in (-0.35, 0.4):
            wave_ = np.sin(2 * np.pi * fn * (1 + detune / 1200) * t + rng.uniform(0, 6.28))
            x += amp * wave_ * (0.65 * np.exp(-t * slow * 2.6) + 0.35 * np.exp(-t * slow * 0.75))
    thump = lowpass(rng.standard_normal(len(t)) * np.exp(-t * 95), 420) * 0.28 * vel
    x = x + thump
    release = np.where(t < dur + 0.25, 1, np.exp(-(t - dur - 0.25) * 5.5))
    attack = 1 - np.exp(-t * (240 + 500 * vel))
    return fade(x * release * attack * vel)


def bars(note, dur, vel, partials, decay, click=0.0, bright=1.0):
    f = hz(note)
    t = np.arange(int(min(5, 5.5 / decay + 0.3) * SR)) / SR
    x = np.zeros_like(t)
    for ratio, amp, speed in partials:
        if f * ratio < 15000:
            x += amp * bright ** (ratio - 1) * np.sin(2 * np.pi * f * ratio * t + rng.uniform(0, 0.6)) * np.exp(-t * decay * speed * (f / 440) ** 0.35)
    if click:
        x += click * bandpass(rng.standard_normal(len(t)), 900, 4200) * np.exp(-t * 260)
    return fade(x * vel, 0.0015)


def kalimba(note, dur, vel):
    return bars(note, dur, vel, [(1, 1, 1), (2.0, 0.12, 1.6), (5.42, 0.16 * vel, 5), (8.9, 0.05 * vel, 9)], 1.9, 0.16)


def marimba(note, dur, vel):
    return bars(note, dur, vel, [(1, 1, 1), (3.93, 0.22 * vel, 3.4), (9.3, 0.07 * vel, 8)], 3.2, 0.12)


def celesta(note, dur, vel):
    return bars(note, dur, vel, [(1, 1, 1), (2.0, 0.18, 1.2), (4.02, 0.2 * vel, 2.4), (6.9, 0.05 * vel, 5)], 1.35, 0.03)


def harp(note, dur, vel):
    f = hz(note)
    t = np.arange(int(min(5, 2.4 + 130 / f) * SR)) / SR
    x = np.zeros_like(t)
    for n in range(1, 13):
        fn = n * f * (1 + 0.00008 * n * n)
        if fn > 10000:
            break
        x += np.sin(np.pi * n * 0.27) / n ** 1.25 * np.sin(2 * np.pi * fn * t + rng.uniform(0, 0.4)) * np.exp(-t * (0.85 + 0.55 * n) * (f / 330) ** 0.4)
    return fade(x * vel, 0.002)


def epiano(note, dur, vel):
    f = hz(note)
    t = np.arange(int(min(6, dur + 1.6) * SR)) / SR
    index = 1.3 * vel * np.exp(-t * 2.6)
    body = np.sin(2 * np.pi * f * t + index * np.sin(2 * np.pi * f * t))
    tine = 0.1 * vel * np.sin(2 * np.pi * f * 14 * t) * np.exp(-t * 17) if f * 14 < 14000 else 0
    env = np.exp(-t * 0.75 * (f / 262) ** 0.4) * np.where(t < dur, 1, np.exp(-(t - dur) * 4))
    return fade((body + tine) * env * vel * (1 + 0.13 * np.sin(2 * np.pi * 2.6 * t)), 0.006)


def bass(note, dur, vel):
    f = hz(note)
    t = np.arange(int((dur + 0.5) * SR)) / SR
    x = np.sin(2 * np.pi * f * t) + 0.32 * np.sin(4 * np.pi * f * t) * np.exp(-t * 2.4) + 0.1 * np.sin(6 * np.pi * f * t) * np.exp(-t * 5)
    env = (1 - np.exp(-t * 60)) * np.exp(-t * 0.75) * np.where(t < dur, 1, np.exp(-(t - dur) * 9))
    return fade(x * env * vel)


def flute(note, dur, vel):
    f = hz(note)
    t = np.arange(int((dur + 0.35) * SR)) / SR
    vibrato = 0.0045 * np.clip((t - 0.25) * 2.2, 0, 1) * np.sin(2 * np.pi * 4.9 * t + rng.uniform(0, 6))
    phase = 2 * np.pi * np.cumsum(f * (1 + vibrato)) / SR
    x = np.sin(phase) + 0.27 * np.sin(2 * phase) + 0.09 * np.sin(3 * phase) + 0.03 * np.sin(4 * phase)
    breath = bandpass(rng.standard_normal(len(t)), f * 0.9, min(f * 3.2, 9000)) * 0.055
    env = (1 - np.exp(-t * 14)) * np.where(t < dur, 1, np.exp(-(t - dur) * 13)) * (0.86 + 0.14 * np.sin(np.pi * np.clip(t / dur, 0, 1)))
    return fade((x + breath) * env * vel, 0.02)


def pad(note, dur, vel, bright=1100, attack=1.3):
    """Warme Streicherfläche in Stereo aus leicht verstimmten Stimmen."""
    f = hz(note)
    t = np.arange(int((dur + 2.2) * SR)) / SR
    out = np.zeros((2, len(t)))
    for voice in range(4):
        cents = (voice - 1.5) * 4.6
        drift = 0.0011 * np.sin(2 * np.pi * rng.uniform(0.12, 0.4) * t + rng.uniform(0, 6))
        phase = 2 * np.pi * np.cumsum(f * 2 ** (cents / 1200) * (1 + drift)) / SR + rng.uniform(0, 6)
        x = np.zeros_like(t)
        for n in range(1, 11):
            if n * f > 7000:
                break
            x += np.sin(n * phase) / n * np.exp(-n * f / bright)
        spread = voice / 3
        out[0] += x * np.cos(spread * np.pi / 2)
        out[1] += x * np.sin(spread * np.pi / 2)
    env = np.clip(t / attack, 0, 1) ** 1.4 * np.where(t < dur, 1, np.exp(-(t - dur) * 1.9))
    return out * env * vel * 0.4


def tick(kind, vel):
    """Leise Holz- und Schüttelklänge als Puls"""
    t = np.arange(int(0.25 * SR)) / SR
    if kind == 'shaker':
        return fade(highpass(rng.standard_normal(len(t)), 5200) * np.exp(-((t - 0.03) / 0.022) ** 2) * vel * 0.3)
    f = {'block': 840, 'low': 430}[kind]
    x = np.sin(2 * np.pi * f * t) * np.exp(-t * 48) + 0.4 * np.sin(2 * np.pi * f * 2.71 * t) * np.exp(-t * 85)
    return fade(x * vel, 0.001)


# ---------------------------------------------------------------- Raum und Mischung

def room(seconds, damp, size=0.02):
    n = int(seconds * 1.4 * SR)
    t = np.arange(n) / SR
    ir = np.zeros((2, n))
    for ch in range(2):
        noise = rng.standard_normal(n)
        low = lowpass(noise, damp)
        high = noise - low
        ir[ch] = low * np.exp(-t * 6.9 / seconds) + 0.35 * high * np.exp(-t * 6.9 / (seconds * 0.38))
        for k in range(9):
            at = int((size + rng.uniform(0, 0.055)) * SR)
            ir[ch, at] += rng.uniform(-1, 1) * 9 * 0.8 ** k
    ir[:, : int(size * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True))


class Track:
    """`length` Sekunden Schleife. Der Ausklang dahinter überlappt beim Abspielen mit dem neuen Anfang."""

    def __init__(self, bpm, beats, tail=5.0):
        self.beat = 60 / bpm
        self.length = beats * self.beat
        self.n = int((self.length + tail) * SR)
        self.dry = np.zeros((2, self.n))
        self.send = np.zeros((2, self.n))

    def put(self, sound, at, gain=1.0, pan=0.0, wet=0.3):
        i = max(0, int(at * SR))
        if sound.ndim == 1:
            angle = (pan + 1) * np.pi / 4
            sound = np.stack([sound * np.cos(angle), sound * np.sin(angle)])
        m = min(sound.shape[1], self.n - i)
        if m <= 0:
            return
        self.dry[:, i:i + m] += sound[:, :m] * gain
        self.send[:, i:i + m] += sound[:, :m] * gain * wet

    def note(self, inst, beat, name, dur, vel=0.6, gain=1.0, pan=0.0, wet=0.3, loose=0.012):
        note = midi(name) if isinstance(name, str) else name
        at = beat * self.beat + abs(rng.normal(0, loose))
        self.put(inst(note, dur * self.beat, float(np.clip(vel * rng.uniform(0.9, 1.08), 0.05, 1))), at, gain, pan, wet)

    def mix(self, seconds=2.6, damp=3200, wet=0.9):
        ir = room(seconds, damp)
        rev = np.stack([fftconvolve(self.send[c], ir[c])[: self.n] for c in range(2)])
        x = self.dry + rev * wet
        x = np.stack([highpass(c, 32) for c in x])
        x[:, -int(1.5 * SR):] *= np.linspace(1, 0, int(1.5 * SR))
        return x


def melody(track, inst, start, text, vel=0.6, **kw):
    """Notenzeile 'D5:1 -:0.5 F#5:1.5', Dauer in Schlägen, '-' ist eine Pause."""
    beat = start
    for word in text.split():
        if word == '|':
            continue
        name, dur = word.split(':')
        dur = float(dur)
        if name != '-':
            track.note(inst, beat, name, dur * 0.96, vel, **kw)
        beat += dur
    return beat


# ---------------------------------------------------------------- Stücke

def start_theme():
    """Startseite: ein ruhiger Walzer für Klavier, Spieldose und Streicher, D-Dur."""
    t = Track(88, 3 * 32)
    chords = [
        ('D3', 'A3 D4 F#4'), ('C#3', 'A3 E4 A4'), ('B2', 'A3 D4 F#4'), ('G2', 'B3 D4 G4'),
        ('F#2', 'A3 D4 F#4'), ('E3', 'B3 E4 G4'), ('A2', 'A3 D4 E4'), ('A2', 'A3 C#4 E4'),
        ('D3', 'A3 D4 F#4'), ('F#2', 'A3 C#4 F#4'), ('G2', 'B3 D4 G4'), ('D3', 'A3 D4 F#4'),
        ('E3', 'B3 D4 G4'), ('A2', 'A3 C#4 G4'), ('D3', 'A3 E4 F#4'), ('D3', 'A3 D4 F#4'),
        ('B2', 'F#3 B3 D4'), ('F#2', 'A3 C#4 F#4'), ('G2', 'G3 B3 D4'), ('D3', 'F#3 A3 D4'),
        ('E3', 'G3 B3 E4'), ('B2', 'F#3 B3 D4'), ('G2', 'G3 B3 E4'), ('A2', 'A3 C#4 E4'),
        ('D3', 'A3 D4 F#4'), ('C#3', 'A3 E4 A4'), ('B2', 'A3 D4 F#4'), ('G2', 'B3 D4 G4'),
        ('D3', 'A3 D4 F#4'), ('A2', 'A3 C#4 G4'), ('D3', 'A3 E4 F#4'), ('D3', 'A3 D4 F#4'),
    ]
    for bar, (low, high) in enumerate(chords):
        b = bar * 3
        a, m, h = high.split()
        t.note(piano, b, low, 2.8, 0.5, 0.62, -0.18)
        for off, name in ((1, a), (1.5, m), (2, h), (2.5, m)):
            t.note(piano, b + off, name, 1.2, 0.34, 0.5, -0.05)
        if bar >= 8:
            for name in high.split():
                t.put(pad(midi(name), 3 * t.beat, 0.4), b * t.beat, 0.075, 0, 0.5)
    lead = ('F#5:2 E5:1 | C#5:2 A4:1 | D5:2 F#5:1 | G5:3 | F#5:1.5 E5:0.5 D5:1 | G4:2 B4:1 | A4:3 | -:3 | '
            'F#5:2 A5:1 | C#5:2 F#5:1 | G5:1.5 F#5:0.5 D5:1 | A5:3 | G5:1.5 F#5:0.5 E5:1 | C#5:2 E5:1 | D5:3 | -:3 | ')
    second = ('D5:1 F#5:1 B5:1 | A5:2 F#5:1 | G5:1 F#5:1 D5:1 | A4:3 | B4:1 E5:1 G5:1 | F#5:2 D5:1 | E5:2 B4:1 | C#5:3 | '
              'F#5:2 E5:1 | C#5:2 A4:1 | D5:2 F#5:1 | G5:2 B5:1 | A5:1.5 F#5:0.5 D5:1 | E5:2 C#5:1 | D5:3 | -:3 ')
    end = melody(t, piano, 0, lead, 0.62, gain=0.85, pan=0.08)
    melody(t, celesta, 24, lead.split('| ', 8)[8], 0.3, gain=0.2, pan=0.35, wet=0.7)
    melody(t, flute, end, second, 0.5, gain=0.17, pan=0.18, wet=0.75, loose=0.02)
    melody(t, piano, end, second, 0.46, gain=0.55, pan=0.05)
    for bar in (7, 15, 23, 31):
        for i, name in enumerate(('A5', 'D6' if bar % 16 == 15 else 'C#6', 'E6', 'A6')):
            t.note(celesta, bar * 3 + 0.5 + i * 0.5, name, 1, 0.3, 0.17, 0.45 - i * 0.2, 0.8)
    return t, t.mix(2.8, 3400)


def build_theme():
    """Bauen: Kalimba und Marimba wie Holzklötzchen, dazu leises Klavier. Lässt Platz zum Denken. G-Dur."""
    t = Track(78, 4 * 28)
    prog = ['G', 'G', 'Em', 'Em', 'C', 'C', 'D', 'D'] * 2 + ['Am', 'Am', 'C', 'C', 'Em', 'Em', 'D', 'D'] + ['G', 'Em', 'C', 'D']
    voices = {
        'G': ('G2', 'G3 B3 D4', 'G4 D5 B4 E5 D5 B4 A4 D5'),
        'Em': ('E2', 'G3 B3 E4', 'G4 B4 E5 D5 B4 G4 A4 B4'),
        'C': ('C3', 'G3 C4 E4', 'G4 C5 E5 D5 C5 G4 A4 E5'),
        'D': ('D3', 'A3 D4 F#4', 'A4 D5 F#5 E5 D5 A4 B4 D5'),
        'Am': ('A2', 'A3 C4 E4', 'A4 C5 E5 D5 C5 A4 B4 E5'),
    }
    patterns = [(1, 0, 1, 1, 0, 1, 0, 1), (1, 1, 0, 1, 1, 0, 1, 0), (1, 0, 1, 0, 1, 1, 0, 0), (1, 0, 0, 1, 0, 1, 1, 0)]
    for bar, chord in enumerate(prog):
        b = bar * 4
        low, mid, run = voices[chord]
        t.note(bass, b, low, 1.8, 0.6, 0.34, 0, 0.1)
        t.note(bass, b + 2.5, low, 1.2, 0.42, 0.28, 0, 0.1)
        for name in mid.split():
            t.put(pad(midi(name), 4 * t.beat, 0.5, 900, 1.1), b * t.beat, 0.07, 0, 0.5)
        names = run.split()
        inst, gain, pan = (kalimba, 0.3, -0.28) if bar % 8 < 6 else (marimba, 0.34, -0.2)
        for i, on in enumerate(patterns[bar % 4]):
            if on:
                t.note(inst, b + i * 0.5, names[i], 0.5, 0.5 + 0.14 * (i % 4 == 0), gain, pan, 0.4)
        if bar >= 4:
            for i in range(4):
                t.put(tick('shaker', 0.5 + 0.2 * (i % 2)), (b + i + 0.5) * t.beat, 0.13, 0.3, 0.2)
            t.put(tick('low', 0.5), (b + 1) * t.beat, 0.055, 0.2, 0.35)
            t.put(tick('block', 0.45), (b + 3) * t.beat, 0.045, -0.35, 0.35)
    theme = ('-:16 | B4:3 A4:1 | G4:4 | -:1 G4:1 A4:1 C5:1 | A4:4 | '
             'D5:2 B4:2 | E5:3 D5:1 | B4:4 | -:4 | E5:2 D5:1 C5:1 | G4:4 | A4:2 D5:2 | F#4:4 | '
             'E5:3 C5:1 | A4:4 | G4:2 E5:2 | D5:4 | B4:3 G4:1 | E4:4 | F#4:2 A4:2 | D5:4 | '
             'B4:4 | G4:3 A4:1 | C5:2 E5:2 | D5:4')
    melody(t, piano, 0, theme, 0.5, gain=0.68, pan=0.16, wet=0.45, loose=0.02)
    for bar, notes in ((7, 'A5 D6 F#6'), (15, 'D6 A5 F#5'), (23, 'A5 B5 D6')):
        for i, name in enumerate(notes.split()):
            t.note(celesta, bar * 4 + 2 + i * 0.5, name, 1, 0.3, 0.15, 0.5 - 0.3 * i, 0.8)
    return t, t.mix(2.1, 3000)


def forest_theme():
    """Pilzwald: Harfe im Sechsachteltakt, darüber eine Flöte. A-dorisch."""
    t = Track(108, 6 * 24)
    prog = ['Am', 'Am', 'G', 'G', 'D', 'D', 'Am', 'Am', 'F', 'F', 'C', 'C', 'G', 'G', 'Em', 'Em', 'Am', 'D', 'Am', 'D', 'F', 'G', 'Am', 'Am']
    arps = {
        'Am': ('A2', 'E3 A3 C4 E4 C4'), 'G': ('G2', 'D3 G3 B3 D4 B3'), 'D': ('D3', 'A3 D4 F#4 A4 F#4'),
        'F': ('F2', 'C3 F3 A3 C4 A3'), 'C': ('C3', 'G3 C4 E4 G4 E4'), 'Em': ('E2', 'B2 E3 G3 B3 G3'),
    }
    for bar, chord in enumerate(prog):
        b = bar * 6
        low, rest = arps[chord]
        t.note(harp, b, low, 3, 0.62, 0.52, -0.25, 0.35)
        for i, name in enumerate(rest.split()):
            t.note(harp, b + i + 1, name, 2, 0.4 + 0.07 * (i == 2), 0.44, -0.3 + i * 0.12, 0.4)
        for name in rest.split()[1:4]:
            t.put(pad(midi(name), 6 * t.beat, 0.45, 750, 1.5), b * t.beat, 0.07, 0, 0.6)
    line = ('-:12 | B4:3 D5:2 E5:1 | D5:6 | F#5:3 E5:2 D5:1 | A4:6 | C5:2 D5:1 E5:3 | A4:6 | '
            'A5:3 G5:2 F5:1 | C5:6 | E5:3 G5:2 E5:1 | D5:3 C5:3 | B4:3 D5:3 | G5:4 F#5:2 | E5:6 | -:6 | '
            'E5:2 C5:1 A4:3 | F#5:3 D5:3 | E5:3 A5:3 | F#5:6 | A5:2 G5:1 F5:3 | D5:3 B4:3 | A4:6 | -:6')
    melody(t, flute, 0, line, 0.5, gain=0.2, pan=0.2, wet=0.85, loose=0.025)
    for bar in (3, 7, 11, 15, 18, 23):
        scale = {'Am': 'A5 C6 E6', 'G': 'B5 D6 G6', 'D': 'A5 D6 F#6', 'C': 'G5 C6 E6', 'Em': 'B5 E6 G6'}[prog[bar]].split()
        for i, name in enumerate(scale):
            t.note(celesta, bar * 6 + 2 + i, name, 2, 0.34, 0.17, 0.55 - 0.35 * i, 0.9)
    return t, t.mix(3.6, 2600, 1.05)


def island_theme():
    """Wolkeninseln: weite Streicher in F-lydisch, Harfenläufe und ein warmes Thema."""
    t = Track(68, 4 * 20)
    prog = ['F', 'F', 'G', 'G', 'Am', 'Am', 'C', 'C', 'F', 'F', 'G', 'G', 'Em', 'Am', 'F', 'G', 'F', 'G', 'C', 'C']
    voices = {
        'F': ('F2', 'C4 E4 A4', 'F3 A3 C4 E4 G4 A4 C5 E5'), 'G': ('G2', 'B3 D4 A4', 'G3 B3 D4 G4 A4 B4 D5 G5'),
        'Am': ('A2', 'C4 E4 B4', 'A3 C4 E4 A4 B4 C5 E5 A5'), 'C': ('C3', 'C4 E4 G4', 'C4 E4 G4 B4 C5 D5 E5 G5'),
        'Em': ('E2', 'B3 E4 G4', 'E3 G3 B3 E4 G4 B4 D5 E5'),
    }
    for bar, chord in enumerate(prog):
        b = bar * 4
        low, mid, run = voices[chord]
        t.put(pad(midi(low), 4 * t.beat, 0.6, 500, 1.2), b * t.beat, 0.17, 0, 0.4)
        for name in mid.split():
            t.put(pad(midi(name), 4 * t.beat, 0.55, 1500, 1.4), b * t.beat, 0.1, 0, 0.7)
        names = run.split()
        if bar % 2 == 0:
            for i, name in enumerate(names):
                t.note(harp, b + i * 0.25, name, 1.5, 0.36 + 0.025 * i, 0.42, -0.6 + i * 0.16, 0.6)
        else:
            for i in (0, 3, 5, 2):
                t.note(harp, b + [0, 3, 5, 2].index(i), names[i], 1.5, 0.4, 0.36, 0.3 - i * 0.1, 0.6)
    line = ('-:8 | D5:3 B4:1 | A4:4 | C5:2 E5:2 | B4:4 | G4:2 C5:1 D5:1 | E5:4 | '
            'A5:3 G5:1 | E5:4 | D5:2 G5:2 | B4:4 | G5:3 E5:1 | C5:4 | A4:2 C5:2 | D5:4 | '
            'A5:2 G5:2 | B5:3 A5:1 | G5:4 | E5:4')

    def strings(note, dur, vel):
        return pad(note, dur, vel, 2400, 0.35)

    melody(t, strings, 0, line, 0.62, gain=0.17, wet=0.7, loose=0.02)
    melody(t, piano, 0, line, 0.4, gain=0.42, pan=0.1, wet=0.6)
    for bar in (1, 5, 9, 13, 17, 19):
        for i, step in enumerate((7, 5, 6)):
            t.note(celesta, bar * 4 + 1.5 + i * 0.75, midi(voices[prog[bar]][2].split()[step]) + 12, 2, 0.28, 0.15, -0.5 + i * 0.5, 0.95)
    return t, t.mix(4.4, 3600, 1.1)


def reef_theme():
    """Korallenriff: schwebendes E-Piano, dunkle Flächen und Tropfen. Alles klingt wie unter Wasser."""
    t = Track(60, 4 * 18)
    prog = ['Eb', 'Eb', 'Cm', 'Cm', 'Ab', 'Ab', 'Bb', 'Bb', 'Gm', 'Cm', 'Ab', 'Bb', 'Eb', 'Gm', 'Ab', 'Fm', 'Eb', 'Eb']
    voices = {
        'Eb': ('Eb2', 'G3 Bb3 D4 F4'), 'Cm': ('C2', 'G3 Bb3 D4 Eb4'), 'Ab': ('Ab1', 'G3 C4 Eb4 Bb4'),
        'Bb': ('Bb1', 'F3 Bb3 C4 F4'), 'Gm': ('G1', 'F3 Bb3 D4 G4'), 'Fm': ('F2', 'Ab3 C4 Eb4 G4'),
    }
    for bar, chord in enumerate(prog):
        b = bar * 4
        low, mid = voices[chord]
        t.note(bass, b, low if low[-1] != '1' else low[:-1] + '2', 3.4, 0.5, 0.33, 0, 0.15)
        names = mid.split()
        for i, name in enumerate(names):
            t.note(epiano, b + i * 0.09, name, 2.6, 0.4, 0.21, -0.35 + i * 0.22, 0.5)
            t.note(epiano, b + 2.5 + i * 0.02, name, 1.2, 0.24, 0.17, 0.35 - i * 0.2, 0.6)
            t.put(pad(midi(name), 4 * t.beat, 0.55, 620, 1.6), b * t.beat, 0.1, 0, 0.6)
    line = ('-:8 | G5:3 F5:1 | D5:4 | Eb5:2 C5:2 | G4:4 | F5:3 D5:1 | C5:4 | '
            'Bb4:2 D5:2 | G5:4 | Eb5:3 C5:1 | D5:4 | Bb5:3 G5:1 | F5:4 | Eb5:2 G5:2 | C5:4 | Bb4:4 | -:4')
    melody(t, celesta, 0, line, 0.42, gain=0.28, pan=0.12, wet=0.85, loose=0.03)
    pool = [midi(n) for n in ('Eb5', 'F5', 'G5', 'Bb5', 'C6', 'Eb6')]
    for k in range(46):
        beat = 4 + k * 1.44 + rng.uniform(-0.25, 0.25)
        note = pool[int(rng.integers(len(pool)))]
        side = rng.uniform(-0.8, 0.8)
        for echo in range(3):
            t.note(kalimba, beat + echo * 0.75, note, 0.5, 0.3 * 0.55 ** echo, 0.2, side * (-1) ** echo, 0.9)
    x = t.mix(4.6, 2100, 1.15)
    return t, np.stack([lowpass(c, 5200) for c in x])


def lute(note, dur, vel):
    """Gezupfte Darmsaite: kurz, knarzig und mit deutlichem Anschlag."""
    f = hz(note)
    t = np.arange(int(min(3, 1.1 + 90 / f) * SR)) / SR
    x = np.zeros_like(t)
    for n in range(1, 16):
        fn = n * f * (1 + 0.0002 * n * n)
        if fn > 9500:
            break
        x += np.sin(np.pi * n * 0.17) / n ** 0.95 * np.sin(2 * np.pi * fn * t + rng.uniform(0, 0.5)) * np.exp(-t * (2.1 + 0.8 * n) * (f / 330) ** 0.35)
    x += 0.12 * bandpass(rng.standard_normal(len(t)), 1500, 5000) * np.exp(-t * 190)
    return fade(x * vel, 0.0015)


def recorder(note, dur, vel):
    f = hz(note)
    t = np.arange(int((dur + 0.16) * SR)) / SR
    vibrato = 0.003 * np.clip((t - 0.3) * 2, 0, 1) * np.sin(2 * np.pi * 5.3 * t)
    phase = 2 * np.pi * np.cumsum(f * (1 + vibrato - 0.012 * np.exp(-t * 38))) / SR
    x = np.sin(phase) + 0.1 * np.sin(2 * phase) + 0.24 * np.sin(3 * phase) + 0.05 * np.sin(5 * phase)
    chiff = bandpass(rng.standard_normal(len(t)), f, min(f * 4, 10000)) * (0.035 + 0.3 * np.exp(-t * 55))
    env = (1 - np.exp(-t * 45)) * np.where(t < dur, 1, np.exp(-(t - dur) * 26))
    return fade((x + chiff) * env * vel, 0.02)


def drum(note, dur, vel):
    """Rahmentrommel, `note` ist die Tonhöhe des Fells."""
    f = hz(note)
    t = np.arange(int(0.7 * SR)) / SR
    x = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.5 * np.exp(-t * 40))) / SR) * np.exp(-t * 9)
    x += 0.35 * np.sin(2 * np.pi * f * 1.59 * t) * np.exp(-t * 16) + 0.2 * bandpass(rng.standard_normal(len(t)), 300, 2200) * np.exp(-t * 60)
    return fade(x * vel, 0.001)


def musicbox(note, dur, vel):
    return bars(note, dur, vel, [(1, 1, 1), (2.76, 0.2, 2), (5.4, 0.22 * vel, 3.2), (8.9, 0.08, 6)], 1.5, 0.1)


def sleighbells(vel):
    t = np.arange(int(0.4 * SR)) / SR
    x = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t * rng.uniform(11, 20)) for f in (5230, 6110, 6890, 7740, 8830))
    return fade(x * vel * 0.2, 0.002)


def castle_theme():
    """Burghof: ein Tanz im Dreiertakt für Laute, Blockflöte und Trommel. D-dorisch."""
    t = Track(104, 3 * 48)
    prog = (['Dm', 'C', 'Dm', 'Am'] + ['Dm', 'C', 'Dm', 'Dm']) * 2 + ['F', 'C', 'G', 'Dm', 'F', 'C', 'Am', 'Am'] * 2 + (['Dm', 'C', 'Dm', 'Am'] + ['Dm', 'C', 'Dm', 'Dm']) + ['Dm', 'C', 'G', 'Dm', 'F', 'C', 'Dm', 'Dm']
    voices = {
        'Dm': ('D3', 'A3 D4 F4 A4 F4'), 'C': ('C3', 'G3 C4 E4 G4 E4'), 'Am': ('A2', 'E3 A3 C4 E4 C4'),
        'F': ('F2', 'C3 F3 A3 C4 A3'), 'G': ('G2', 'D3 G3 B3 D4 B3'),
    }
    for bar, chord in enumerate(prog):
        b = bar * 3
        low, rest = voices[chord]
        t.note(lute, b, low, 1.5, 0.62, 0.5, -0.25, 0.3)
        for i, name in enumerate(rest.split()):
            t.note(lute, b + 0.5 + i * 0.5, name, 0.8, 0.38 + 0.08 * (i % 2), 0.36, -0.35 + i * 0.13, 0.35)
        if bar >= 8:
            t.note(drum, b, 'D3', 1, 0.5, 0.26, 0.15, 0.4)
            t.note(drum, b + 2, 'A3', 1, 0.3, 0.17, 0.25, 0.4)
            if bar % 4 == 3:
                t.note(drum, b + 2.5, 'A3', 1, 0.3, 0.15, 0.25, 0.4)
        if 16 <= bar < 32:
            for name in rest.split()[1:4]:
                t.put(pad(midi(name), 3 * t.beat, 0.4, 800, 0.8), b * t.beat, 0.055, 0, 0.5)
    first = ('A4:1.5 G4:0.5 F4:1 | E4:1 F4:1 G4:1 | A4:1.5 D5:0.5 C5:1 | A4:3 | A4:1.5 G4:0.5 F4:1 | E4:1 G4:1 E4:1 | D4:3 | -:3 | ')
    second = ('C5:1.5 D5:0.5 C5:1 | G4:2 C5:1 | B4:1.5 A4:0.5 G4:1 | A4:3 | C5:1.5 D5:0.5 F5:1 | E5:2 C5:1 | A4:3 | -:3 | ')
    third = ('C5:1.5 D5:0.5 F5:1 | G5:2 E5:1 | D5:1.5 E5:0.5 D5:1 | D5:3 | F5:1.5 E5:0.5 D5:1 | C5:1 E5:1 C5:1 | A4:3 | -:3 | ')
    last = ('D5:1.5 E5:0.5 F5:1 | E5:1 D5:1 C5:1 | B4:1.5 C5:0.5 D5:1 | A4:3 | A4:1 C5:1 F4:1 | G4:1.5 F4:0.5 E4:1 | D4:3 | -:3 ')
    up = lambda text: ' '.join(w if w[0] in '|-' else w.replace(w.split(':')[0][-1], str(int(w.split(':')[0][-1]) + 1), 1) for w in text.split())
    end = melody(t, lute, 24, up(first), 0.55, gain=0.4, pan=0.2, wet=0.4)
    end = melody(t, recorder, end, second, 0.5, gain=0.16, pan=0.2, wet=0.6, loose=0.018)
    end = melody(t, recorder, end, third, 0.55, gain=0.16, pan=0.2, wet=0.6, loose=0.018)
    end = melody(t, recorder, end, up(first), 0.5, gain=0.14, pan=0.2, wet=0.6, loose=0.018)
    melody(t, recorder, end, last, 0.5, gain=0.16, pan=0.2, wet=0.6, loose=0.018)
    melody(t, lute, 24 + 24 * 3, first, 0.4, gain=0.26, pan=-0.1, wet=0.4)
    return t, t.mix(2.4, 3000)


def winter_theme():
    """Winterdorf: Spieldose und Celesta über weichen Streichern, wie fallender Schnee. B-Dur."""
    t = Track(72, 4 * 24)
    prog = ['Bb', 'Gm', 'Eb', 'F', 'Bb', 'Gm', 'Eb', 'F', 'Gm', 'Dm', 'Eb', 'Bb', 'Cm', 'Gm', 'Eb', 'F', 'Bb', 'Dm', 'Eb', 'Bb', 'Eb', 'F', 'Bb', 'Bb']
    voices = {
        'Bb': ('Bb2', 'F3 Bb3 D4', 'Bb4 D5 F5 D5'), 'Gm': ('G2', 'G3 Bb3 D4', 'G4 Bb4 D5 Bb4'), 'Eb': ('Eb3', 'G3 Bb3 Eb4', 'G4 Bb4 Eb5 Bb4'),
        'F': ('F2', 'F3 A3 C4', 'A4 C5 F5 C5'), 'Dm': ('D3', 'F3 A3 D4', 'A4 D5 F5 D5'), 'Cm': ('C3', 'G3 C4 Eb4', 'G4 C5 Eb5 C5'),
    }
    for bar, chord in enumerate(prog):
        b = bar * 4
        low, mid, run = voices[chord]
        t.note(piano, b, low, 3.6, 0.42, 0.5, -0.15, 0.35)
        t.note(piano, b + 2, mid.split()[1], 1.8, 0.28, 0.4, -0.05, 0.35)
        for name in mid.split():
            t.put(pad(midi(name), 4 * t.beat, 0.5, 1000, 1.3), b * t.beat, 0.085, 0, 0.6)
        for i, name in enumerate(run.split() * 2):
            if (i + bar) % 5 != 4:
                t.note(musicbox, b + i * 0.5, name, 0.5, 0.26 + 0.1 * (i % 4 == 0), 0.17, 0.45 - 0.12 * i, 0.7)
        if bar >= 8 and bar < 20:
            for beat in range(4):
                t.put(sleighbells(0.5 if beat % 2 else 0.85), (b + beat) * t.beat, 0.1, -0.4, 0.5)
    line = ('-:16 | D5:3 C5:1 | Bb4:4 | G4:2 Bb4:2 | C5:4 | Bb4:2 D5:2 | F5:3 D5:1 | G5:2 Eb5:2 | D5:4 | '
            'Eb5:2 G5:2 | D5:4 | Bb4:2 C5:2 | A4:4 | D5:3 F5:1 | A5:4 | G5:2 Eb5:2 | F5:4 | G5:2 Bb5:2 | A5:2 F5:2 | Bb4:4 | -:4')
    melody(t, piano, 0, line, 0.5, gain=0.7, pan=0.08, wet=0.5, loose=0.02)
    melody(t, celesta, 0, line, 0.32, gain=0.16, pan=0.3, wet=0.9, loose=0.02)
    return t, t.mix(3.4, 4200, 1.05)


def space_theme():
    """Mondstation: langsame Flächen, ein Echo aus E-Piano-Tupfern und eine einsame Melodie. E-lydisch."""
    t = Track(64, 4 * 20)
    prog = ['E', 'E', 'F#', 'F#', 'C#m', 'C#m', 'B', 'B', 'A', 'A', 'E', 'E', 'F#m', 'F#m', 'B', 'B', 'E', 'F#', 'E', 'E']
    voices = {
        'E': ('E2', 'G#3 B3 F#4', 'E4 B4 F#5 G#5'), 'F#': ('F#2', 'A#3 C#4 G#4', 'F#4 C#5 G#5 A#5'), 'C#m': ('C#3', 'G#3 B3 E4', 'C#4 G#4 E5 B5'),
        'B': ('B2', 'F#3 A#3 D#4', 'B3 F#4 D#5 F#5'), 'A': ('A2', 'G#3 C#4 E4', 'A3 E4 C#5 G#5'), 'F#m': ('F#2', 'A3 C#4 E4', 'F#4 C#5 E5 A5'),
    }

    def glass(note, dur, vel):
        return pad(note, dur, vel, 3000, 0.9)

    for bar, chord in enumerate(prog):
        b = bar * 4
        low, mid, dots = voices[chord]
        t.put(pad(midi(low), 4 * t.beat, 0.7, 420, 1.5), b * t.beat, 0.2, 0, 0.3)
        for name in mid.split():
            t.put(pad(midi(name), 4 * t.beat, 0.55, 1300, 1.7), b * t.beat, 0.1, 0, 0.8)
        for i, name in enumerate(dots.split()):
            beat = b + [0, 0.75, 1.5, 2.75][i]
            for echo in range(4):
                t.note(epiano, beat + echo * 0.75, name, 0.4, 0.42 * 0.55 ** echo, 0.2, (-1) ** (echo + i) * (0.25 + 0.15 * echo), 0.7)
    line = ('-:8 | A#4:3 G#4:1 | F#4:4 | G#4:2 B4:2 | E5:4 | D#5:3 C#5:1 | F#4:4 | G#4:2 C#5:2 | E5:3 D#5:1 | '
            'B4:4 | -:4 | C#5:3 E5:1 | A4:4 | F#5:2 D#5:2 | B4:4 | G#5:4 | A#5:2 F#5:2 | G#5:4 | E5:4')
    melody(t, glass, 0, line, 0.6, gain=0.13, wet=0.9, loose=0.02)
    melody(t, celesta, 0, line, 0.3, gain=0.15, pan=0.2, wet=1.0, loose=0.03)
    return t, t.mix(5.2, 3400, 1.2)


def playroom_theme():
    """Kinderzimmer: ein verspieltes Stück für Spieldose, Marimba und Zupfbass. C-Dur."""
    t = Track(112, 4 * 32)
    prog = ['C', 'Am', 'F', 'G'] * 2 + ['C', 'Em', 'F', 'G', 'Am', 'F', 'G', 'C'] + ['F', 'C', 'Dm', 'G', 'F', 'C', 'D7', 'G'] + ['C', 'Em', 'F', 'G', 'Am', 'F', 'G', 'C']
    voices = {
        'C': ('C3', 'E4 G4 C5'), 'Am': ('A2', 'E4 A4 C5'), 'F': ('F2', 'F4 A4 C5'), 'G': ('G2', 'D4 G4 B4'),
        'Em': ('E3', 'E4 G4 B4'), 'Dm': ('D3', 'F4 A4 D5'), 'D7': ('D3', 'F#4 A4 C5'),
    }
    for bar, chord in enumerate(prog):
        b = bar * 4
        low, mid = voices[chord]
        names = mid.split()
        t.note(lute, b, low, 0.8, 0.6, 0.5, -0.1, 0.15)
        t.note(lute, b + 2, midi(low) + 7, 0.8, 0.45, 0.42, -0.1, 0.15)
        for i, name in enumerate((names[0], names[1], names[2], names[1])):
            t.note(marimba, b + i + 0.5, name, 0.4, 0.4, 0.24, -0.3 + 0.1 * i, 0.3)
        if bar >= 8:
            t.put(tick('block', 0.5), (b + 1) * t.beat, 0.05, 0.4, 0.3)
            t.put(tick('block', 0.6), (b + 3) * t.beat, 0.05, 0.4, 0.3)
            for i in range(8):
                t.put(tick('shaker', 0.35 + 0.25 * (i % 2)), (b + i * 0.5) * t.beat, 0.08, -0.4, 0.2)
    one = 'E5:1 G5:1 C6:1.5 G5:0.5 | B5:1 G5:1 E5:2 | F5:1 A5:1 C6:1 A5:1 | G5:3 -:1 | A5:1 C6:1 E6:1.5 C6:0.5 | A5:1 F5:1 C6:2 | B5:1 G5:1 D5:1 B4:1 | C5:3 -:1 | '
    two = 'A5:1.5 G5:0.5 F5:1 A5:1 | G5:1 E5:1 C5:2 | D5:1 F5:1 A5:1 F5:1 | G5:3 -:1 | A5:1.5 G5:0.5 F5:1 A5:1 | G5:1 C6:1 E6:2 | D6:1 C6:1 A5:1 F#5:1 | G5:3 -:1 | '
    end = melody(t, musicbox, 32, one, 0.5, gain=0.34, pan=0.1, wet=0.5)
    end = melody(t, musicbox, end, two, 0.5, gain=0.34, pan=0.1, wet=0.5)
    melody(t, musicbox, end, one, 0.5, gain=0.3, pan=0.1, wet=0.5)
    melody(t, piano, end, one, 0.4, gain=0.42, pan=-0.1, wet=0.4)
    melody(t, musicbox, 0, 'C6:0.5 G5:0.5 E5:1 -:2 | A5:0.5 E5:0.5 C5:1 -:2 | C6:0.5 A5:0.5 F5:1 -:2 | B5:0.5 G5:0.5 D5:1 -:2 | ' * 2, 0.4, gain=0.26, pan=0.2, wet=0.6)
    return t, t.mix(1.7, 4200, 0.8)


# ---------------------------------------------------------------- Umgebung

def looped(x, seconds, cross=3.0):
    """Blendet das Ende in den Anfang, damit die Schleife nahtlos ist. Der Ausklang wird wieder überlappt."""
    n, c = int(seconds * SR), int(cross * SR)
    ramp = np.sqrt(np.linspace(0, 1, c))
    out = x[:, : n + c].copy()
    out[:, :c] *= ramp
    out[:, n:] *= ramp[::-1]
    return out


def noise(n, lo, hi):
    return np.stack([bandpass(rng.standard_normal(n), lo, hi) for _ in range(2)])


def swell(n, period, low=0.35):
    t = np.arange(n) / SR
    s = 0.5 + 0.25 * np.sin(2 * np.pi * t / period + 1) + 0.25 * np.sin(2 * np.pi * t / (period * 0.43) + 2.6)
    return low + (1 - low) * np.clip(s, 0, 1) ** 1.5


def scatter(x, sound, at, gain, pan):
    i = int(at * SR)
    m = min(len(sound), x.shape[1] - i)
    if m > 0:
        x[0, i:i + m] += sound[:m] * gain * np.cos((pan + 1) * np.pi / 4)
        x[1, i:i + m] += sound[:m] * gain * np.sin((pan + 1) * np.pi / 4)


def chirp(points, dur, trill=0.0, rate=26):
    """Vogelstimme aus einer Tonhöhenlinie in Hertz"""
    t = np.arange(int(dur * SR)) / SR
    f = np.interp(t / dur, np.linspace(0, 1, len(points)), points)
    f = f * (1 + trill * np.sin(2 * np.pi * rate * t))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR)
    x += 0.12 * np.sin(4 * np.pi * np.cumsum(f) / SR)
    return x * np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 0.7


def bubble(f, dur):
    t = np.arange(int(dur * SR)) / SR
    return np.sin(2 * np.pi * np.cumsum(f * (1 + 1.4 * t / dur)) / SR) * np.exp(-t * 5 / dur) * (1 - np.exp(-t * 900))


def with_room(x, seconds, damp, wet):
    ir = room(seconds, damp)
    return x + wet * np.stack([fftconvolve(x[c], ir[c])[: x.shape[1]] for c in range(2)])


SECONDS = 40


def ambience(kind):
    n = int((SECONDS + 4) * SR)
    x = np.zeros((2, n))
    if kind == 'wald-tag':
        birds = np.zeros((2, n))
        songs = [
            lambda: [(chirp([3900, 4700, 4100], 0.1), k * 0.17) for k in range(int(rng.integers(3, 6)))],
            lambda: [(chirp([2900, 2500], 0.22), 0), (chirp([2350, 2300], 0.34), 0.28)],
            lambda: [(chirp([5200, 6100, 5000, 5900], 0.42, 0.05), 0)],
            lambda: [(chirp([3300, 3600 + 260 * k, 3200], 0.12), k * 0.15) for k in range(4)],
            lambda: [(chirp([1250, 1180], 0.3), 0), (chirp([1000, 985], 0.42), 0.4)],
        ]
        at = 0.6
        while at < SECONDS + 1:
            pan, loud = rng.uniform(-0.95, 0.95), rng.uniform(0.25, 1)
            for sound, off in songs[int(rng.integers(len(songs)))]():
                scatter(birds, sound, at + off, 0.05 * loud, pan)
            at += rng.uniform(0.7, 2.6)
        x += with_room(birds, 1.9, 4200, 0.75)
        x += noise(n, 180, 900) * swell(n, 13) * 0.016 + noise(n, 1500, 5000) * swell(n, 9, 0.15) * 0.0075
        for _ in range(420):
            scatter(x, bubble(rng.uniform(500, 1500), rng.uniform(0.03, 0.09)), rng.uniform(0, SECONDS + 3), rng.uniform(0.002, 0.009), rng.uniform(-0.9, -0.2))
    elif kind == 'wald-nacht':
        t = np.arange(n) / SR
        for f, rate, pan, loud in ((4350, 17, -0.7, 0.034), (4720, 14.5, 0.6, 0.03), (3950, 21, 0.1, 0.016)):
            gate = np.clip(np.sin(2 * np.pi * rate * t), 0, 1) ** 2 * (np.sin(2 * np.pi * t / rng.uniform(1.7, 2.6) + rng.uniform(0, 6)) > -0.15)
            gate = lowpass(gate.astype(float), 60)
            voice = np.sin(2 * np.pi * f * t) * gate * loud
            x += np.stack([voice * np.cos((pan + 1) * np.pi / 4), voice * np.sin((pan + 1) * np.pi / 4)])
        owls = np.zeros((2, n))
        for at, pan in ((5, -0.6), (17.5, 0.7), (30, -0.2)):
            for off, dur in ((0, 0.42), (0.75, 0.2), (1.02, 0.2), (1.32, 0.75)):
                scatter(owls, chirp([395, 420, 400], dur, 0.006, 6), at + off, 0.02, pan)
        x += with_room(owls, 3.4, 1800, 1.3)
        x += noise(n, 120, 620) * swell(n, 15) * 0.024
        for _ in range(300):
            scatter(x, bubble(rng.uniform(450, 1200), rng.uniform(0.03, 0.09)), rng.uniform(0, SECONDS + 3), rng.uniform(0.002, 0.008), rng.uniform(-0.9, -0.2))
    elif kind == 'inseln':
        x += noise(n, 140, 520) * swell(n, 11) * 0.05 + noise(n, 500, 1700) * swell(n, 7.3, 0.1) * 0.014
        chimes = np.zeros((2, n))
        at = 2.0
        while at < SECONDS + 1:
            pan = rng.uniform(-0.8, 0.8)
            for k in range(int(rng.integers(2, 6))):
                note = midi(('C6', 'D6', 'E6', 'G6', 'A6', 'C7')[int(rng.integers(6))])
                scatter(chimes, celesta(note, 1, 0.5), at + k * rng.uniform(0.1, 0.32), rng.uniform(0.004, 0.011), pan)
            at += rng.uniform(3.5, 7.5)
        x += with_room(chimes, 3.6, 5200, 1.2)
        water = noise(n, 900, 5200) * 0.0045
        x += water * np.array([[0.5], [1.0]])
    elif kind == 'riff':
        x += noise(n, 45, 190) * swell(n, 12) * 0.16 + noise(n, 190, 620) * swell(n, 8) * 0.07
        for _ in range(26):
            at, pan, base = rng.uniform(0, SECONDS + 2), rng.uniform(-0.9, 0.9), rng.uniform(260, 620)
            for k in range(int(rng.integers(4, 14))):
                scatter(x, bubble(base * rng.uniform(0.8, 1.7), rng.uniform(0.05, 0.14)), at + k * rng.uniform(0.05, 0.13), rng.uniform(0.008, 0.024), pan)
        whales = np.zeros((2, n))
        for at, line, dur, pan in ((8, [190, 240, 210, 280], 3.2, -0.5), (27, [260, 205, 235, 170], 3.8, 0.6)):
            scatter(whales, chirp(line, dur, 0.008, 5), at, 0.017, pan)
        x += with_room(whales, 5, 1100, 1.6)
        x = np.stack([lowpass(c, 1900) for c in x])
    elif kind == 'sturm':
        x += noise(n, 160, 700) * swell(n, 8, 0.3) * 0.09 + noise(n, 700, 2600) * swell(n, 5.3, 0.05) * 0.03
        t = np.arange(n) / SR
        for centre, period, pan in ((520, 11, -0.4), (690, 8.3, 0.5)):
            tone = centre * (1 + 0.16 * np.sin(2 * np.pi * t / period) + 0.05 * np.sin(2 * np.pi * t / 1.7))
            whistle = np.sin(2 * np.pi * np.cumsum(tone) / SR) * swell(n, period * 0.8, 0) ** 2
            whistle = whistle * lowpass(rng.standard_normal(n), 9) * 0.5
            x += np.stack([whistle * np.cos((pan + 1) * np.pi / 4), whistle * np.sin((pan + 1) * np.pi / 4)])
    elif kind == 'burg':
        far = np.zeros((2, n))
        at = 1.5
        while at < SECONDS + 1:
            pan = rng.uniform(-0.9, 0.9)
            for k in range(int(rng.integers(2, 5))):
                scatter(far, chirp([3300, 3900, 3100], 0.11), at + k * 0.17, 0.018 * rng.uniform(0.4, 1), pan)
            at += rng.uniform(2.2, 5.5)
        # Der Schmied hämmert irgendwo hinter der Mauer
        for start in (6, 7.1, 8.2, 9.3, 24, 25.1, 26.2):
            scatter(far, bars(midi('A5'), 1, 0.5, [(1, 1, 1), (2.7, 0.7, 1.4), (5.1, 0.4, 2.2)], 7, 0.2), start + rng.uniform(-0.05, 0.05), 0.035, 0.6)
        for start, pan in ((15, -0.5), (34, 0.3)):
            for k in range(6):
                scatter(far, layer((0, thud(150, 0.5, 0.09)), (0.004, rustle(900, 2600, 0.05, 0.5, 2))), start + k * 0.21 + 0.09 * (k % 2), 0.055, pan)
        x += with_room(far, 2.6, 2600, 0.9)
        x += noise(n, 160, 800) * swell(n, 12) * 0.022
        crackle = np.zeros((2, n))
        for _ in range(520):
            scatter(crackle, rustle(1200, 6500, rng.uniform(0.006, 0.02), 1, 1), rng.uniform(0, SECONDS + 3), rng.uniform(0.004, 0.02), rng.uniform(-0.7, 0.7))
        x += crackle + noise(n, 90, 260) * swell(n, 1.9, 0.6) * 0.012
    elif kind == 'winter':
        x += noise(n, 180, 620) * swell(n, 13) * 0.045 + noise(n, 900, 3200) * swell(n, 9, 0.05) * 0.009
        far = np.zeros((2, n))
        for start, pan in ((5, -0.7), (27, 0.7)):
            for k in range(16):
                scatter(far, sleighbells(0.6), start + k * 0.36, 0.05 * np.sin(np.pi * (k + 0.5) / 16), pan * (1 - k / 10))
        for start, name in ((13, 'F4'), (15, 'D4'), (17, 'F4')):
            scatter(far, bars(midi(name), 1, 0.5, [(0.5, 0.4, 0.4), (1, 1, 1), (1.2, 0.5, 1.2), (2, 0.5, 1.6), (3.01, 0.25, 2.6)], 0.9), start, 0.022, -0.3)
        x += with_room(far, 3.8, 3200, 1.2)
        for _ in range(26):
            scatter(x, rustle(700, 2800, rng.uniform(0.05, 0.12), 1, 3), rng.uniform(0, SECONDS + 3), rng.uniform(0.004, 0.012), rng.uniform(-0.8, 0.8))
    elif kind == 'weltraum':
        t = np.arange(n) / SR
        hum = sum(np.sin(2 * np.pi * f * t + p) * a for f, a, p in ((55, 1, 0), (110.4, 0.5, 1), (165.3, 0.22, 2), (221, 0.1, 3)))
        x += np.stack([hum, np.roll(hum, 400)]) * (0.8 + 0.2 * np.sin(2 * np.pi * t / 9)) * 0.022
        x += noise(n, 220, 900) * swell(n, 10) * 0.013
        signals = np.zeros((2, n))
        at = 2.0
        while at < SECONDS + 1:
            pan = rng.uniform(-0.8, 0.8)
            for k in range(int(rng.integers(2, 6))):
                f = float(rng.choice([880, 1108.7, 1318.5, 1760]))
                scatter(signals, chirp([f, f * float(rng.choice([1, 1, 1.12]))], 0.075), at + k * 0.13, 0.013, pan)
            at += rng.uniform(4, 8)
        for start, pan in ((11, 0.5), (31, -0.5)):
            voice = bandpass(rng.standard_normal(int(1.8 * SR)), 500, 2300)
            words = lowpass((rng.uniform(0, 1, 18) > 0.35).repeat(int(0.1 * SR)).astype(float), 24)[: len(voice)]
            scatter(signals, voice[: len(words)] * words, start, 0.012, pan)
        x += with_room(signals, 3, 2600, 0.8)
    elif kind == 'zimmer':
        clicks = np.zeros((2, n))
        for k in range(SECONDS + 4):
            tock = layer((0, wood(1500 if k % 2 else 1240, 0.5, 0.1, 0.06)))
            scatter(clicks, tock, k + 0.02, 0.05, -0.55)
        x += with_room(clicks, 0.7, 2600, 0.6)
        outside = np.zeros((2, n))
        at = 1.0
        while at < SECONDS + 1:
            for k in range(int(rng.integers(2, 6))):
                scatter(outside, chirp([3500, 4200, 3300], 0.1), at + k * 0.16, 0.016 * rng.uniform(0.4, 1), 0.4)
            at += rng.uniform(2.5, 6)
        x += np.stack([lowpass(c, 2600) for c in with_room(outside, 1.2, 2200, 0.7)])
        # Die Holzeisenbahn rollt über die Schienenstöße
        for k in range(int((SECONDS + 3) / 0.62)):
            pan = 0.8 * np.sin(2 * np.pi * k * 0.62 / 20)
            for off in (0, 0.13):
                scatter(x, wood(420, 0.4, 0.6, 0.12), k * 0.62 + off, 0.016, pan)
        x += noise(n, 200, 520) * swell(n, 20, 0.7) * 0.007 + noise(n, 90, 300) * 0.006
    return looped(x, SECONDS)


# ---------------------------------------------------------------- Geräusche

def wood(f, vel=1.0, body=1.0, dur=0.32):
    """Zwei Holzklötzchen, die sich treffen: Eigentöne eines freien Stabs mit schneller Dämpfung."""
    t = np.arange(int(dur * SR)) / SR
    x = np.zeros_like(t)
    for ratio, amp, decay in ((1, 1, 42), (2.756, 0.62, 66), (5.404, 0.34, 105), (8.93, 0.16, 150)):
        x += amp * np.sin(2 * np.pi * f * ratio * rng.uniform(0.99, 1.01) * t + rng.uniform(0, 1)) * np.exp(-t * decay)
    x += body * 0.7 * np.sin(2 * np.pi * f * 0.23 * t) * np.exp(-t * 34)
    x += 0.35 * bandpass(rng.standard_normal(len(t)), 1400, 7000) * np.exp(-t * 330)
    return fade(x * vel, 0.0008)


def layer(*parts):
    n = max(int(at * SR) + len(s) for at, s in parts)
    x = np.zeros(n)
    for at, s in parts:
        i = int(at * SR)
        x[i:i + len(s)] += s
    return x


def rustle(lo, hi, dur, vel, grains=9):
    t = np.arange(int(dur * SR)) / SR
    env = sum(np.exp(-((t - rng.uniform(min(0.01, dur * 0.3), dur * 0.7)) / rng.uniform(0.006, 0.02)) ** 2) * rng.uniform(0.3, 1) for _ in range(grains))
    return fade(bandpass(rng.standard_normal(len(t)), lo, hi) * env * vel)


def thud(f, vel, dur=0.2):
    t = np.arange(int(dur * SR)) / SR
    return fade(np.sin(2 * np.pi * np.cumsum(f * (1 + 0.8 * np.exp(-t * 50))) / SR) * np.exp(-t * 26) * vel)


def effects():
    sounds = {}
    for i, f in enumerate((690, 760, 640, 725)):
        sounds[f'setzen-{i + 1}'] = layer((0, wood(f, 0.95)), (0.021, wood(f * 1.21, 0.3, 0.3)))
    sounds['nehmen'] = layer((0, wood(980, 0.42, 0.2)), (0.045, wood(1180, 0.3, 0.1)))
    sounds['loeschen'] = layer((0, wood(620, 0.5)), (0.07, wood(520, 0.34)), (0.13, wood(430, 0.2)))
    sounds['nein'] = layer((0, wood(250, 0.55, 1.2)), (0.1, wood(225, 0.45, 1.2)))
    sounds['klick'] = wood(1450, 0.3, 0.05, 0.12)
    sounds['drehen'] = wood(1120, 0.24, 0.1, 0.14)
    sounds['hurra'] = layer(*[(k * 0.085, marimba(midi(n), 1, 0.5) * 0.6) for k, n in enumerate(('G4', 'B4', 'D5', 'G5'))], (0.34, celesta(midi('D6'), 1, 0.4) * 0.3))
    for i in range(3):
        fall = [(rng.uniform(0, 0.5) ** 1.4 * 1.4, wood(rng.uniform(420, 980), rng.uniform(0.25, 0.8))) for _ in range(5 + 3 * i)]
        sounds[f'poltern-{i + 1}'] = layer(*fall)
    for i in range(3):
        sounds[f'schritt-wiese-{i + 1}'] = layer((0, thud(82, 0.4)), (0, rustle(1100, 5200, 0.17, 0.55)))
        sounds[f'schritt-stein-{i + 1}'] = layer((0, thud(120, 0.4, 0.12)), (0.004, rustle(1500, 4800, 0.07, 0.7, 4)))
        sounds[f'schritt-holz-{i + 1}'] = layer((0, thud(105, 0.45)), (0, wood(rng.uniform(290, 340), 0.34, 0.8, 0.2)))
        sounds[f'schritt-sand-{i + 1}'] = lowpass(layer((0, thud(70, 0.42)), (0, rustle(400, 2100, 0.24, 0.75, 14))), 1700)
    t = np.arange(int(5.4 * SR)) / SR
    envelope = np.clip(t / 0.6, 0, 1) * np.clip((5.4 - t) / 1.6, 0, 1)
    tremble = 0.65 + 0.35 * lowpass(rng.standard_normal(len(t)), 5) / 0.02
    sounds['beben'] = fade((lowpass(rng.standard_normal(len(t)), 75) * 3 + bandpass(rng.standard_normal(len(t)), 75, 320) * 0.7) * envelope * np.clip(tremble, 0.2, 1.4))
    t = np.arange(int(1.9 * SR)) / SR
    knocks = 0.6 + 0.4 * np.sin(2 * np.pi * np.cumsum(6.5 - 1.5 * t) / SR)
    sounds['rollen'] = fade((bandpass(rng.standard_normal(len(t)), 90, 420) * 1.6 + bandpass(rng.standard_normal(len(t)), 420, 1500) * 0.3) * knocks * np.clip(t / 0.15, 0, 1) * np.clip((1.9 - t) / 1.1, 0, 1))
    for i in range(3):
        grains = [(rng.uniform(0, 0.13), rustle(1400, 6800, rng.uniform(0.012, 0.03), rng.uniform(0.3, 0.9), 1)) for _ in range(12)]
        sounds[f'schritt-schnee-{i + 1}'] = layer((0, thud(75, 0.3)), (0, rustle(600, 2600, 0.2, 0.4, 12)), *grains)
        f = rng.uniform(300, 360)
        sounds[f'schritt-metall-{i + 1}'] = layer((0, thud(95, 0.4, 0.14)), (0, bars(69 + 12 * np.log2(f / 440), 1, 0.22, [(1, 1, 1), (2.76, 0.6, 1.3), (5.4, 0.35, 1.9)], 13)), (0, rustle(1800, 5200, 0.04, 0.3, 2)))
        sounds[f'schritt-teppich-{i + 1}'] = lowpass(layer((0, thud(88, 0.6, 0.16)), (0, rustle(300, 1500, 0.14, 0.4, 8))), 1300)
    sounds['sprung'] = rustle(500, 2600, 0.2, 0.4, 5)
    sounds['landung'] = layer((0, thud(62, 0.9, 0.3)), (0.01, rustle(700, 3400, 0.2, 0.5)))
    return sounds


# ---------------------------------------------------------------- Schreiben

def write(name, x, loudness=None, bitrate='4', mono=False):
    x = np.atleast_2d(x)
    peak = np.abs(x).max()
    x = x / peak * 0.7
    with tempfile.TemporaryDirectory(prefix='klang-') as folder:
        return encode(os.path.join(folder, 'ton.wav'), name, x, loudness, bitrate, mono)


def encode(path, name, x, loudness, bitrate, mono):
    with wave.open(path, 'wb') as f:
        f.setnchannels(x.shape[0])
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes((x.T * 32767).astype('<i2').tobytes())
    gain = []
    if loudness is not None:
        probe = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
        measured = float(probe.rsplit('I:', 1)[1].split('LUFS')[0])
        gain = ['-af', f'volume={loudness - measured:.2f}dB,alimiter=limit=0.89:level=false']
    target = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, *gain, *(['-ac', '1'] if mono else []), '-codec:a', 'libmp3lame', '-q:a', bitrate, '-map_metadata', '-1', target], check=True)
    return os.path.getsize(target)


THEMES = {'start': start_theme, 'bauen': build_theme, 'wald': forest_theme, 'inseln': island_theme, 'riff': reef_theme, 'burg': castle_theme, 'winter': winter_theme, 'weltraum': space_theme, 'zimmer': playroom_theme}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    wanted = sys.argv[1:]
    for name, compose in THEMES.items():
        if wanted and name not in wanted:
            continue
        track, audio = compose()
        print(f'musik-{name}: Schleife {track.length:.3f} s, {write(f"musik-{name}", audio, -19) // 1024} KB', flush=True)
    for kind in ('wald-tag', 'wald-nacht', 'inseln', 'riff', 'sturm', 'burg', 'winter', 'weltraum', 'zimmer'):
        if not wanted or f'umgebung-{kind}' in wanted:
            print(f'umgebung-{kind}: Schleife {SECONDS} s, {write(f"umgebung-{kind}", ambience(kind), -30, "6") // 1024} KB', flush=True)
    if not wanted or 'effekte' in wanted:
        total = sum(write(f'effekt-{name}', sound, None, '5', True) for name, sound in effects().items())
        print(f'Geräusche: {total // 1024} KB')
