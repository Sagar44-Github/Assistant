import { Button, Sheet } from '@app/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';
import { said } from './pages.tsx';

/** Looks again when the user comes back from WhatsApp */
export const useWhatsapp = () => useQuery({ queryKey: ['whatsapp'], queryFn: api.whatsapp, refetchOnWindowFocus: 'always' });

/** Forward a message there, and it lies in the Inbox here (CAP-5). */
export function Whatsapp({ open, onClose, say }: { open: boolean; onClose(): void; say(text: string): void }) {
  const q = useQueryClient(), connected = !!useWhatsapp().data?.connected, link = useQuery({ queryKey: ['whatsapp', 'link'], queryFn: api.whatsappLink, enabled: open && !connected, staleTime: 10 * 60_000, gcTime: 0 });
  const leave = () => void api.whatsappLeave().then(() => { void q.invalidateQueries({ queryKey: ['whatsapp'] }); onClose(); say('WhatsApp is not connected any more.'); }).catch((e) => say(said(e)));
  const copy = () => void navigator.clipboard.writeText(link.data!.words).then(() => say('Copied. Send it to the number of this app in WhatsApp.')).catch(() => say('I may not copy here.'));
  return (
    <Sheet title="Forward from WhatsApp" open={open} onClose={onClose}>
      {connected ? <>
        <p>Connected. Hold a message in WhatsApp, tap Forward and choose the chat of this app. After a minute I have read it, and it waits in your Inbox.</p>
        <p className="small">Only words come this way. Photos, PDFs and files: tap Share in WhatsApp and choose this app.</p>
        <div className="actions"><Button look="main" data-first="" onClick={onClose}>Good</Button><Button onClick={leave}>Disconnect</Button></div>
      </> : <>
        <p>WhatsApp opens with a sentence that is ready to send. Send it, and come back here. It counts for 15 minutes.</p>
        <p className="small">Good to know: this is a business chat. What you forward there goes through Meta, so it is less private than your other chats. Your telephone number is not kept here.</p>
        {link.isError && <p className="alarm" role="alert">{said(link.error)}</p>}
        <div className="actions">{link.data && <><a className="button main" data-first="" href={link.data.url} target="_blank" rel="noreferrer">Open WhatsApp</a><Button onClick={copy}>Copy the sentence</Button></>}<Button onClick={onClose}>Not now</Button></div>
      </>}
    </Sheet>
  );
}
