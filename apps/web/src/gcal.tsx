import { Button, Field, Sheet } from '@app/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from './api.ts';
import { said } from './pages.tsx';

export const useCalendar = () => useQuery({ queryKey: ['calendar'], queryFn: api.calendar });

/** The secret address of the calendar, pasted once. From then on it is only read (FIX-4, D50). */
export function GoogleCalendar({ open, onClose, say }: { open: boolean; onClose(): void; say(text: string): void }) {
  const q = useQueryClient(), state = useCalendar().data, [address, type] = useState('');
  const fresh = (words: string) => { for (const k of ['calendar', 'plan']) void q.invalidateQueries({ queryKey: [k] }); type(''); say(words); onClose(); };
  const link = useMutation({ mutationFn: () => api.calendarLink(address), onSuccess: (s) => fresh(`Connected. ${s.count} things from your calendar are in your days now.`) });
  const look = useMutation({ mutationFn: api.calendarLook, onSuccess: () => fresh('Your calendar is up to date.') }), leave = useMutation({ mutationFn: api.calendarLeave, onSuccess: () => fresh('Your calendar is not connected any more. What came from it is gone here.') });
  const busy = link.isPending || look.isPending || leave.isPending, wrong = link.error ?? look.error ?? leave.error, problem = wrong && <p className="alarm" role="alert">{said(wrong)}</p>;
  return (
    <Sheet title="Google Calendar" open={open} onClose={onClose}>
      {state?.linked && state.state === 'ok' ? <>
        <p>I look at your calendar every three hours and plan around it. I only read it, I never write into it.</p>
        <p className="small">What is marked “free” there, or what you declined, takes no time here.</p>
        {problem}
        <div className="actions"><Button look="main" data-first="" disabled={busy} onClick={() => look.mutate()}>Look now</Button><Button disabled={busy} onClick={() => leave.mutate()}>Disconnect</Button><Button onClick={onClose}>Close</Button></div>
      </> : <form className="form" onSubmit={(e) => { e.preventDefault(); link.mutate(); }}>
        <p>I can read your calendar and plan around it. I never write into it. Google gives you a secret address for that:</p>
        <ol className="small"><li>Open calendar.google.com on a computer, or in the browser as a desktop page.</li><li>Settings, then your calendar on the left, then “Integrate calendar”.</li><li>Copy “Secret address in iCal format” and paste it here.</li></ol>
        <Field name="The secret address"><input type="url" required value={address} onChange={(e) => type(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} data-first="" /></Field>
        <p className="small">Whoever has this address can read your calendar. I keep it locked, and you can make it worthless in Google with “Reset”.</p>
        {problem}
        <div className="actions"><Button look="main" type="submit" disabled={busy}>{busy ? 'I read it' : 'Connect'}</Button>{state?.linked && <Button disabled={busy} onClick={() => leave.mutate()}>Disconnect</Button>}<Button onClick={onClose}>Not now</Button></div>
      </form>}
    </Sheet>
  );
}
