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

let cachedFlickNoiseBuffer: AudioBuffer | null = null;

function getFlickNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (
    cachedFlickNoiseBuffer &&
    cachedFlickNoiseBuffer.sampleRate === ctx.sampleRate
  ) {
    return cachedFlickNoiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.11));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = Math.pow(1 - i / length, 1.8);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  cachedFlickNoiseBuffer = buffer;
  return buffer;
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

export function playCardArriveSfx(): void {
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
}

export function playCardFlipSfx(edition: RunbackEdition = "standard"): void {
  if (getRunbackMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume();
  }
  if (ctx.state !== "running") return;
  const now = ctx.currentTime;

  // 1. Crisp card-flick / foil whoosh
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = getFlickNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.setValueAtTime(1.6, now);
  bp.frequency.setValueAtTime(1800, now);
  bp.frequency.exponentialRampToValueAtTime(4400, now + 0.1);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.linearRampToValueAtTime(0.24, now + 0.012);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
  noiseSrc.connect(bp);
  bp.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noiseSrc.start(now);
  noiseSrc.stop(now + 0.12);

  const snap = ctx.createOscillator();
  const snapGain = ctx.createGain();
  snap.type = "triangle";
  snap.frequency.setValueAtTime(340, now);
  snap.frequency.exponentialRampToValueAtTime(940, now + 0.075);
  snapGain.gain.setValueAtTime(0.0001, now);
  snapGain.gain.linearRampToValueAtTime(0.18, now + 0.01);
  snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
  snap.connect(snapGain);
  snapGain.connect(ctx.destination);
  snap.start(now);
  snap.stop(now + 0.12);

  // 2. Crystalline bell arpeggio (edition-aware)
  const notes =
    edition === "champion"
      ? [739.99, 932.33, 1108.73, 1396.91, 1479.98, 1864.66]
      : edition === "runner_up"
      ? [659.25, 830.61, 987.77, 1244.51, 1479.98]
      : [587.33, 739.99, 880.0, 1108.73, 1318.51];
  const stepSec = edition === "champion" ? 0.042 : 0.044;

  notes.forEach((freq, idx) => {
    const start = now + 0.03 + idx * stepSec;

    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(freq, start);
    bodyGain.gain.setValueAtTime(0.0001, start);
    bodyGain.gain.linearRampToValueAtTime(0.14, start + 0.008);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.58);
    body.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    body.start(start);
    body.stop(start + 0.6);

    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    overtone.type = "sine";
    overtone.frequency.setValueAtTime(freq * 2, start);
    overtoneGain.gain.setValueAtTime(0.0001, start);
    overtoneGain.gain.linearRampToValueAtTime(0.085, start + 0.008);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
    overtone.connect(overtoneGain);
    overtoneGain.connect(ctx.destination);
    overtone.start(start);
    overtone.stop(start + 0.44);
  });

  // 3. High-frequency foil sparkle glints
  const glints = [
    { freq: 2637.02, offset: 0.17 },
    { freq: 3520.0, offset: 0.255 },
  ];
  for (const glint of glints) {
    const start = now + glint.offset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(glint.freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.085, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.34);
  }
}
