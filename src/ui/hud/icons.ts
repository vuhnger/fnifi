import { svg } from '../dom.ts'

const BOTTLE = 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7z'
const PHONE = 'M6.6 3H3.5A1.5 1.5 0 0 0 2 4.6C2.6 13.9 10.1 21.4 19.4 22a1.5 1.5 0 0 0 1.6-1.5v-3.1l-4.8-2-2 2.4c-3-1.4-5.5-3.9-6.9-6.9l2.4-2z'

const shapes = {
  bottle: BOTTLE,
  drink: 'M9.5 2h5l1.5 2.5v15L14.5 22h-5L8 19.5v-15zM8 5h8M13 8l-3 4.5h4L11 17',
  laptop: 'M5 5h14v10H5zM5 15l-2.5 4h19L19 15M10 17.2h4',
  camera: 'M4 10l2-5h12l2 5v9H4zM4 15h16M9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0M7 19v2h10v-2',
  uvLamp: 'M9 9h6v11a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2zM8 5h8l-1 4H9zM12 1v2M6 2l1.5 1.5M18 2l-1.5 1.5M11 13h2',
  valve: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 14.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5zM12 9.5V3M14.2 13.2l5.6 3.3M9.8 13.2l-5.6 3.3',
  air: 'M8 20a5 5 0 1 0 0-10a5 5 0 0 0 0 10zM16.5 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM17 19a1.8 1.8 0 1 0 0-3.6a1.8 1.8 0 0 0 0 3.6z',
  cava: 'M10.5 2h3v7c0 2.5 3.5 3 3.5 7v5a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-5c0-4 3.5-4.5 3.5-7zM10.5 7h3M7 16h10',
  printed: `${BOTTLE}M7 13h10M7 16h10M7 19h10`,
  card: 'M3 6h18v12H3zM6 9h5v6H6zM14 10h4M14 13h4',
  punched: 'M6 4h15v16H3V7zM8 8v3M8 14v3M12 8v3M16 11v3M16 16v1M12 14v3',
  last: `${BOTTLE}M7 14h10`,
  sack: 'M9 6L7 3h10l-2 3M9 6h6c4 3 5 7 5 11a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4c0-4 1-8 5-11zM10 12v5M14 11v6',
  key: 'M7.5 21a4.5 4.5 0 1 0 0-9a4.5 4.5 0 0 0 0 9zM10.7 13.3L20 4M15 9l3.5 3.5M18 6l2.5 2.5',
  socks: 'M8 2h6v10l5 5a2.5 2.5 0 0 1-3.5 3.5L8 14zM8 5h6M4 5v9l6 6',
  switch: 'M4 15h16v6H4zM11 15L15.8 6.6M17 6.5a2 2 0 1 0 0-4a2 2 0 0 0 0 4z',
  clock: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 7v5l3.5 2.5',
  terminal: 'M3 4h18v12H3zM8 21h8M12 16v5M7 7.5l2.5 2.5L7 12.5M12 12.5h4',
  keypad: 'M5 2h14v20H5zM8.5 6h7M8.3 11h1M11.5 11h1M14.7 11h1M8.3 14.5h1M11.5 14.5h1M14.7 14.5h1M8.3 18h1M11.5 18h1M14.7 18h1',
  release: 'M3 21h18M6 21V3h12v18M6 3l7.5 3v17L6 21M10.5 12.5v2',
  register: 'M12 6c-3-2-7-2-10-1v14c3-1 7-1 10 1c3-2 7-2 10-1V5c-3-1-7-1-10 1zM12 6v14M5 9.5h4M5 13.5h4M15 9.5h4M15 13.5h4',
  page: 'M5 2h10l4 4v16H5zM15 2v4h4M8.5 11h7M8.5 14.5h7M8.5 18h4',
  tray: 'M2 13h5l1.5 3h7L17 13h5v8H2zM6 13V3h12v10M9 7h6M9 10h6',
  protocol: 'M4 3h16v18H4zM4 8h16M4 12.5h16M4 17h16M14 3v18',
  seat: 'M6 3v10h11v-3M6 13v8M17 13v8M6 17h11M6 6h4v7',
  glass: 'M6 3h12l-1.5 18h-9zM6.4 8h11.2M10 12v5M14 12v5',
  person: 'M12 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0z',
  safe: 'M3 4h18v15H3zM6 19v2M18 19v2M12 15a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM12 8V6.5M12 16.5V15M8.5 11.5H7M17 11.5h-1.5',
  crank: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 14.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5zM12 9.5V3M9.8 13.3L4.2 16.5M14.2 13.3l5.6 3.2',
  phone: PHONE,
  load: 'M5 2h14v12H5zM8 5h8v6H8zM10 14l-1 3h6l-1-3M2 13v8h5M22 13v8h-5',
  desk: 'M2 13h20M4 13v9M20 13v9M7 13v-2.5h10V13M12 1v6.5M9 4.5l3 3l3-3',
  keepAway: `${PHONE}M21 2L3 22`,
  hide: 'M6 2h12v20H6zM9 6h6M9 8.5h6M9 11h6M14.5 14.5v3',
  revive: 'M5 20a2 2 0 1 0 0-4a2 2 0 0 0 0 4zM9.5 19.5H21M9.5 19.5l3-3.5H17M14.5 12V3M11 6.5L14.5 3L18 6.5',
  trapped: 'M2 19h20M4 19a8 8 0 0 1 16 0M6 13l2 2.5M10 11l1 3M14 11l-1 3M18 13l-2 2.5M12 7V3',
  leave: 'M13 3H5v18h8M10 12h11M17 8l4 4l-4 4',
  power: 'M13 2L5 13.5h6L10 22l9-12h-6.5z',
  machine: 'M5 2h14v20H5zM12 12a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM8.5 17.5h7',
  planet: 'M12 18a6 6 0 1 0 0-12a6 6 0 0 0 0 12zM6.5 14.5C3.5 16.5 2 18 2.5 19c.8 1.3 6-.9 11-3.9s8.6-6.3 8-7.5c-.5-.9-2-.7-4 0',
  gate: 'M3 21h18M5 21V10a7 7 0 0 1 14 0v11M9 21V11a3 3 0 0 1 6 0v10',
  flashlight: 'M2.5 9.5h6L13 7v10l-4.5-2.5h-6zM16.5 12H22M16 7.5L20.5 5M16 16.5l4.5 2.5',
  cage: 'M3 3h18v18H3zM7.5 3v18M12 3v18M16.5 3v18',
  sixSeven: 'M9 4C5.5 6 3 10 3 15a4 4 0 1 0 1-2.7M13 4h8L15.5 20',
  ski: 'M4 21L17 3c1-1.3 2.6-1 3 .4M20 21L7 3C6 1.7 4.4 2 4 3.4M2.5 8v11M1 16.5h3M21.5 8v11M20 16.5h3',
  row: 'M2 10h20c-1 4-3.5 6-7 6H9c-3.5 0-6-2-7-6zM8.5 6L5 21M13.5 6L10 21M18.5 6L15 21',
  done: 'M4 12.5L9.5 18L20 6',
  upstairs: 'M3 20h5v-4.5h5V11h5V6.5h3M3.5 11.5L9 6M4.5 6H9v4.5',
  downstairs: 'M3 6.5h3V11h5v4.5h5V20h5M14.5 4.5L20 10M20 5.5V10h-4.5',
}

export type IconName = keyof typeof shapes

export function createIcon(name: IconName) {
  const icon = svg('0 0 24 24', shapes[name])
  icon.dataset.icon = name
  return icon
}

export function setIcon(icon: SVGSVGElement, name: IconName) {
  if (icon.dataset.icon === name) return false
  icon.dataset.icon = name
  icon.firstElementChild!.setAttribute('d', shapes[name])
  return true
}
