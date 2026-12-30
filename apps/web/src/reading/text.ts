import { fileOf } from '@app/reader';
import { answering } from './call.ts';

// Office files, calendars, mails, web pages and lists, read beside the page. A big table never stops it.

export type Ask = { file: File; /** Where the user is, calendars need it */ zone: string };
answering<Ask>(async ({ file, zone }) => fileOf(new Uint8Array(await file.arrayBuffer()), zone, file.name));
