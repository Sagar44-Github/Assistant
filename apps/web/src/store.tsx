import type { FileRoom } from '@app/domain';
import { Button } from '@app/ui';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';

/** Can photos and files be kept? Asked only while Settings is open. The server really looks, and remembers the answer for some minutes. */
export const useFileRoom = () => useQuery({ queryKey: ['file-room'], queryFn: api.files, staleTime: 60_000 });
export const broken = (r: FileRoom | undefined) => !!r && r.state !== 'ready' && r.state !== 'here';

/** The line in Settings, and what to do about it. The names of settings are no secret, what is in them never comes here. */
const SAYS: Record<FileRoom['state'], [string, string]> = {
  ready: ['Working. Photos and PDFs are kept', 'I just asked the storage, and it answers. Your photos and PDFs are kept in a private place that only this app can open.'],
  here: ['Working. They lie on this computer', 'The app runs on this computer, so photos and PDFs lie in a folder beside it.'],
  missing: ['Not set up. Photos and PDFs cannot be kept', ''],
  key: ['The key does not fit. Photos and PDFs cannot be kept', 'The storage does not accept my key. Look at FILES_KEY: it has to be the secret key of the same Supabase project as in FILES_URL.'],
  bucket: ['The bucket is not found. Photos and PDFs cannot be kept', 'The storage answers, but I find no bucket called “papers” there. Make a private one with exactly this name in Supabase under Storage. If it is there already, FILES_KEY is not the secret key of this project.'],
  address: ['The address is wrong. Photos and PDFs cannot be kept', 'Nobody is at the address in FILES_URL. It looks like https://abc.supabase.co. If it is right, look in Supabase if the project is paused.'],
  down: ['Does not answer right now', 'The storage does not answer right now. Your settings may be fine, mostly this is over soon. Try it again in a few minutes.'],
};
export const roomNote = (r: FileRoom | undefined) => (r ? SAYS[r.state][0] : 'I do not know');

export function FileRoomSheet({ room, busy, onAgain, onClose }: { room: FileRoom | undefined; busy: boolean; onAgain(): void; onClose(): void }) {
  const bad = broken(room);
  return (
    <>
      <p role="status">{!room ? 'I could not ask. Are you online?' : room.state === 'missing' ? `The app needs a place for photos and files, and ${room.missing.join(' and ')} ${room.missing.length > 1 ? 'are' : 'is'} empty.` : SAYS[room.state][1]}</p>
      {bad && <p>Until it works I still read what you throw in, but I cannot keep the photo or the PDF itself. Files you have put in before do not open. Your plan, your tasks and your reminders are not touched.</p>}
      {bad && room?.state !== 'down' && <p className="small">The settings are where the app runs, at Render under Environment.</p>}
      <div className="actions"><Button look="main" data-first="" onClick={onClose}>Good</Button><Button disabled={busy} onClick={onAgain}>{busy ? 'One moment…' : 'Look again'}</Button>{bad && room?.state !== 'down' && <a className="button" href="https://github.com/Sagar44-Github/Assistant/blob/main/docs/setup.md#photos-and-files" target="_blank" rel="noopener noreferrer">How to set it up</a>}</div>
    </>
  );
}
