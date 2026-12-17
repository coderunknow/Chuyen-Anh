
// One inline icon set keeps the standalone file sharp and consistent without
// relying on platform emoji fonts, remote assets, or a runtime dependency.
export const ICON_PATHS = Object.freeze({
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5V22M8 7h8M8 11h8"/>',
  exam: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 12h6M10 16h6"/>',
  overview: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V4a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  spark: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  shuffle: '<path d="m16 3 5 4-5 4"/><path d="M4 7h3c5 0 5 10 10 10h4"/><path d="m16 13 5 4-5 4"/><path d="M4 17h3c1.6 0 2.7-1.4 3.7-3"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
  eyeOff: '<path d="M10.7 6.2A9.9 9.9 0 0 1 12 6.1c6.4 0 10 5.9 10 5.9a17.6 17.6 0 0 1-2.6 3.2M6.3 8.3A17.2 17.2 0 0 0 2 12s3.6 6.5 10 6.5a9.7 9.7 0 0 0 3.5-.6"/><path d="m3 3 18 18"/>',
  palette: '<path d="M12 21a9 9 0 1 1 9-9c0 2.2-1.8 3.4-3.6 3.4H15a2 2 0 0 0-1.4 3.4A1.9 1.9 0 0 1 12 21z"/><circle cx="7.6" cy="12" r="1.1"/><circle cx="9.9" cy="8.2" r="1.1"/><circle cx="14.4" cy="7.8" r="1.1"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  speaker: '<path d="M4 9.5h3L12 5v14l-5-4.5H4z"/><path d="M16 9.2a4.6 4.6 0 0 1 0 5.6"/><path d="M18.8 6.6a8 8 0 0 1 0 10.8"/>',
  arrow: '<path d="M7 17 17 7M8 7h9v9"/>',
  brain: '<path d="M12 5.5A3.5 3.5 0 0 0 5.6 4a3.8 3.8 0 0 0-2.1 6.3A4.2 4.2 0 0 0 6 18.1 3.4 3.4 0 0 0 12 18z"/><path d="M12 5.5A3.5 3.5 0 0 1 18.4 4a3.8 3.8 0 0 1 2.1 6.3 4.2 4.2 0 0 1-2.5 7.8A3.4 3.4 0 0 1 12 18zM8 8.5c1.5 0 2.3 1 2.3 2.2M16 8.5c-1.5 0-2.3 1-2.3 2.2M8 14.5c1.5 0 2.3.8 2.3 1.8M16 14.5c-1.5 0-2.3.8-2.3 1.8M12 5.5v12.6"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  interleave: '<path d="M4 6h4c5 0 7 12 12 12h1M4 18h4c2 0 3.6-2 4.8-4.2M16 6h5M18 3l3 3-3 3M18 15l3 3-3 3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20.8 14.1A8.5 8.5 0 0 1 9.9 3.2 8.5 8.5 0 1 0 20.8 14.1z"/>',
  download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 16v4h16v-4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-1.6 3.5L16 11H5"/>',
  flame: '<path d="M12 22c4.4 0 7-2.9 7-6.7 0-3.4-2-5.8-5.1-9.3.2 2.1-.5 3.4-1.6 4.2C12 7.2 10.5 4.3 8.2 2 8.4 6 5 9.1 5 14.2 5 18.7 7.8 22 12 22z"/><path d="M12 22c-1.7-1-2.5-2.3-2.5-4 0-1.4.7-2.5 1.8-3.7.1 1.4.8 2.3 1.9 2.7"/>'
});

export function iconMarkup(name, className = 'icon') {
  const paths = ICON_PATHS[name] || ICON_PATHS.spark;
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

export function recommendedSession(stats) {
  return Number(stats?.due) > 0 ? 'due' : 'quick10';
}
