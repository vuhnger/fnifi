import type { Paint } from './paints.ts'
import type { Box, PropBuilders } from './builder.ts'

const SPINES: Paint[] = ['plaid', 'ebony', 'dark', 'plaid', 'enamel', 'ebony', 'white']

function bookRow(box: Box, y: number, side: number, shelf: number) {
  for (let i = 0, x = -0.56; i < 10; i++) {
    const seed = (i * 7 + shelf * 5 + (side + 1) * 3) % 11
    const wide = 0.06 + seed * 0.007
    const [near, far] = [side * 0.02, side * (0.25 - (seed % 3) * 0.02)]
    if (seed !== 4) box(SPINES[seed % SPINES.length], x, y, Math.min(near, far), Math.min(0.56, x + wide), y + 0.22 + (seed % 4) * 0.03, Math.max(near, far))
    x += wide + (seed % 2) * 0.01
  }
}

export const furniture = {
  seminarTable({ box }) {
    box('laminate', -0.8, 0.712, -0.35, 0.8, 0.735, 0.35)
    box('oak', -0.802, 0.71, -0.352, 0.802, 0.734, -0.349)
    for (const x of [-0.7, 0.7]) {
      box('steel', x - 0.025, 0.02, -0.02, x + 0.025, 0.7, 0.02)
      box('steel', x - 0.03, 0, -0.32, x + 0.03, 0.025, 0.32)
      box('steel', x - 0.03, 0.69, -0.3, x + 0.03, 0.712, 0.3)
    }
    box('steel', -0.7, 0.62, -0.015, 0.7, 0.66, 0.015)
  },
  seatRow({ box, quad }) {
    box('ebony', -1.62, 0.71, -0.45, 1.62, 0.745, -0.06)
    box('ebony', -1.62, 0.12, -0.44, 1.62, 0.71, -0.415)
    for (let seat = 0; seat < 5; seat++) {
      const x = -1.28 + seat * 0.64
      box('fabric', x - 0.23, 0.4, 0.04, x + 0.23, 0.47, 0.38)
      quad('fabric', [x + 0.23, 0.45, 0.35], [x - 0.23, 0.45, 0.35], [x - 0.23, 0.86, 0.42], [x + 0.23, 0.86, 0.42])
      quad('ebony', [x - 0.23, 0.38, 0.39], [x + 0.23, 0.38, 0.39], [x + 0.23, 0.87, 0.45], [x - 0.23, 0.87, 0.45])
      quad('ebony', [x - 0.23, 0.87, 0.45], [x + 0.23, 0.87, 0.45], [x + 0.23, 0.86, 0.42], [x - 0.23, 0.86, 0.42])
      quad('ebony', [x + 0.23, 0.38, 0.39], [x + 0.23, 0.45, 0.35], [x + 0.23, 0.86, 0.42], [x + 0.23, 0.87, 0.45])
      quad('ebony', [x - 0.23, 0.45, 0.35], [x - 0.23, 0.38, 0.39], [x - 0.23, 0.87, 0.45], [x - 0.23, 0.86, 0.42])
      box('steel', x - 0.02, 0, 0.18, x + 0.02, 0.4, 0.22)
    }
    for (const x of [-1.6, 0, 1.58]) box('dark', x, 0, -0.42, x + 0.03, 0.71, -0.1)
  },
  longTable({ box }) {
    box('oak', -2.4, 0.71, -0.45, 2.4, 0.75, 0.45)
    for (const x of [-1.9, 0, 1.9]) {
      box('counter', x - 0.03, 0.03, -0.03, x + 0.03, 0.71, 0.03)
      box('counter', x - 0.035, 0, -0.34, x + 0.035, 0.03, 0.34)
      box('counter', x - 0.03, 0.68, -0.36, x + 0.03, 0.71, 0.36)
    }
    for (const x of [-1.2, 1.1]) box('dead', x - 0.06, 0.75, -0.06, x + 0.06, 0.88, 0.06)
  },
  oakBench({ box }) {
    box('oak', -1, 0.12, -0.3, 1, 0.45, 0.3)
    for (const x of [-0.82, 0.78]) {
      box('dark', x, 0, -0.28, x + 0.04, 0.12, -0.24)
      box('dark', x, 0, 0.24, x + 0.04, 0.12, 0.28)
      box('dark', x, 0, -0.28, x + 0.04, 0.03, 0.28)
    }
  },
  barTable({ box }) {
    box('oak', -1.2, 1.06, -0.25, 1.2, 1.1, 0.25)
    for (const x of [-1.05, 1.01]) box('dark', x, 0, -0.03, x + 0.04, 1.06, 0.03)
  },
  barStool({ box }) {
    box('ebony', -0.17, 0.72, -0.17, 0.17, 0.76, 0.17)
    for (const x of [-0.15, 0.13]) for (const z of [-0.15, 0.13]) box('steel', x, 0, z, x + 0.02, 0.72, z + 0.02)
    for (const z of [-0.15, 0.13]) box('steel', -0.15, 0.26, z, 0.15, 0.28, z + 0.02)
  },
  pubTable({ box }) {
    box('ebony', -0.35, 0.7, -0.35, 0.35, 0.74, 0.35)
    box('dark', -0.03, 0.02, -0.03, 0.03, 0.7, 0.03)
    box('dark', -0.24, 0, -0.24, 0.24, 0.02, 0.24)
  },
  lectern({ box, quad }) {
    quad('ebony', [-0.55, 0, 0.36], [0.55, 0, 0.36], [0.75, 1.02, 0.2], [-0.75, 1.02, 0.2])
    quad('ebony', [0.55, 0, -0.36], [-0.55, 0, -0.36], [-0.75, 1.02, -0.2], [0.75, 1.02, -0.2])
    quad('ebony', [0.55, 0, 0.36], [0.55, 0, -0.36], [0.75, 1.02, -0.2], [0.75, 1.02, 0.2])
    quad('ebony', [-0.55, 0, -0.36], [-0.55, 0, 0.36], [-0.75, 1.02, 0.2], [-0.75, 1.02, -0.2])
    box('dark', -0.76, 1.02, -0.36, 0.76, 1.07, 0.36)
  },
  mattress({ box }) {
    box('plaid', -0.45, 0, -1, 0.45, 0.13, 1)
    box('bedding', -0.47, 0.03, -0.35, 0.46, 0.17, 0.98)
    box('bedding', -0.3, 0.13, -0.92, 0.28, 0.24, -0.55)
  },
  receptionDesk({ box }) {
    box('oak', -1.3, 0, 0.32, 1.3, 1.0, 0.38)
    box('counter', -1.34, 1.0, 0.1, 1.34, 1.05, 0.42)
    box('laminate', -1.3, 0.72, -0.4, 1.3, 0.75, 0.32)
    for (const x of [-1.3, 1.26]) box('oak', x, 0, -0.4, x + 0.04, 1.0, 0.32)
  },
  kitchenCounter({ box }) {
    box('dark', -1.18, 0, -0.3, 1.18, 0.1, 0.26)
    box('laminate', -1.2, 0.1, -0.325, 1.2, 0.88, 0.3)
    box('counter', -1.21, 0.88, -0.325, 1.21, 0.92, 0.325)
    for (const x of [-1.2, -0.6, 0, 0.6]) {
      box('dark', x - 0.003, 0.12, 0.297, x + 0.003, 0.87, 0.302)
      box('steel', x + 0.2, 0.8, 0.3, x + 0.4, 0.815, 0.325)
    }
  },
  servingCounter({ box }) {
    box('dark', -1.18, 0, -0.36, 1.18, 0.1, 0.36)
    box('steel', -1.2, 0.1, -0.4, 1.2, 1.01, 0.4)
    box('counter', -1.22, 1.01, -0.42, 1.22, 1.05, 0.42)
  },
  locker({ box, quad }) {
    box('dark', -0.3, 0, -0.25, 0.3, 0.08, 0.24)
    box('counter', -0.31, 0.08, -0.275, 0.31, 2.02, 0.255)
    quad('enamel', [-0.3, 0.09, 0.27], [0.3, 0.09, 0.27], [0.3, 2.01, 0.27], [-0.3, 2.01, 0.27], [0, 0, 1, 1])
    box('steel', 0.2, 0.98, 0.268, 0.235, 1.12, 0.29)
  },
  rack({ box }) {
    for (const x of [-0.99, 0.95]) for (const z of [-0.26, 0.22]) box('steel', x, 0, z, x + 0.04, 2.1, z + 0.04)
    for (const [i, y] of [0.12, 0.72, 1.32, 1.92].entries()) {
      box('steel', -1, y, -0.27, 1, y + 0.03, 0.27)
      if (i === 3) continue
      box('plaid', -0.9 + i * 0.2, y + 0.03, -0.2, -0.4 + i * 0.2, y + 0.36, 0.2)
      box('dark', 0.2 - i * 0.05, y + 0.03, -0.16, 0.85 - i * 0.1, y + 0.3 + i * 0.05, 0.18)
    }
  },
  stack({ box }) {
    for (const x of [-0.6, 0.57]) box('dark', x, 0, -0.29, x + 0.03, 2.35, 0.29)
    for (const [i, y] of [0.08, 0.46, 0.84, 1.22, 1.6, 1.98].entries()) {
      box('dark', -0.57, y, -0.28, 0.57, y + 0.02, 0.28)
      for (const side of [-1, 1]) bookRow(box, y + 0.02, side, i)
    }
  },
} satisfies PropBuilders
