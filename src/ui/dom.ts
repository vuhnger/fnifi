type Child = Node | string | null | false
type Attributes = Record<string, string | number | boolean | ((event: Event) => void)>

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') element.addEventListener(name, value)
    else if (typeof value === 'boolean') element.toggleAttribute(name, value)
    else element.setAttribute(name, String(value))
  }
  element.append(...children.filter((child): child is Node | string => child !== null && child !== false))
  return element
}

export function svg(viewBox: string, ...paths: string[]) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  element.setAttribute('viewBox', viewBox)
  element.setAttribute('aria-hidden', 'true')
  for (const d of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', d)
    element.append(path)
  }
  return element
}

export function restart(element: HTMLElement, animated: string) {
  element.classList.remove(animated)
  void element.offsetWidth
  element.classList.add(animated)
}

export function text(element: HTMLElement, value: string) {
  if (element.textContent !== value) element.textContent = value
}
