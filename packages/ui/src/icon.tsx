// Our own signs. Grid 26 x 26, line 1.5, square corners, and exactly one part of every sign has light in it (docs/design/icons.md).
const SIGNS = {
  today: '<path d="M7 24V3h12v21M3 24h20"/><path class="lit" d="M9.7 14.5h6.6v4H9.7z"/><path d="M9.7 6.5h6.6M9.7 10.5h6.6"/>',
  week: '<path d="M1 22h24M3 22V13h4v9M7 22V8h4v14M15 22V10h4v12M19 22v-7h4v7"/><path class="lit" d="M11 5h4v17h-4z"/>',
  month: '<path d="M3 3h20v20H3zM8 3v20M13 3v20M18 3v20M3 8h20M3 13h20M3 18h20"/><path class="lit" d="M13 8h5v5h-5z"/>',
  why: '<circle cx="13" cy="6.6" r="4.1"/><path d="M13 10.7V24M13 18h4.6M13 22h3.4"/><circle class="lit" cx="13" cy="6.6" r="1.6"/>',
  folders: '<path d="M3 2v22M23 2v22M3 13h20M3 23h20M6 13V5h3v8M9 13V4h4v9M17 23v-7h3v7"/><path class="lit" d="M6 15.5h8V23H6z"/>',
  chat: '<path d="M4 3h18v18H4zM13 3v18M2 23.5h22"/><path class="lit" d="M15.4 8h4.2v5h-4.2z"/><path d="M7 6.5v3M9.8 11v4M7 14.5v2.5"/>',
  inbox: '<path d="M2 10h22v13H2zM2 10l11 8 11-8"/><path class="lit" d="M8 3h10v2.6H8z"/>',
  routine: '<path d="M4 3h15M4 6.5h15M4 10h15M4 13.5h15M4 23h15M4 3v20M19 3v20M23 3v11"/><path class="lit" d="M6 16h11v5H6z"/><circle cx="23" cy="15.6" r="1.6"/>',
  more: '<path d="M4 24V3h12v21M2 24h22"/><path class="lit" d="M16 5l6 2.4V24h-6z"/><path d="M16 5l6 2.4V24M12.6 13.5v2"/>',
  slot: '<path class="lit" d="M8 2.5h10v9H8z"/><path d="M3 11.5h20v4.5H3zM5.5 16v7.5h15V16"/>',
  later: '<path d="M3 9h20v13H3zM9.5 9V5.5h7V9M7 9v13M19 9v13"/><path class="lit" d="M11 13h4v5h-4z"/>',
  prio: '<path d="M3 3h20v20H3zM6.5 8h9M6.5 18h6"/><path class="lit" d="M6 11.3h14v3.4H6z"/>',
  log: '<path d="M3 5h20v16H3zM3 13h20M13 5v16M16 8.5h4M6 16.8h4M16 16.8h4"/><path class="lit" d="M6 7.5h4v3H6z"/>',
  set: '<path d="M5 3h16v20H5zM13 12v5M9.5 19.5h7"/><path class="lit" d="M10 6h6v6h-6z"/>',
  search: '<path d="M3 21l5-5 3 3-5 5zM8 16l3-3 3 3-3 3"/><path class="lit" d="M12.5 11.5L16 3l7 7-8.5 3.5z"/>',
  send: '<path d="M4 13h17M14 6l7 7-7 7"/>',
  speak: '<path d="M6 2.5h14v21H6zM9 6.5h8M9 9.5h8M9 12.5h8"/><path class="lit" d="M10.5 16h5v4.5h-5z"/>',
  start: '<path d="M5 24V6l8-4 8 4v18M2 24h22"/><path class="lit" d="M10 14h6v10h-6z"/><path d="M13 14v10"/>',
} as const;
export type IconName = keyof typeof SIGNS;
export const ICONS = Object.keys(SIGNS) as IconName[];

/** Always beside a word, so it is hidden from screen readers. */
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SIGNS[name] }} />
);
