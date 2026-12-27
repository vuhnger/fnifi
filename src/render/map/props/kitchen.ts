import type { Box, PropBuilders } from './builder.ts'

function legs(box: Box, halfX: number, halfZ: number, top: number) {
  for (const x of [-halfX, halfX - 0.04]) for (const z of [-halfZ, halfZ - 0.04]) box('steel', x, 0, z, x + 0.04, top, z + 0.04)
}

function tray(box: Box, x: number, y: number, z: number, halfX: number, halfZ: number, depth: number) {
  box('steel', x - halfX + 0.02, y, z - halfZ + 0.02, x + halfX - 0.02, y + depth, z + halfZ - 0.02)
  box('steel', x - halfX, y + depth, z - halfZ, x + halfX, y + depth + 0.006, z + halfZ)
  box('dead', x - halfX + 0.025, y + depth + 0.006, z - halfZ + 0.025, x + halfX - 0.025, y + depth + 0.008, z + halfZ - 0.025)
}

export const kitchen = {
  steelCounter({ box }) {
    legs(box, 1.17, 0.32, 0.86)
    box('steel', -1.2, 0.86, -0.35, 1.2, 0.9, 0.35)
    box('steel', -1.2, 0.82, 0.32, 1.2, 0.86, 0.35)
    box('steel', -1.17, 0.24, -0.31, 1.17, 0.27, 0.31)
    box('steel', -1.1, 0.64, -0.28, -0.6, 0.84, 0.33)
    box('dark', -0.96, 0.79, 0.33, -0.74, 0.81, 0.345)
    tray(box, 0.1, 0.27, 0, 0.27, 0.16, 0.15)
    tray(box, 0.72, 0.27, 0.02, 0.27, 0.16, 0.1)
    tray(box, 0.72, 0.385, 0.02, 0.27, 0.16, 0.1)
  },
  potSink({ box }) {
    legs(box, 0.43, 0.33, 0.6)
    box('steel', -0.43, 0.2, -0.33, 0.43, 0.22, 0.33)
    box('steel', -0.45, 0.6, -0.35, 0.45, 0.7, 0.35)
    for (const x of [-0.45, 0.36]) box('steel', x, 0.63, -0.35, x + 0.09, 0.9, 0.35)
    box('steel', -0.36, 0.63, -0.35, 0.36, 0.9, -0.23)
    box('steel', -0.36, 0.63, 0.29, 0.36, 0.9, 0.35)
    box('steel', -0.45, 0.9, -0.35, 0.45, 1.1, -0.33)
    box('dead', -0.05, 0.7, 0.18, 0.05, 0.703, 0.26)
    box('dark', -0.03, 0.4, -0.03, 0.03, 0.6, 0.03)
    box('dark', -0.03, 0.4, -0.33, 0.03, 0.46, 0.03)
    box('steel', -0.09, 0.9, -0.31, 0.09, 0.95, -0.26)
    for (const x of [-0.12, 0.09]) box('dark', x, 0.92, -0.295, x + 0.03, 0.94, -0.2)
    box('steel', -0.012, 0.95, -0.297, 0.012, 1.44, -0.273)
    for (let coil = 0; coil < 14; coil++) box('steel', -0.02, 1.13 + coil * 0.021, -0.305, 0.02, 1.142 + coil * 0.021, -0.265)
    box('steel', -0.014, 1.42, -0.297, 0.014, 1.448, -0.066)
    box('steel', -0.014, 1.36, -0.094, 0.014, 1.42, -0.066)
    box('dark', -0.026, 1.3, -0.106, 0.026, 1.36, -0.054)
  },
  range({ box }) {
    box('dark', -0.57, 0, -0.36, 0.57, 0.12, 0.34)
    box('steel', -0.6, 0.12, -0.4, 0.6, 0.88, 0.37)
    box('steel', -0.6, 0.74, 0.37, 0.6, 0.88, 0.4)
    box('dead', -0.5, 0.2, 0.37, 0.5, 0.68, 0.378)
    box('steel', -0.44, 0.63, 0.41, 0.44, 0.655, 0.43)
    for (const x of [-0.42, 0.4]) box('steel', x, 0.63, 0.37, x + 0.02, 0.655, 0.41)
    for (const x of [-0.45, -0.18, 0.12, 0.39]) box('dark', x, 0.785, 0.4, x + 0.055, 0.84, 0.43)
    for (const x of [-0.56, 0.02]) for (const z of [-0.36, 0.01]) {
      box('dark', x, 0.88, z, x + 0.54, 0.9, z + 0.34)
      box('dead', x + 0.03, 0.9, z + 0.03, x + 0.51, 0.903, z + 0.31)
    }
  },
  combiOven({ box }) {
    legs(box, 0.45, 0.36, 0.7)
    box('steel', -0.44, 0.2, -0.34, 0.44, 0.22, 0.34)
    for (const y of [0.32, 0.42, 0.52]) tray(box, 0, y, 0, 0.4, 0.33, 0.03)
    box('steel', -0.47, 0.7, -0.42, 0.47, 1.85, 0.36)
    box('dark', -0.46, 0.74, 0.36, -0.2, 1.8, 0.375)
    box('dead', -0.44, 1.32, 0.375, -0.22, 1.7, 0.38)
    box('steel', -0.18, 0.74, 0.36, 0.46, 1.82, 0.4)
    box('dead', -0.1, 0.84, 0.4, 0.38, 1.72, 0.404)
    box('dark', -0.155, 1.12, 0.4, -0.125, 1.4, 0.425)
  },
  dishwasher({ box }) {
    legs(box, 0.34, 0.33, 0.16)
    box('steel', -0.36, 0.16, -0.36, 0.36, 0.84, 0.34)
    box('steel', -0.37, 0.84, -0.37, 0.37, 0.9, 0.36)
    for (const x of [-0.34, 0.3]) box('steel', x, 0.9, -0.36, x + 0.04, 1.95, -0.3)
    box('dead', -0.3, 0.9, -0.3, 0.3, 1.32, -0.29)
    box('steel', -0.35, 1.3, -0.35, 0.35, 1.92, 0.33)
    for (const x of [-0.4, 0.38]) box('steel', x, 1.62, -0.2, x + 0.02, 1.645, 0.42)
    box('steel', -0.4, 1.62, 0.4, 0.4, 1.645, 0.425)
    box('dark', -0.3, 0.68, 0.34, 0.3, 0.8, 0.348)
  },
  trayTrolley({ box }) {
    legs(box, 0.29, 0.34, 1.75)
    box('steel', -0.29, 1.73, -0.34, 0.29, 1.75, 0.34)
    for (let level = 0; level < 9; level++) {
      const y = 0.2 + level * 0.165
      for (const x of [-0.27, 0.25]) box('steel', x, y, -0.32, x + 0.02, y + 0.015, 0.32)
      if (level % 4 !== 2) tray(box, 0, y + 0.015, level % 3 === 1 ? 0.05 : 0, 0.25, 0.31, 0.05)
    }
  },
  coldRoom({ box }) {
    box('laminate', -1.45, 0, -0.17, 1.45, 2.6, 0.06)
    box('steel', -1.45, 0, 0.06, 1.45, 0.14, 0.07)
    for (const x of [-1.45, -0.76, 0.72, 1.41]) box('steel', x, 0, 0.055, x + 0.04, 2.6, 0.075)
    box('dark', -0.62, 0.02, 0.06, 0.62, 2.22, 0.075)
    box('laminate', -0.6, 0.04, 0.075, 0.6, 2.2, 0.16)
    box('steel', -0.6, 0.04, 0.16, 0.6, 0.4, 0.164)
    for (const y of [0.45, 1.75]) box('steel', -0.7, y, 0.14, -0.35, y + 0.09, 0.175)
    box('steel', 0.42, 1.02, 0.16, 0.54, 1.2, 0.18)
    box('dark', 0.46, 1.08, 0.18, 0.5, 1.12, 0.24)
    box('steel', 0.2, 1.075, 0.225, 0.52, 1.125, 0.25)
    box('dark', 0.9, 1.45, 0.06, 1.2, 1.65, 0.09)
    box('glow', 0.96, 1.52, 0.09, 1.14, 1.59, 0.093)
  },
  extractorHood({ box, quad }) {
    for (const z of [-1.05, 1.02]) box('steel', -3.7, 0, z, 3.7, 0.36, z + 0.03)
    for (const x of [-3.7, 3.67]) box('steel', x, 0, -1.02, x + 0.03, 0.36, 1.02)
    quad('steel', [-3.7, 0.36, 1.05], [3.7, 0.36, 1.05], [3.5, 0.72, 0.6], [-3.5, 0.72, 0.6])
    quad('steel', [3.7, 0.36, -1.05], [-3.7, 0.36, -1.05], [-3.5, 0.72, -0.6], [3.5, 0.72, -0.6])
    quad('steel', [3.7, 0.36, 1.05], [3.7, 0.36, -1.05], [3.5, 0.72, -0.6], [3.5, 0.72, 0.6])
    quad('steel', [-3.7, 0.36, -1.05], [-3.7, 0.36, 1.05], [-3.5, 0.72, 0.6], [-3.5, 0.72, -0.6])
    box('steel', -3.5, 0.72, -0.6, 3.5, 1.12, 0.6)
    box('steel', -3.67, 0.2, -0.06, 3.67, 0.34, 0.06)
    for (let filter = 0; filter < 12; filter++) {
      const x = -3.64 + filter * 0.61
      for (const side of [-1, 1]) {
        const inner: [number, number] = [0.32, side * 0.06]
        const outer: [number, number] = [0.12, side * 1.01]
        const [near, far] = side > 0 ? [inner, outer] : [outer, inner]
        quad('enamel', [x, ...near], [x + 0.58, ...near], [x + 0.58, ...far], [x, ...far], [0.27, 0.05, 0.73, 0.22])
      }
    }
  },
  wallShelf({ box }) {
    box('steel', -1.2, 0, -0.18, 1.2, 0.025, 0.18)
    for (const x of [-1, 0, 0.98]) box('steel', x, -0.16, -0.18, x + 0.02, 0, 0.1)
    for (const [x, count] of [[-0.86, 3], [-0.24, 1], [0.84, 4]]) for (let i = 0; i < count; i++) tray(box, x, 0.025 + i * 0.075, 0, 0.26, 0.16, 0.065)
    box('white', 0.16, 0.025, -0.14, 0.46, 0.04, 0.15)
    box('plaid', 0.18, 0.04, -0.13, 0.44, 0.12, 0.12)
  },
  floorDrain({ box }) {
    box('dead', -1.2, 0, -0.15, 1.2, 0.01, 0.15)
    for (const z of [-0.15, 0.12]) box('steel', -1.2, 0.01, z, 1.2, 0.02, z + 0.03)
    for (let bar = 0; bar <= 24; bar++) box('steel', -1.2 + bar * 0.0983, 0.01, -0.12, -1.16 + bar * 0.0983, 0.018, 0.12)
  },
} satisfies PropBuilders
