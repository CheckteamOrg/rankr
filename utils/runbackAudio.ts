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

// Palette C: Warm Analog (mellow sine voices, warm 0.84x pitch shift)
const WARM_BASE = 0.84;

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
  osc.frequency.setValueAtTime(520 * WARM_BASE, now);
  osc.frequency.exponentialRampToValueAtTime(740 * WARM_BASE, now + 0.09);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.06, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.18);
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
  osc.frequency.setValueAtTime(140 * WARM_BASE, now);
  osc.frequency.exponentialRampToValueAtTime(320 * WARM_BASE, now + 0.28);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.095, now + 0.09);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.38);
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

  // Soft muted pluck
  const snap = ctx.createOscillator();
  const snapGain = ctx.createGain();
  snap.type = "sine";
  snap.frequency.setValueAtTime(260 * WARM_BASE, now);
  snap.frequency.exponentialRampToValueAtTime(580 * WARM_BASE, now + 0.09);
  snapGain.gain.setValueAtTime(0.0001, now);
  snapGain.gain.linearRampToValueAtTime(0.1, now + 0.018);
  snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
  snap.connect(snapGain);
  snapGain.connect(ctx.destination);
  snap.start(now);
  snap.stop(now + 0.15);

  // Mellow warm bell overtone (champion chord applied globally)
  const notes = [587.33, 739.99, 880.0, 1174.66];

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = now + 0.05 + idx * 0.048;
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * WARM_BASE, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.075, start + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.62);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.65);
  });
}
