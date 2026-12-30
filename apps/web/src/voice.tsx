import { Button, Icon, Sheet } from '@app/ui';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { remember, stored } from './device.ts';
import type { Say } from './pages.tsx';
import { sound } from './sound.ts';

// Speaking instead of typing (CHT-8). The browser turns the voice into words, this app never gets the sound.

type Heard = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Ear = { lang: string; interimResults: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: Heard) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const w = window as unknown as Record<string, (new () => Ear) | undefined>, Ears = w['SpeechRecognition'] ?? w['webkitSpeechRecognition'];
const WHY: Record<string, string> = { 'not-allowed': 'Your browser may not use the microphone here. You can allow it in its settings for this page.', 'service-not-allowed': 'This browser does not listen. Try Chrome.', 'no-speech': 'I heard nothing.', network: 'Your browser needs a connection to understand you.', 'audio-capture': 'I found no microphone.' };

/** Puts what was said behind what is there already. It never sends anything by itself. Nothing at all when the browser cannot listen. */
export function Mic({ text, onText, say, words }: { text: string; onText(text: string): void; say: Say; /** A button with a word instead of the sign */ words?: boolean }) {
  const ear = useRef<Ear>(null), [on, hear] = useState(false), [asks, ask] = useState(false);
  useEffect(() => () => ear.current?.abort(), []);
  if (!Ears) return null;
  const listen = () => {
    ask(false);
    const e = new Ears(), before = text.trim() ? `${text.trimEnd()} ` : ''; ear.current = e;
    e.lang = navigator.language; e.interimResults = true;
    e.onresult = ({ results: r }) => onText(before + (r[r.length - 1]?.[0]?.transcript ?? '').trim()); // some phones repeat everything in each result, so only the last one counts
    e.onerror = ({ error }) => { if (error !== 'aborted') say(WHY[error] ?? 'I did not understand that. Try it again.'); };
    e.onend = () => { hear(false); ear.current = null; };
    try { e.start(); hear(true); sound('tap'); } catch { e.onend(); }
  };
  const tap = () => (on ? ear.current?.stop() : stored('voice') === 'yes' ? listen() : ask(true)), name = on ? 'Stop listening' : 'Speak';
  return (
    <>
      {words ? <Button aria-pressed={on} onClick={tap}>{on ? 'I am listening' : name}</Button> : <button type="button" className="mic" aria-pressed={on} aria-label={name} onClick={tap}><Icon name="speak" /></button>}
      {createPortal(<Sheet title="May your browser listen?" open={asks} onClose={() => ask(false)}><p>Your browser turns your voice into words. Chrome sends the sound to Google for that. I only get the words, and nothing is sent before you say so.</p><div className="actions"><Button look="main" data-first="" onClick={() => { remember('voice', 'yes'); listen(); }}>Yes, listen</Button><Button onClick={() => ask(false)}>No, I type</Button></div></Sheet>, document.body)}
    </>
  );
}
