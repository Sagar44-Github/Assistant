import type { CalendarBox, Changes, Inbox, Notifications, PaperBox } from '@app/core';
import type { Db } from '@app/db';

const DAY = 86_400_000;

/**
 * Everything that is due, found again from the database each time, because the server may have slept.
 * The timer from outside and the loop inside both call it. While one run is busy a second call joins it, so twice does no harm.
 */
export function createTick({ db, changes, calendar, notifications, inbox, papers, now, onError }: { db: Db; changes: Pick<Changes, 'followDays'>; calendar: Pick<CalendarBox, 'lookDue'>; notifications: Pick<Notifications, 'dispatchDue'>; inbox: Pick<Inbox, 'readWaiting'>; papers: Pick<PaperBox, 'clean'>; now: () => Date; onError: (job: string, e: unknown) => void }) {
  let running: Promise<void> | null = null;
  // One job that fails must not stop the others
  const job = (name: string, work: () => Promise<unknown>) => work().catch((e: unknown) => onError(name, e));

  async function minute() {
    const at = now();
    await job('beat', () => db.system.beat('tick', at));
    await job('new day', () => changes.followDays());
    await job('reminders', () => notifications.dispatchDue());
    await job('letters', () => inbox.readWaiting());
    await job('calendar', () => calendar.lookDue());
    await job('cleanup', async () => {
      const last = (await db.system.heartbeats()).find((b) => b.name === 'cleanup')?.at;
      if (last && at.getTime() - last.getTime() < DAY) return;
      await papers.clean();
      await db.system.cleanup(at);
      await db.system.beat('cleanup', at);
    });
  }
  const once = (work: () => Promise<void>) => (running ??= work().finally(() => { running = null; }));
  return {
    /** Called from outside every minute */
    minute: () => once(minute),
    /** Called by the loop while the server is awake, so a reminder is not up to a minute late */
    reminders: () => once(() => job('reminders', () => notifications.dispatchDue()).then(() => undefined)),
    settled: () => running ?? Promise.resolve(),
  };
}
