import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { type Building, type Day, createBuilding } from '../stage/index.js';
import { Bar, Button, Calendar, Fact, Field, type Hole, Icon, ICONS, LightSwitch, Page, Picks, Row, Sheet, Toast } from './index.ts';

export default { title: 'Parts' } satisfies Meta;
type Story = StoryObj;
const long = 'Rechtsschutzversicherungsgesellschaften, second reminder about the very long letter';

export const Buttons: Story = { render: () => <div className="shelf"><Button look="main">Yes, put it there</Button><Button look="other">30 min more today</Button><Button look="danger">Delete everything</Button><Button>Leave it</Button><Button look="main" disabled>Not now</Button><Button look="main">{long}</Button></div> };

function Switches() {
  const [done, tick] = useState([false, true, false]);
  return <div className="shelf"><ul className="list">{['Chemistry, chapter 3', 'Call the bank', long].map((name, i) => <Row key={name} name={name} note={done[i] ? 'Done, the light is off' : '45 min, by 6 PM'} done={!!done[i]} onDone={(v) => tick(done.map((d, k) => (k === i ? v : d)))} onOpen={() => {}} />)}</ul><LightSwitch name="Alone" done={!!done[0]} onChange={(v) => tick([v, ...done.slice(1)])} /></div>;
}
function Questions() {
  const [kind, choose] = useState<'do' | 'day'>('do');
  return <form className="shelf form"><Picks name="What is it?" list={[['do', 'Something to do'], ['day', 'Something that happens']]} chosen={kind} onChoose={(k) => choose(k)} /><Field name="What is it called?"><input required placeholder="" /></Field><div className="fields"><Field name="Due on"><input type="date" /></Field><Field name="How long does it take?"><select><option>30 min</option><option>{long}</option></select></Field></div></form>;
}
export const Fields: Story = { render: () => <Questions /> };

export const LightSwitches: Story = { render: () => <Switches /> };

export const Rows: Story = { render: () => <div className="shelf"><ul className="list"><Row name="With a second line" note="and something to open" onOpen={() => {}} /><Row name="Only a name" /><Row name="Chosen" note="in a list of choices" current onOpen={() => {}} /><Row name="Needs you" note="1 of 3 floors have light" tone="lamp" onOpen={() => {}} /><Row name="At risk" note="40 min too little" tone="alarm" onOpen={() => {}} /><Row name="On or off" note="On" on onOpen={() => {}} /><Row name="Cannot be pressed" note="right now" disabled onOpen={() => {}} /></ul></div> };

function Question() {
  const [open, ask] = useState(true), [answer, say] = useState('nothing yet');
  return <div className="shelf"><p>Your answer: {answer}</p><Button look="main" onClick={() => ask(true)}>Ask again</Button><Sheet title="Clear my day?" open={open} onClose={() => { ask(false); say('nothing happens'); }}><p>Everything that can wait moves to the next days.</p><div className="actions"><Button look="main" onClick={() => { ask(false); say('yes'); }}>Clear my day</Button><Button onClick={() => { ask(false); say('no'); }}>Leave it</Button></div></Sheet></div>;
}
const Days = () => { const [day, choose] = useState('2026-12-30'); return <Calendar day={day} today="2026-12-29" first="2026-12-29" last="2027-03-31" fill={(d) => { const n = (+d.slice(8) * 7) % 13; return { share: n / 10, full: n > 10, words: `${n} of 10 h planned` }; }} onChoose={choose} />; };
export const Calendars: Story = { render: () => <div className="shelf"><Days /></div> };
export const Facts: Story = { render: () => <div className="shelf"><ul className="facts"><Fact name="Due" value="Friday, 5 PM" onOpen={() => {}} /><Fact name="Takes" value="1 h" note="my guess" lamp onOpen={() => {}} /><Fact name="Notes" value="Ask for the numbers of last year, and do not forget the second page with the long table of sources" onOpen={() => {}} /></ul></div> };

export const Sheets: Story = { render: () => <Question /> };

function Lines() {
  const [message, say] = useState<{ id: number; text: string; action?: readonly [string, () => void]; stay?: boolean } | null>(null), put = (text: string, more = {}) => say({ id: Date.now(), text, ...more });
  return <div className="shelf"><Button onClick={() => put('Call the bank is done.', { action: ['Undo', () => put('Undone. Your plan is back to how it was.')] })}>With the way back</Button><Button onClick={() => put('Effects: light.')}>Only a line</Button><Button onClick={() => put('A new version is ready.', { action: ['Load it', () => {}], stay: true })}>Waits for an answer</Button><Button onClick={() => put(long)}>A long one</Button><Toast message={message} onGone={() => say(null)} /></div>;
}
export const Toasts: Story = { render: () => <Lines /> };

export const Bars: Story = { render: () => <Bar more={[{ href: '/routine', name: 'Routine', icon: 'routine' }, { href: '/settings', name: 'Settings', icon: 'set' }]} onThrow={() => {}} current="#week" places={[{ href: '#today', name: 'Today', icon: 'today' }, { href: '#week', name: 'Week', icon: 'week' }, { href: '#chat', name: 'Chat', icon: 'chat' }, { href: '#folders', name: 'Folders', icon: 'folders' }]} /> };

export const Icons: Story = { render: () => <div className="shelf"><ul className="list">{ICONS.map((i) => <li key={i} style={{ gridTemplateColumns: '48px 1fr' }}><Icon name={i} /><span className="name">{i}</span></li>)}</ul></div> };

// ---------- the building with a made-up day ----------
const task = (id: string, scene: string, min: number, more = {}): Day['tasks'][number] => ({ id, scene, min, type: 'task', done: false, u: 0, by: 1200, ...more });
const EMPTY: Day = { now: 1185, tasks: [], goals: [], capacity: 0, waiting: [], event: null, late: false, offline: false, sick: false };
const DAYS = {
  full: { ...EMPTY, capacity: 240, tasks: [task('a', 'desk', 45), task('b', 'write', 60, { u: 0.5 }), task('c', 'call', 15), task('d', 'read', 40, { risk: true })], goals: [task('g', 'sport', 30, { type: 'goal' })], event: { id: 'e', scene: 'lecture' }, waiting: [{ id: 'w', scene: 'desk' }] },
  done: { ...EMPTY, capacity: 240, tasks: [task('a', 'desk', 45, { done: true }), task('b', 'write', 60, { done: true })] },
  empty: EMPTY,
} satisfies Record<string, Day>;
function House({ day, level }: { day: Day; level: 'full' | 'light' }) {
  const host = useRef<HTMLDivElement>(null), house = useRef<Building>(null), first = useRef(day), at = useRef<Hole | null>(null), [ready, setReady] = useState(false);
  useEffect(() => { const b = (house.current = createBuilding(host.current!, { effects: level, onReady: () => setReady(true) })); if (at.current) b.place(at.current); void b.show(first.current); return () => b.stop(); }, [level]);
  useEffect(() => { void house.current?.show(day); }, [day]);
  return <><div ref={host} className={`picture ${ready ? 'ready' : ''}`} /><Page onHole={(h) => { at.current = h; house.current?.place(h); }} head={<><p className="date">Tuesday, 29 December</p><h1>{day.tasks.filter((t) => !t.done).length} tasks left</h1></>}><Button look="main">Something changed?</Button></Page></>;
}
export const Tower: StoryObj<{ day: keyof typeof DAYS }> = { args: { day: 'full' }, argTypes: { day: { control: 'inline-radio', options: Object.keys(DAYS) } }, render: ({ day }, { globals }) => (globals['effects'] === 'off' ? <Page look="words" head={<h1>Only words</h1>} /> : <House key={String(globals['effects'])} day={DAYS[day]} level={globals['effects'] as 'full' | 'light'} />) };
