import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'
import { TRACKING_ORIGIN } from '../shared/game/protocol.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.wav': 'audio/wav',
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
  'Strict-Transport-Security': 'max-age=31536000',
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

function readPath(url = '/') {
  try {
    const path = decodeURIComponent(new URL(url, 'http://localhost').pathname)
    return path.includes('\0') ? null : path
  } catch {
    return null
  }
}

function getCacheControl(path: string) {
  if (path.startsWith('/build/')) return 'public, max-age=31536000, immutable'
  return path.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache'
}

async function findFile(root: string, path: string) {
  const base = resolve(root)
  const file = join(base, normalize(path === '/' ? '/index.html' : path))
  const type = TYPES[extname(file)]
  if (!type || !file.startsWith(base + sep)) return null
  const info = await stat(file).catch(() => null)
  return info?.isFile() ? { file, type, info } : null
}

export async function serveStatic(root: string, request: IncomingMessage, response: ServerResponse) {
  const reply = (status: number, headers: OutgoingHttpHeaders = HEADERS, body?: Buffer | null) => {
    response.writeHead(status, headers)
    response.end(body)
  }
  const isHead = request.method === 'HEAD'
  if (request.method !== 'GET' && !isHead) return reply(405)
  const path = readPath(request.url)
  if (path === null) return reply(400)
  const found = await findFile(root, path)
  if (!found) return reply(404)
  const { file, type, info } = found
  const canCompress = COMPRESSIBLE.has(extname(file)) && /\bbr\b/.test(String(request.headers['accept-encoding']))
  const tag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}${canCompress ? '-br' : ''}"`
  const headers = { ...HEADERS, ETag: tag, Vary: 'Accept-Encoding', 'Cache-Control': getCacheControl(path) }
  if (request.headers['if-none-match'] === tag) return reply(304, headers)
  const body = canCompress ? await readCompressed(file, tag) : null
  const described = { ...headers, 'Content-Type': type, 'Content-Length': body?.length ?? info.size, ...(body && { 'Content-Encoding': 'br' }) }
  if (isHead || body) return reply(200, described, isHead ? null : body)
  response.writeHead(200, described)
  await pipeline(createReadStream(file), response).catch(() => response.destroy())
}
