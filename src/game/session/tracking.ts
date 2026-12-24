import { TRACKING_ORIGIN } from '../../../shared/game/protocol.ts'

const TIMEOUT_MS = 5000

export type TrackedEvent = 'opened' | 'night started' | 'night ended'

export function createTracker(key: string | undefined) {
  const visit = crypto.randomUUID()
  return (event: TrackedEvent, properties: Record<string, string | number> = {}) => {
    if (!key) return
    void fetch(`${TRACKING_ORIGIN}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({ api_key: key, event, distinct_id: visit, properties: { ...properties, $process_person_profile: false, $geoip_disable: true } }),
    }).catch(() => undefined)
  }
}
