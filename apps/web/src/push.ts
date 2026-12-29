import type { Device } from '@app/domain';
import { api } from './api.ts';

// Reminders on this phone. The phone's own service brings them, so they come with the app closed.
export type Calls = 'on' | 'off' | 'blocked' | 'impossible';

const possible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const worker = async () => (await navigator.serviceWorker.getRegistration()) ?? null;
const here = async () => (await (await worker())?.pushManager.getSubscription()) ?? null;
const bytes = (key: string) => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

function thisDevice() {
  const a = navigator.userAgent, system = /Android/.test(a) ? 'Android phone' : /iPhone|iPad/.test(a) ? 'iPhone or iPad' : /Windows/.test(a) ? 'Windows computer' : /Mac/.test(a) ? 'Mac' : 'Computer';
  return `${system}, ${/Edg\//.test(a) ? 'Edge' : /SamsungBrowser/.test(a) ? 'Samsung Internet' : /Firefox/.test(a) ? 'Firefox' : /Chrome/.test(a) ? 'Chrome' : 'browser'}`;
}

/** What is true right now: the phone's answer and the list on the server have to agree. */
export async function calls(devices: Device[]): Promise<Calls> {
  if (!possible() || !(await worker())) return 'impossible';
  if (Notification.permission === 'denied') return 'blocked';
  const sub = await here();
  return Notification.permission === 'granted' && sub && devices.some((d) => d.endpoint === sub.endpoint) ? 'on' : 'off';
}

/** Only after a tap: the phone asks once, and a "no" is final. */
export async function callMe(pushKey: string): Promise<Calls> {
  if (!possible() || !(await worker())) return 'impossible';
  if ((await Notification.requestPermission()) !== 'granted') return Notification.permission === 'denied' ? 'blocked' : 'off';
  const reg = await navigator.serviceWorker.ready, key = bytes(pushKey), old = await reg.pushManager.getSubscription();
  // made for another key (a new server): it would never work again
  const same = old?.options.applicationServerKey && new Uint8Array(old.options.applicationServerKey).every((b, i) => b === key[i]);
  if (old && !same) await old.unsubscribe();
  const { endpoint, keys } = (old && same ? old : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })).toJSON();
  await api.addDevice({ endpoint: endpoint!, keys: { p256dh: keys!['p256dh']!, auth: keys!['auth']! }, label: thisDevice() });
  return 'on';
}

export async function stayQuiet(devices: Device[]) {
  const sub = await here(), device = devices.find((d) => d.endpoint === sub?.endpoint);
  await sub?.unsubscribe(); // first the phone itself, so it is silent even when the server cannot be reached
  if (device) await api.removeDevice(device.id);
}
