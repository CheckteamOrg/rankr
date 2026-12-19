"use client";

import type { RunbackEdition } from "@/utils/runbackEngine";

const MUTE_STORAGE_KEY = "rankr_runback_muted";
const MUSIC_TARGET_GAIN = 0.22;
const FADE_IN_MS = 900;
const RESTART_FADE_IN_MS = 450;
const RESTART_FADE_OUT_MS = 220;

export interface RunbackTrackMeta {
  url: string;
  artist: string;
}

const STANDARD_TRACKS: RunbackTrackMeta[] = [
  { url: "/audio/runback-monume-1.mp3", artist: "MONUME" },
  { url: "/audio/runback-monume-2.mp3", artist: "MONUME" },
];

const FINALIST_TRACK: RunbackTrackMeta = {
  url: "/audio/runback-nickpanek.mp3",
  artist: "Nick Panek",
};

let audioCtx: AudioContext | null = null;
let activeAudio: HTMLAudioElement | null = null;
let activeFadeRaf: number | null = null;
let prewarmedStandardAudio: {
  track: RunbackTrackMeta;
  audio: HTMLAudioElement;
} | null = null;
let prewarmedFinalistAudio: HTMLAudioElement | null = null;
let isMusicDesired = false;
let desiredFinalist = false;
let isMusicPlaying = false;
let activeTrack: RunbackTrackMeta | null = null;
let musicSessionId = 0;
let unlockListenerAttached = false;

function pickTrack(finalist: boolean): RunbackTrackMeta {
  if (finalist) return FINALIST_TRACK;
  const idx = Math.floor(Math.random() * STANDARD_TRACKS.length);
  return STANDARD_TRACKS[idx] ?? STANDARD_TRACKS[0];
}

export function getActiveRunbackTrack(): RunbackTrackMeta | null {
  return activeTrack;
}

function createStreamingAudio(url: string): HTMLAudioElement {
  const el = new window.Audio();
  el.preload = "auto";
  el.loop = false;
  el.src = url;
  return el;
}

export function prewarmRunbackAudio(): void {
  if (typeof window === "undefined" || getRunbackMuted()) return;
  if (!prewarmedStandardAudio) {
    const track = pickTrack(false);
    const audio = createStreamingAudio(track.url);
    try {
      audio.load();
    } catch {}
    prewarmedStandardAudio = { track, audio };
  }
  if (!prewarmedFinalistAudio) {
    const audio = createStreamingAudio(FINALIST_TRACK.url);
    try {
      audio.load();
    } catch {}
    prewarmedFinalistAudio = audio;
  }
}

function cancelActiveFade() {
  if (activeFadeRaf !== null && typeof window !== "undefined") {
    window.cancelAnimationFrame(activeFadeRaf);
    activeFadeRaf = null;
  }
}

function setSafeVolume(el: HTMLAudioElement, vol: number) {
  try {
    el.volume = Math.max(0, Math.min(1, vol));
  } catch {}
}

function fadeAudioVolume(
  el: HTMLAudioElement,
  from: number,
  to: number,
  durationMs: number,
  onDone?: () => void,
  trackActiveRaf = false
) {
  if (typeof window === "undefined" || durationMs <= 0) {
    setSafeVolume(el, to);
    onDone?.();
    return;
  }
  if (trackActiveRaf) cancelActiveFade();
  setSafeVolume(el, from);
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / durationMs);
    setSafeVolume(el, from + (to - from) * t);
    if (t < 1) {
      const id = window.requestAnimationFrame(step);
      if (trackActiveRaf) activeFadeRaf = id;
    } else {
      if (trackActiveRaf) activeFadeRaf = null;
      onDone?.();
    }
  };
  const id = window.requestAnimationFrame(step);
  if (trackActiveRaf) activeFadeRaf = id;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  return audioCtx;
}

function unlockSfxAudioContext(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
}

export function getRunbackMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setRunbackMuted(muted: boolean): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
    } catch {}
  }
  if (muted) {
    fadeOutAndStopNodes(320);
  } else {
    unlockSfxAudioContext();
    if (isMusicDesired) {
      if (activeAudio && !activeAudio.ended) {
        activeAudio.muted = false;
        isMusicPlaying = true;
        const fromVol = Math.min(MUSIC_TARGET_GAIN, activeAudio.volume || 0.001);
        void activeAudio.play().catch(() => {
          attachFirstInteractionUnlock();
        });
        fadeAudioVolume(activeAudio, fromVol, MUSIC_TARGET_GAIN, 450, undefined, true);
      } else {
        void startRunbackMusic({ finalist: desiredFinalist });
      }
    }
  }
}

function stopActiveMusicNodes() {
  cancelActiveFade();
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {}
    activeAudio = null;
  }
  isMusicPlaying = false;
}

function detachAndQuickFadeCurrent() {
  cancelActiveFade();
  const oldAudio = activeAudio;
  activeAudio = null;
  isMusicPlaying = false;
  if (!oldAudio) return;

  oldAudio.onended = null;
  const startVol = oldAudio.volume || MUSIC_TARGET_GAIN;
  fadeAudioVolume(
    oldAudio,
    startVol,
    0.0001,
    RESTART_FADE_OUT_MS,
    () => {
      try {
        oldAudio.pause();
        oldAudio.currentTime = 0;
      } catch {}
    },
    false
  );
}

function attachFirstInteractionUnlock() {
  if (unlockListenerAttached || typeof window === "undefined") return;
  unlockListenerAttached = true;
  const unlock = () => {
    unlockListenerAttached = false;
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
    if (isMusicDesired && !getRunbackMuted()) {
      unlockSfxAudioContext();
      void startRunbackMusic({ finalist: desiredFinalist });
    }
  };
  window.addEventListener("pointerdown", unlock, { once: true, passive: true });
  window.addEventListener("keydown", unlock, { once: true });
}

export async function startRunbackMusic(options?: {
  finalist?: boolean;
  restart?: boolean;
}): Promise<RunbackTrackMeta | null> {
  if (typeof window === "undefined") return null;
  const finalist = options?.finalist ?? desiredFinalist;
  const restart = Boolean(options?.restart);
  isMusicDesired = true;
  desiredFinalist = finalist;

  if (restart) {
    detachAndQuickFadeCurrent();
  }

  if (!restart && isMusicPlaying && activeAudio && activeTrack) {
    return activeTrack;
  }

  let chosenTrack: RunbackTrackMeta;
  let audio: HTMLAudioElement;

  if (finalist) {
    chosenTrack = FINALIST_TRACK;
    if (prewarmedFinalistAudio) {
      audio = prewarmedFinalistAudio;
      prewarmedFinalistAudio = null;
    } else {
      audio = createStreamingAudio(chosenTrack.url);
    }
  } else if (prewarmedStandardAudio) {
    chosenTrack = prewarmedStandardAudio.track;
    audio = prewarmedStandardAudio.audio;
    prewarmedStandardAudio = null;
  } else {
    chosenTrack = pickTrack(false);
    audio = createStreamingAudio(chosenTrack.url);
  }

  activeTrack = chosenTrack;
  if (getRunbackMuted()) return chosenTrack;
  unlockSfxAudioContext();

  const sessionId = ++musicSessionId;
  activeAudio = audio;
  isMusicPlaying = true;
  audio.loop = false;
  audio.muted = false;
  try {
    audio.currentTime = 0;
  } catch {}
  setSafeVolume(audio, 0.001);

  audio.onended = () => {
    if (activeAudio === audio) {
      activeAudio = null;
      isMusicPlaying = false;
    }
  };

  try {
    await audio.play();
    if (
      sessionId !== musicSessionId ||
      activeAudio !== audio ||
      !isMusicDesired ||
      getRunbackMuted()
    ) {
      try {
        audio.pause();
      } catch {}
      return chosenTrack;
    }
    fadeAudioVolume(
      audio,
      0.001,
      MUSIC_TARGET_GAIN,
      restart ? RESTART_FADE_IN_MS : FADE_IN_MS,
      undefined,
      true
    );
  } catch (err) {
    if (activeAudio === audio) {
      activeAudio = null;
      isMusicPlaying = false;
    }
    if (err instanceof DOMException && err.name === "NotAllowedError") {
      attachFirstInteractionUnlock();
    }
  }

  return chosenTrack;
}

function fadeOutAndStopNodes(fadeMs = 800): void {
  cancelActiveFade();
  if (!activeAudio) {
    isMusicPlaying = false;
    return;
  }
  const el = activeAudio;
  const startVol = el.volume || MUSIC_TARGET_GAIN;
  fadeAudioVolume(
    el,
    startVol,
    0.0001,
    fadeMs,
    () => {
      if (!isMusicDesired || getRunbackMuted()) {
        try {
          el.pause();
        } catch {}
        if (activeAudio === el && !isMusicDesired) {
          try {
            el.currentTime = 0;
          } catch {}
          activeAudio = null;
        }
        isMusicPlaying = false;
      }
    },
    true
  );
}

export function stopRunbackMusic(fadeMs = 800): void {
  isMusicDesired = false;
  musicSessionId++;
  activeTrack = null;
  fadeOutAndStopNodes(fadeMs);
}

export function playBeatTickSfx(): void {
  if (getRunbackMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume();
  }
  if (ctx.state !== "running") return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(560, now);
  osc.frequency.exponentialRampToValueAtTime(820, now + 0.085);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.15, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.18);

  const shimmer = ctx.createOscillator();
  const shimmerGain = ctx.createGain();
  shimmer.type = "triangle";
  shimmer.frequency.setValueAtTime(1120, now);
  shimmer.frequency.exponentialRampToValueAtTime(1640, now + 0.085);
  shimmerGain.gain.setValueAtTime(0.0001, now);
  shimmerGain.gain.linearRampToValueAtTime(0.05, now + 0.012);
  shimmerGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
  shimmer.connect(shimmerGain);
  shimmerGain.connect(ctx.destination);
  shimmer.start(now);
  shimmer.stop(now + 0.15);
}

function playFormantChoir(
  ctx: AudioContext,
  start: number,
  duration: number,
  chord: number[],
  peakGain: number
): void {
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.0001, start);
  bus.gain.linearRampToValueAtTime(peakGain, start + 0.28);
  bus.gain.setValueAtTime(peakGain * 0.88, start + duration * 0.42);
  bus.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  bus.connect(ctx.destination);

  const formants = [
    { freq: 730, q: 4.8, gain: 1.0 },
    { freq: 1090, q: 6.2, gain: 0.68 },
    { freq: 2440, q: 8.5, gain: 0.26 },
  ];
  const filters = formants.map((f) => {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(f.freq, start);
    bp.Q.setValueAtTime(f.q, start);
    const fg = ctx.createGain();
    fg.gain.setValueAtTime(f.gain, start);
    bp.connect(fg);
    fg.connect(bus);
    return bp;
  });

  const vibrato = ctx.createOscillator();
  const vibratoDepth = ctx.createGain();
  vibrato.type = "sine";
  vibrato.frequency.setValueAtTime(5.4, start);
  vibratoDepth.gain.setValueAtTime(3.0, start);
  vibrato.connect(vibratoDepth);
  vibrato.start(start);
  vibrato.stop(start + duration + 0.05);

  for (const freq of chord) {
    for (const detune of [-7, 7]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(freq, start);
      o.detune.setValueAtTime(detune, start);
      vibratoDepth.connect(o.frequency);
      g.gain.setValueAtTime(0.11, start);
      o.connect(g);
      for (const bp of filters) g.connect(bp);
      o.start(start);
      o.stop(start + duration + 0.05);
    }
  }
}

function playBellNotes(
  ctx: AudioContext,
  start: number,
  notes: { freq: number; offset: number; dur: number; peak: number; type?: OscillatorType }[]
): void {
  for (const n of notes) {
    const t = start + n.offset;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = n.type ?? "sine";
    o.frequency.setValueAtTime(n.freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(n.peak, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + n.dur + 0.02);
  }
}

export function playCardArriveSfx(edition: RunbackEdition = "standard"): void {
  if (getRunbackMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().then(() => {
      if (ctx.state === "running") {
        playCardArriveSfx(edition);
      }
    });
    return;
  }
  if (ctx.state !== "running") return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.exponentialRampToValueAtTime(380, now + 0.26);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.22, now + 0.07);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.38);

  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = "sine";
  sub.frequency.setValueAtTime(75, now);
  sub.frequency.exponentialRampToValueAtTime(55, now + 0.18);
  subGain.gain.setValueAtTime(0.0001, now);
  subGain.gain.linearRampToValueAtTime(0.16, now + 0.025);
  subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
  sub.connect(subGain);
  subGain.connect(ctx.destination);
  sub.start(now);
  sub.stop(now + 0.24);

  const start = now + 0.05;
  if (edition === "champion") {
    playFormantChoir(ctx, start + 0.18, 1.55, [329.63, 392.0, 523.25, 659.25], 0.16);
    playBellNotes(ctx, start, [
      { freq: 523.25, offset: 0.0, dur: 0.42, peak: 0.065, type: "triangle" },
      { freq: 659.25, offset: 0.06, dur: 0.44, peak: 0.06, type: "triangle" },
      { freq: 783.99, offset: 0.12, dur: 0.48, peak: 0.055, type: "triangle" },
      { freq: 1046.5, offset: 0.18, dur: 0.55, peak: 0.05 },
      { freq: 1318.5, offset: 0.24, dur: 0.6, peak: 0.042 },
      { freq: 1567.98, offset: 0.3, dur: 0.7, peak: 0.036 },
      { freq: 2093.0, offset: 0.37, dur: 0.8, peak: 0.03 },
    ]);
  } else if (edition === "runner_up") {
    playFormantChoir(ctx, start, 1.65, [293.66, 369.99, 440.0, 587.33], 0.14);
    playBellNotes(ctx, start, [
      { freq: 1567.98, offset: 0.14, dur: 0.45, peak: 0.032 },
      { freq: 2093.0, offset: 0.28, dur: 0.55, peak: 0.028 },
      { freq: 2637.02, offset: 0.44, dur: 0.65, peak: 0.022 },
    ]);
  }
}

export function playCardFlipSfx(_edition: RunbackEdition = "standard"): void {
  void _edition;
  if (getRunbackMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume();
  }
  if (ctx.state !== "running") return;
  const now = ctx.currentTime;

  const scheduleVoice = (
    type: OscillatorType,
    freq: number,
    offsetSec: number,
    durationSec: number,
    peakGain: number
  ) => {
    const start = now + offsetSec;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peakGain, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  };

  // Opening tactile pop
  const pop = ctx.createOscillator();
  const popGain = ctx.createGain();
  pop.type = "triangle";
  pop.frequency.setValueAtTime(240, now);
  pop.frequency.exponentialRampToValueAtTime(720, now + 0.055);
  popGain.gain.setValueAtTime(0.0001, now);
  popGain.gain.linearRampToValueAtTime(0.22, now + 0.008);
  popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
  pop.connect(popGain);
  popGain.connect(ctx.destination);
  pop.start(now);
  pop.stop(now + 0.09);

  const fanfare = [
    { f: 523.25, t: 0.02, d: 0.22 },
    { f: 659.25, t: 0.09, d: 0.24 },
    { f: 783.99, t: 0.16, d: 0.28 },
    { f: 1046.5, t: 0.24, d: 0.65 },
  ];

  for (const step of fanfare) {
    scheduleVoice("triangle", step.f, step.t, step.d, 0.17);
    scheduleVoice("sine", step.f * 2, step.t, step.d * 0.85, 0.08);
  }
}
