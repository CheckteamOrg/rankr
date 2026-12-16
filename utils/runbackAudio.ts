"use client";

import type { RunbackEdition } from "@/utils/runbackEngine";

const MUTE_STORAGE_KEY = "rankr_runback_muted";
const MUSIC_TARGET_GAIN = 0.22;
const FADE_IN_SEC = 0.9;
const RESTART_FADE_OUT_SEC = 0.22;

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
let musicGain: GainNode | null = null;
let musicSource: AudioBufferSourceNode | null = null;
let synthNodes: OscillatorNode[] = [];
let synthTimer: number | null = null;
const trackBufferCache = new Map<string, AudioBuffer | null>();
let isMusicDesired = false;
let desiredFinalist = false;
let isMusicPlaying = false;
let activeTrack: RunbackTrackMeta | null = null;
let musicSessionId = 0;
let unlockListenerAttached = false;
let stopFadeTimer: number | null = null;

function pickTrack(finalist: boolean): RunbackTrackMeta {
  if (finalist) return FINALIST_TRACK;
  const idx = Math.floor(Math.random() * STANDARD_TRACKS.length);
  return STANDARD_TRACKS[idx] ?? STANDARD_TRACKS[0];
}

export function getActiveRunbackTrack(): RunbackTrackMeta | null {
  return activeTrack;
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
    if (stopFadeTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(stopFadeTimer);
      stopFadeTimer = null;
    }
    if (isMusicDesired) {
      if (isMusicPlaying && audioCtx && musicGain) {
        if (audioCtx.state === "suspended") {
          void audioCtx.resume();
        }
        const now = audioCtx.currentTime;
        try {
          musicGain.gain.cancelScheduledValues(now);
          musicGain.gain.setValueAtTime(
            Math.max(0.0001, musicGain.gain.value),
            now
          );
          musicGain.gain.linearRampToValueAtTime(MUSIC_TARGET_GAIN, now + 0.45);
        } catch {}
      } else {
        void startRunbackMusic({ finalist: desiredFinalist });
      }
    }
  }
}

async function loadTrackBuffer(
  ctx: AudioContext,
  url: string
): Promise<AudioBuffer | null> {
  if (trackBufferCache.has(url)) {
    return trackBufferCache.get(url) ?? null;
  }
  try {
    const res = await fetch(url);
    if (!res.ok) {
      trackBufferCache.set(url, null);
      return null;
    }
    const arr = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    trackBufferCache.set(url, decoded);
    return decoded;
  } catch {
    trackBufferCache.set(url, null);
    return null;
  }
}

function stopActiveMusicNodes() {
  if (synthTimer !== null && typeof window !== "undefined") {
    window.clearInterval(synthTimer);
    synthTimer = null;
  }
  for (const osc of synthNodes) {
    try {
      osc.stop();
      osc.disconnect();
    } catch {}
  }
  synthNodes = [];
  if (musicSource) {
    try {
      musicSource.stop();
      musicSource.disconnect();
    } catch {}
    musicSource = null;
  }
  isMusicPlaying = false;
}

function startAmbientFallbackPad(ctx: AudioContext, dest: GainNode) {
  // Loop 2: Rift Ascension (Am -> F -> C -> G cinematic pad)
  const chords = [
    [110.0, 220.0, 261.63, 329.63],
    [87.31, 174.61, 220.0, 261.63],
    [130.81, 196.0, 261.63, 329.63],
    [98.0, 196.0, 246.94, 293.66],
  ];
  let chordIdx = 0;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(980, ctx.currentTime);
  filter.connect(dest);

  const playChord = (freqs: number[]) => {
    for (const old of synthNodes) {
      try {
        old.stop();
        old.disconnect();
      } catch {}
    }
    synthNodes = freqs.map((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? "sine" : "sawtooth";
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      osc.detune.setValueAtTime((idx - 1.5) * 5, ctx.currentTime);
      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(idx === 0 ? 0.36 : 0.13, ctx.currentTime);
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start();
      return osc;
    });
  };

  playChord(chords[0]);
  if (typeof window !== "undefined") {
    synthTimer = window.setInterval(() => {
      chordIdx = (chordIdx + 1) % chords.length;
      if (ctx.state === "running") {
        playChord(chords[chordIdx]);
      }
    }, 3000);
  }
}

function detachAndQuickFadeCurrent() {
  if (stopFadeTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(stopFadeTimer);
    stopFadeTimer = null;
  }
  const oldGain = musicGain;
  const oldSource = musicSource;
  const oldSynths = synthNodes;
  const oldSynthTimer = synthTimer;

  musicGain = null;
  musicSource = null;
  synthNodes = [];
  synthTimer = null;
  isMusicPlaying = false;

  if (oldSynthTimer !== null && typeof window !== "undefined") {
    window.clearInterval(oldSynthTimer);
  }
  if (!oldGain && !oldSource && oldSynths.length === 0) return;

  const cleanupOld = () => {
    for (const osc of oldSynths) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {}
    }
    if (oldSource) {
      try {
        oldSource.onended = null;
        oldSource.stop();
        oldSource.disconnect();
      } catch {}
    }
    if (oldGain) {
      try {
        oldGain.disconnect();
      } catch {}
    }
  };

  if (audioCtx && oldGain && typeof window !== "undefined") {
    const now = audioCtx.currentTime;
    try {
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
      oldGain.gain.linearRampToValueAtTime(0.0001, now + RESTART_FADE_OUT_SEC);
      window.setTimeout(cleanupOld, Math.round(RESTART_FADE_OUT_SEC * 1000) + 40);
      return;
    } catch {}
  }
  cleanupOld();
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
  const finalist = options?.finalist ?? desiredFinalist;
  const restart = Boolean(options?.restart);
  isMusicDesired = true;
  desiredFinalist = finalist;

  if (stopFadeTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(stopFadeTimer);
    stopFadeTimer = null;
  }

  if (restart) {
    detachAndQuickFadeCurrent();
  }

  const chosenTrack =
    !restart && activeTrack && isMusicPlaying
      ? activeTrack
      : pickTrack(finalist);
  activeTrack = chosenTrack;

  if (getRunbackMuted()) return chosenTrack;
  const ctx = getAudioContext();
  if (!ctx) return chosenTrack;

  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      attachFirstInteractionUnlock();
      return chosenTrack;
    }
  }
  if (ctx.state !== "running") {
    attachFirstInteractionUnlock();
    return chosenTrack;
  }
  if (isMusicPlaying && !restart) return activeTrack;

  const sessionId = ++musicSessionId;
  const gain = ctx.createGain();
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(
    MUSIC_TARGET_GAIN,
    now + (restart ? 0.45 : FADE_IN_SEC)
  );
  gain.connect(ctx.destination);
  musicGain = gain;
  isMusicPlaying = true;

  const buf = await loadTrackBuffer(ctx, chosenTrack.url);
  if (
    sessionId !== musicSessionId ||
    !isMusicDesired ||
    getRunbackMuted() ||
    !isMusicPlaying
  ) {
    if (musicGain === gain) {
      stopActiveMusicNodes();
    } else {
      try {
        gain.disconnect();
      } catch {}
    }
    return chosenTrack;
  }

  if (buf) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = false;
    src.onended = () => {
      if (musicSource === src) {
        musicSource = null;
        isMusicPlaying = false;
      }
    };
    src.connect(gain);
    src.start(0);
    musicSource = src;
  } else {
    startAmbientFallbackPad(ctx, gain);
  }
  return chosenTrack;
}

function fadeOutAndStopNodes(fadeMs = 800): void {
  if (stopFadeTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(stopFadeTimer);
    stopFadeTimer = null;
  }
  if (!audioCtx || !musicGain || !isMusicPlaying) {
    stopActiveMusicNodes();
    return;
  }
  const ctx = audioCtx;
  const gain = musicGain;
  const now = ctx.currentTime;
  const fadeSec = Math.max(0.08, fadeMs / 1000);
  try {
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
  } catch {}
  if (typeof window !== "undefined") {
    stopFadeTimer = window.setTimeout(() => {
      stopFadeTimer = null;
      if (!isMusicDesired || getRunbackMuted()) {
        stopActiveMusicNodes();
        try {
          gain.disconnect();
        } catch {}
        if (musicGain === gain) musicGain = null;
      }
    }, fadeMs + 60);
  } else {
    stopActiveMusicNodes();
  }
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
