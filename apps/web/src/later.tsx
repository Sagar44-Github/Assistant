import { type Item, type NewItem, type Plan } from '@app/domain';
import { Button, Page, Sheet } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useRef, useState } from 'react';
import { useBoard } from './board.ts';
import type { Send } from './changes.ts';
import { GiveTime } from './one.tsx';
import { type Common, Offline, said } from './pages.tsx';
import { sound } from './sound.ts';
import { short } from './why.tsx';

const AWAY = 1200; // until the case is carried off the shelf
type Props = Common & { plan: Plan; send: Send; onOpen(id: string): void; onAdd(): void; onVisit(v: Visit | null): void };

/** The left luggage (VEW-3): everything without a date. The longer it waits, the more dust. */
export function Later({ plan, send, say, onHole, onOpen, onAdd, onVisit }: Props) {
  const board = useRef<HTMLDivElement>(null), [give, ask] = useState<Item | null>(null), [gone, take] = useState<{ item: Item; tag: string } | null>(null);
  const waiting = plan.items.filter((i) => i.type === 'later'), list = [...waiting, ...(gone && !waiting.some((i) => i.id === gone.item.id) ? [gone.item] : [])].sort((a, b) => b.waited - a.waited || a.title.localeCompare(b.title));
  useBoard(board, [...list.map((i) => i.id), gone?.tag].join(), onVisit, (rows, rest) => ({ at: 'later', ...rest, carry: gone?.tag ? { id: gone.item.id, tag: gone.tag } : null, rows: rows.map(({ data, ...r }) => ({ ...r, fix: Number(data['days']) })) }), (r) => [r.left + 62, r.bottom - 16]);

  // its tag is written, then it is carried away. The words go at once.
  const put = (item: Item, now: NewItem, day: string) => {
    ask(null); take({ item, tag: '' });
    void send({ op: 'item.update', id: item.id, item: now }).then((ok) => { if (!ok) return take(null); sound('case'); take({ item, tag: short(day, plan.day) }); setTimeout(() => take(null), document.documentElement.dataset['effects'] === 'full' ? AWAY : 0); }).catch((e) => { take(null); say(said(e)); });
  };
  return (
    <>
      <Page look="board" onHole={onHole} head={<><h1>{waiting.length ? 'No date yet' : 'Nothing vague'}</h1><p className="small">{waiting.length ? `${waiting.length === 1 ? '1 thing waits' : `${waiting.length} things wait`} here. The longer, the more dust.` : 'Nothing waits here. Everything has a date.'}</p><Offline /></>}>
        <div ref={board} className="keys cases">
          {list.length > 0 && <ul>{list.map((i) => <li key={i.id} data-key={i.id} data-days={i.waited} className={gone?.tag && gone.item.id === i.id ? 'gone' : undefined}><button type="button" className="name" onClick={() => onOpen(i.id)}><b>{i.title}</b></button><p>{i.waited ? `Waits for ${i.waited === 1 ? '1 day' : `${i.waited} days`}` : 'New'}{i.area && `, ${i.area}`}</p><Button aria-label={`Give ${i.title} a time`} onClick={() => ask(i)}>Give it a time</Button></li>)}</ul>}
          <Button className="put" onClick={onAdd}>Put something down here</Button>
        </div>
      </Page>
      <Sheet title="When should it be done?" open={!!give} onClose={() => ask(null)}>{give && <GiveTime plan={plan} me={give} onLeave={() => ask(null)} onGive={(now, day) => put(give, now, day)} />}</Sheet>
    </>
  );
}
