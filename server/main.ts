import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { startServer } from './app.ts'

const settings = z
  .object({
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(0).max(65535).default(8787),
    TRUST_PROXY: z.enum(['0', '1']).default('0'),
    ALLOWED_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  })
  .parse(process.env)

const server = await startServer({
  host: settings.HOST,
  port: settings.PORT,
  root: fileURLToPath(new URL('../dist', import.meta.url)),
  trustProxy: settings.TRUST_PROXY === '1',
  origins: settings.ALLOWED_ORIGINS.split(',').filter(Boolean),
})

console.info(`FNIFI on http://${settings.HOST}:${server.port}`)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close().then(
      () => process.exit(0),
      () => process.exit(1),
    )
  })
}
