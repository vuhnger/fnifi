import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { TRACKING_ORIGIN } from '../shared/protocol.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
}

const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data: ${TRACKING_ORIGIN}; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'`,
}

export async function serveStatic(root: string, request: IncomingMessage, response: ServerResponse) {
  const refuse = (status: number) => {
    response.writeHead(status, HEADERS)
    response.end()
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405)
  let path: string
  try {
    path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname)
  } catch {
    return refuse(400)
  }
  if (path.includes('\0')) return refuse(400)
  const base = resolve(root)
  const file = join(base, normalize(path === '/' ? '/index.html' : path))
  if (!file.startsWith(base + sep)) return refuse(404)
  const type = TYPES[extname(file)]
  const info = await stat(file).catch(() => null)
  if (!info?.isFile() || !type) return refuse(404)
  const immutable = path.startsWith('/build/')
  response.writeHead(200, {
    ...HEADERS,
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : path.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache',
  })
  if (request.method === 'HEAD') return response.end()
  await pipeline(createReadStream(file), response).catch(() => response.destroy())
}
