import { type NewWrong, WHY_CHAT, WHY_PLAN, whyWords, wrongText } from '@app/domain';
import { Button, Row, Sheet } from '@app/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api.ts';
import { type Say, said } from './pages.tsx';

const DAY = ['much', 'little', 'order', 'other'], ITEM = ['early', 'late', 'size', 'order', 'other'];
type About = { at: 'plan'; item?: string } | { at: 'chat'; line: string };
/** One tap and one reason, no typing. The server adds what the app did and why (9.1). */
export function ThisWasWrong({ about, name, say }: { about: About; /** Said to those who only hear the button */ name?: string; say: Say }) {
  const q = useQueryClient(), [open, ask] = useState(false), whole = about.at === 'plan' && !about.item, reasons = Object.entries(about.at === 'chat' ? WHY_CHAT : WHY_PLAN).filter(([why]) => about.at === 'chat' || (whole ? DAY : ITEM).includes(why)), fresh = () => q.invalidateQueries({ queryKey: ['wrong'] });
  const keep = (why: string) => {
    const id = crypto.randomUUID(), back = () => void api.unwrong([id]).then(fresh, (e) => say(said(e)));
    ask(false);
    void api.wrong({ ...about, id, why } as NewWrong).then(() => { void fresh(); say('Noted. It waits in Settings until you give it to Claude.', ['Take it back', back]); }, (e) => say(said(e)));
  };
  return <>
    <Button {...(name && { 'aria-label': `This was wrong, ${name}` })} onClick={() => ask(true)}>{whole ? 'This whole day is wrong' : 'This was wrong'}</Button>
    {/* outside of the board, so its rows look like rows */}
    {createPortal(<Sheet title="What was wrong?" open={open} onClose={() => ask(false)}>
      <p className="small">I note what I did and why, in numbers. Your words stay out of it. Your plan does not change.</p>
      <ul className="list">{reasons.map(([why, words]) => <Row key={why} name={words} onOpen={() => keep(why)} />)}</ul>
      <Button onClick={() => ask(false)}>Cancel</Button>
    </Sheet>, document.body)}
  </>;
}

export const useWrong = () => useQuery({ queryKey: ['wrong'], queryFn: api.wrongs });
/** All notes, to copy for Claude. They are thrown away only after they were copied. */
export function WrongList({ open, onClose, say }: { open: boolean; onClose(): void; say: Say }) {
  const q = useQueryClient(), list = useWrong().data ?? [], [copied, note] = useState(false), close = () => { note(false); onClose(); };
  const copy = (words: boolean) => void navigator.clipboard.writeText(wrongText(list, words)).then(() => { note(true); say('Copied. Paste it into the chat with Claude.'); }, () => say('The browser does not let me copy it.'));
  const drop = () => void api.unwrong(list.map((w) => w.id)).then(() => { void q.invalidateQueries({ queryKey: ['wrong'] }); close(); say('The notes are thrown away.'); }, (e) => say(said(e)));
  return (
    <Sheet title="What was wrong" open={open} onClose={close}>
      {list.length ? <>
        <ul className="lines">{list.map((w) => <li key={w.id}>{whyWords(w)}<br /><span className="small">{new Date(w.when).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{w.said ? `. You said: ${w.said}` : w.at === 'plan' ? ', the plan' : ', the chat'}</span></li>)}</ul>
        <p className="small">Only numbers, days and codes are copied. Your sentences go along only if you want that.</p>
        <div className="actions"><Button look="main" onClick={() => copy(false)}>Copy for Claude</Button>{list.some((w) => w.said) && <Button onClick={() => copy(true)}>Copy with my sentences</Button>}{copied && <Button onClick={drop}>Throw the notes away</Button>}<Button data-first="" onClick={close}>Close</Button></div>
      </> : <><p>Nothing is noted. When a plan or an answer is wrong, tap “This was wrong”. It stands under “Why these?” on Today, and in the chat.</p><Button data-first="" onClick={close}>Good</Button></>}
    </Sheet>
  );
}
