export function createStorage({ isBlocked = false } = {}) {
  const saved = new Map<string, string>()
  const guard = () => {
    if (isBlocked) throw new DOMException('blocked', 'SecurityError')
  }
  return {
    getItem: (key: string) => (guard(), saved.get(key) ?? null),
    setItem: (key: string, value: string) => (guard(), void saved.set(key, value)),
  }
}
