"use client";
import type { SoundSketch } from "@wonder/creator-studio/video-book";

/**
 * Rough placeholder sounds, made in the browser (from the owner's teaser board): enough to feel where a cue lands until
 * the real clip is there. Nothing is stored, and they are always called rough.
 */
export const SKETCH_LABEL: Record<SoundSketch, string> = { boom: "deep boom", tick: "ticking pulse", type: "typing", rain: "rain", water: "rushing water", hit: "impact hits", drum: "drums", horn: "single horn note" };

let ac: AudioContext | null = null;

export function playSketch(kind: SoundSketch) {
  ac ??= new AudioContext();
  const ctx = ac;
  void ctx.resume();
  const t0 = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.value = 0.7;
  out.connect(ctx.destination);
  const osc = (f: number, at: number, len: number, type: OscillatorType = "sine", vol = 0.8, to?: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t0 + at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + at + len);
    g.gain.setValueAtTime(vol, t0 + at);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + at + len);
    o.connect(g).connect(out);
    o.start(t0 + at);
    o.stop(t0 + at + len + 0.05);
  };
  const noise = (at: number, len: number, vol = 0.5, low = 8000, high = 20) => {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const hp = ctx.createBiquadFilter();
    src.buffer = buffer;
    lp.type = "lowpass";
    lp.frequency.value = low;
    hp.type = "highpass";
    hp.frequency.value = high;
    g.gain.setValueAtTime(vol, t0 + at);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + at + len);
    src.connect(lp).connect(hp).connect(g).connect(out);
    src.start(t0 + at);
  };
  switch (kind) {
    case "boom":
      osc(90, 0, 2.2, "sine", 1, 28);
      noise(0, 0.4, 0.4, 600);
      break;
    case "tick":
      for (let i = 0; i < 8; i++) {
        noise(i * 0.5, 0.03, 0.6, 9000, 3000);
        osc(55, i * 0.5, 0.4, "sawtooth", 0.15);
      }
      break;
    case "type":
      for (let i = 0; i < 14; i++) noise(i * 0.09 + Math.random() * 0.03, 0.025, 0.5, 6000, 1500);
      osc(2200, 1.4, 0.4, "sine", 0.2);
      break;
    case "rain":
      noise(0, 3, 0.25, 5000, 800);
      break;
    case "water":
      noise(0, 2.5, 0.9, 400);
      osc(60, 0, 2.5, "sine", 0.3);
      break;
    case "hit":
      for (const s of [0, 0.35, 0.7]) {
        noise(s, 0.12, 0.9, 2500);
        osc(120, s, 0.15, "sine", 0.8, 50);
      }
      break;
    case "drum":
      [0, 0.4, 0.8, 1].forEach((s, i) => {
        osc(i % 2 ? 140 : 70, s, 0.5, "sine", 1, i % 2 ? 90 : 45);
        noise(s, 0.05, 0.4, 3000);
      });
      osc(110, 0, 2.4, "triangle", 0.08);
      break;
    case "horn":
      osc(236, 0, 2.6, "sawtooth", 0.16, 262);
      break;
  }
}
