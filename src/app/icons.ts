const i = (d: string, extra = '') => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/>${extra}</svg>`
const t = (s: string, css = '') => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><text x="12" y="17.6" text-anchor="middle" font-family="'Eczar Variable', serif" font-size="17" fill="currentColor" style="${css}">${s}</text></svg>`

/** Line icons on a 24 grid. The places in the sidebar are things from an Indian home. */
export const I = {
  library: i('M4.5 19.5h15M6 19.5V6.5h3v13M10.5 19.5V4.5h3v15M15 19.2l2.2-12.7 2.9.5-2.1 12.5'),
  notes: i('M6 4.5h12v15H6zM9 8.5h6M9 12h6M9 15.5h3.5'),
  calendar: i('M4.5 5.5h15M6 5.5v14h12v-14M9 3.500v3.500M15 3.500v3.500', '<path d="M13.700 9.400a3.700 3.700 0 1 0 1.700 6.300 4.200 4.200 0 0 1-1.700-6.300z"/>'),
  guide: i('M11.400 20.500c5.200.4 7.600-4.600 5.200-8.900-1.700-3-2.100-5.400.6-7.300C12.700 3.500 8.300 5.900 6.500 10.700c-1.900 5 .5 9.400 4.900 9.800z', '<path d="M11.700 17.300c-2.600-.5-3.100-3.400-1.600-5.700"/><circle cx="12.600" cy="14.200" r=".9" fill="currentColor"/>'),
  journal: i('M4 13.5c2.2 5.3 13.8 5.3 16 0-4.3 1.9-11.7 1.9-16 0zM12 13.3c-2.9-2.3-1.7-5.3 0-8.8 1.7 3.5 2.9 6.5 0 8.8zM9.5 20h5'),
  tijori: i('M4.5 4.5h15v14h-15zM6.5 18.5v2M17.5 18.5v2M12 8.2v1.3M12 13.5v1.3M8.7 11.5H10M14 11.5h1.3', '<circle cx="12" cy="11.5" r="2.2"/>'),
  search: i('M15.5 15.5 20 20', '<circle cx="10.5" cy="10.5" r="6"/>'),
  plus: i('M12 5.5v13M5.5 12h13'), more: i('', '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18.5" cy="12" r="1.5"/></g>'),
  close: i('M7 7l10 10M17 7 7 17'), back: i('M14 6.5 8.5 12l5.5 5.5'), forth: i('M10 6.5 15.5 12 10 17.5'), down: i('M7 10l5 5 5-5'),
  screen: i('M4 5h16v11H4zM9 19.5h6M12 16v3.5M8 12.5l5-5 1.5 1.5-5 5H8z'),
  gear: i('M4 7h9M17 7h3M4 17h3M11 17h9M4 12h16', '<circle cx="15" cy="7" r="2" fill="var(--side,transparent)"/><circle cx="9" cy="17" r="2" fill="var(--side,transparent)"/>'),
  lock: i('M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2'), finger: i('M7 17c1-2 1.2-3.5 1.2-5a3.8 3.8 0 0 1 7.6 0c0 2.5-.4 5-1.3 7.5M12 12c0 3-.6 5.5-2 8M5 13.5c.3-5.5 3-8.5 7-8.5 4.5 0 7 3.2 7 7.5 0 1.5-.1 3-.4 4.5'),
  pen: i('M4.5 19.5l1-4.2L16.3 4.5l3.2 3.2L8.7 18.5zM14 6.8 17.2 10'), pin: i('M9 4h6l-1 6 3 3v1.5H7V13l3-3zM12 14.5V20'), star: i('M12 4.5l2.2 4.9 5.3.6-4 3.6 1.1 5.3-4.6-2.7-4.6 2.7 1.1-5.3-4-3.6 5.3-.6z'),
  trash: i('M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7'), copy: i('M8.5 8.5h10v10h-10zM5.5 15.5v-10h10'), save: i('M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14'), clock: i('M12 8v4.5l3 1.8', '<circle cx="12" cy="12" r="7.5"/>'),
  focus: i('M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15'), eye: i('M3.5 12c4-6.5 13-6.5 17 0-4 6.5-13 6.5-17 0z', '<circle cx="12" cy="12" r="2.5"/>'), hide: i('M5 8h14v8H5z', '<path d="M8 8l-3 4M13 8l-6 8M18 8l-6 8M19 12l-3 4" stroke-width="1.3"/>'),
  bold: t('B', 'font-weight:750'), italic: t('I', 'font-style:italic'), under: t('U', 'text-decoration:underline'), strike: t('S', 'text-decoration:line-through'),
  head: t('H', 'font-weight:650'), mark: i('M5 19.5h14M8 15.5l-1.5-1.5 8-9 4 3.5-8 9zM8 15.5h2.5'), link: i('M10 14.5 14.5 10M9.5 8.5l2-2a3.6 3.6 0 0 1 5.5 5.5l-2 2M14.5 15.5l-2 2A3.6 3.6 0 0 1 7 12l2-2'),
  bullet: i('M10 7h9M10 12h9M10 17h9', '<g fill="currentColor" stroke="none"><circle cx="5.7" cy="7" r="1.4"/><circle cx="5.7" cy="12" r="1.4"/><circle cx="5.7" cy="17" r="1.4"/></g>'), number: i('M10 7h9M10 12h9M10 17h9M5 5.5l1.2-.7v4.4M4.8 14.8c1.8-1 2.4.8.2 3.4h2.2'),
  check: i('M4.5 5.5h5v5h-5zM4.5 14h5v5h-5zM13 8h6.5M13 16.5h6.5M5.7 16.5l1.2 1.2 2-2.7'), quote: i('M6 5v14M10 8h9M10 12h9M10 16h6'), code: i('M9 7.5 4.5 12 9 16.5M15 7.5l4.5 4.5-4.5 4.5'), table: i('M4.5 5.5h15v13h-15zM4.5 10h15M4.5 14.3h15M12 5.5v13'),
  picture: i('M4 5.5h16v13H4zM4 16l5-5 4 4 2.5-2.5L20 17', '<circle cx="15.5" cy="9.3" r="1.3"/>'), sum: i('M17 6.5V5H7l6 7-6 7h10v-1.5'), fold: i('M5 8l4 4 4-4M5 17.5h14M15 8h4M15 12h4'), border: i('M3.5 15.5l4.25-6 4.25 6 4.25-6 4.25 6zM3.5 18.5h17'), hand: i('M4 18.5c3-9 5-9 5.5-4.5s2.5 4 4-.5 3-3.5 3.5-.5 1.5 3 3 1.5'),
  tag: i('M4.5 5h7l8 8-6.5 6.5-8.5-8zM8.3 8.8h.1'), page: i('M6 4.5h8.5L18 8v11.5H6zM14 4.5V8.5h4'), date: i('M5 6.5h14v13H5zM5 10.5h14M8.5 4.5v3.5M15.5 4.5v3.5'), shelf: i('M4 18.5h16M6 18.5V8h4v10.5M10 18.5V5.5h4v13M14 18.5V9.5h4v9'), import: i('M6 19.5v-15h8L18 8.5v3M14 4.5v4h4M10.5 19.5l.6-2.7 6-6 2.1 2.1-6 6z'), rotate: i('M18.5 12a6.5 6.5 0 1 1-2-4.7M17 4v3.7h-3.7'), widen: i('M4.5 5.5h9v13h-9zM17 12h3.5M18.5 10l2 2-2 2'), redo: i('M15 6l4.5 4.5L15 15M19 10.5h-9a5 5 0 0 0 0 10h3'), undo: i('M9 6 4.5 10.5 9 15M5 10.5h9a5 5 0 0 1 0 10h-3'),
}
export type Icon = keyof typeof I
