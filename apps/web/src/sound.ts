import { useEffect } from 'react';
import { stored } from './device.ts';

// Sound and vibration, both off until the user switches them on. Every sound is something that really is in the building, and all of them are made here, without a file.
export const has = (what: 'sound' | 'vibration') => stored(what) === 'on';
let ac: AudioContext | undefined;
const context = () => (ac ??= new AudioContext());
function noise(sec: number, shape: (t: number) => number) {
  const c = context(), b = c.createBuffer(1, Math.floor(sec * c.sampleRate), c.sampleRate), d = b.getChannelData(0), s = c.createBufferSource();
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * shape(i / c.sampleRate);
  s.buffer = b; return s;
}
function hiss(at: number, sec: number, freq: number, q: number, volume: number, type: BiquadFilterType = 'bandpass', shape = (t: number) => Math.exp(-t * 90)) {
  const c = context(), s = noise(sec, shape), f = c.createBiquadFilter(), v = c.createGain();
  f.type = type; f.frequency.value = freq; f.Q.value = q; v.gain.value = volume;
  s.connect(f).connect(v).connect(c.destination); s.start(c.currentTime + at);
}
const ring = (at: number, tones: number[], sec: number, volume: number) => tones.forEach((tone, i) => {
  const c = context(), t = c.currentTime + at, o = c.createOscillator(), v = c.createGain();
  o.frequency.value = tone; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(volume / (i + 1.4), t + 0.003); v.gain.exponentialRampToValueAtTime(0.0001, t + sec / (1 + i * 0.4));
  o.connect(v).connect(c.destination); o.start(t); o.stop(t + sec);
});
const SOUND = {
  switch: () => { hiss(0, 0.03, 2300, 1.4, 0.24); hiss(0.035, 0.03, 900, 1.4, 0.32); }, back: () => { hiss(0, 0.03, 2900, 1.4, 0.2); hiss(0.03, 0.03, 1300, 1.4, 0.26); },
  tap: () => hiss(0, 0.02, 1900, 2, 0.12), slide: () => hiss(0, 0.12, 1000, 0.7, 0.12, 'bandpass', (t) => Math.sin(Math.min(1, t / 0.12) * Math.PI)),
  case: () => { hiss(0, 0.09, 240, 0.9, 0.7, 'lowpass', (t) => Math.exp(-t * 34)); hiss(0.08, 0.05, 1200, 1, 0.14); }, letter: () => { hiss(0, 0.05, 700, 1, 0.25); hiss(0.09, 0.07, 300, 0.8, 0.45, 'lowpass'); },
  bell: () => ring(0, [1318, 2637, 3951, 5274], 1.3, 0.07),
};
const SHAKE: Partial<Record<keyof typeof SOUND, number>> = { switch: 12, back: 12, case: 18, letter: 16 };
export function sound(name: keyof typeof SOUND) {
  if (has('sound')) try { void context().resume(); SOUND[name](); } catch { /* no sound on this device */ }
  if (has('vibration')) navigator.vibrate?.(SHAKE[name] ?? 6);
}
/** It rains outside, very quietly. A browser lets it begin only after the first touch. */
export function useRain(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let s: AudioBufferSourceNode | undefined, v: GainNode | undefined;
    const begin = () => { if (s) return; try {
      const c = context(), f = c.createBiquadFilter(); void c.resume(); s = noise(3, () => 0.5); v = c.createGain(); s.loop = true; f.type = 'lowpass'; f.frequency.value = 900;
      v.gain.setValueAtTime(0, c.currentTime); v.gain.linearRampToValueAtTime(0.022, c.currentTime + 2); s.connect(f).connect(v).connect(c.destination); s.start();
    } catch { /* no sound on this device */ } };
    const look = () => void (document.hidden ? ac?.suspend() : ac?.resume());
    if (navigator.userActivation?.hasBeenActive) begin();
    addEventListener('pointerdown', begin); document.addEventListener('visibilitychange', look);
    return () => { removeEventListener('pointerdown', begin); document.removeEventListener('visibilitychange', look); if (s && v) { v.gain.cancelScheduledValues(0); v.gain.setTargetAtTime(0, context().currentTime, 0.25); s.stop(context().currentTime + 1.2); } };
  }, [on]);
}
