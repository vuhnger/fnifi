import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'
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

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.hdr', '.txt', '.md'])
const BROTLI_OPTIONS = { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }

const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data: ${TRACKING_ORIGIN}; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'`,
}

const compress = promisify(brotliCompress)
const compressed = new Map<string, { tag: string; body: Promise<Buffer> }>()

function readCompressed(file: string, tag: string) {
  const known = compressed.get(file)
  if (known?.tag === tag) return known.body
  const body = readFile(file).then((content) => compress(content, BROTLI_OPTIONS))
  body.catch(() => compressed.delete(file))
  compressed.set(file, { tag, body })
  return body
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
  const canCompress = COMPRESSIBLE.has(extname(file)) && /\bbr\b/.test(String(request.headers['accept-encoding']))
  const tag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}${canCompress ? '-br' : ''}"`
  const headers = {
    ...HEADERS,
    ETag: tag,
    Vary: 'Accept-Encoding',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : path.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache',
  }
  if (request.headers['if-none-match'] === tag) {
    response.writeHead(304, headers)
    return response.end()
  }
  const body = canCompress ? await readCompressed(file, tag) : null
  response.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Length': body?.length ?? info.size, ...(body && { 'Content-Encoding': 'br' }) })
  if (request.method === 'HEAD') return response.end()
  if (body) return response.end(body)
  await pipeline(createReadStream(file), response).catch(() => response.destroy())
}
