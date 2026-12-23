import { openBrowser } from './browser.ts'

const { browser, base, close } = await openBrowser()
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
  await page.goto(new URL(process.argv[2], base).href)
  await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
  const report = await page.evaluate(`(() => {
    const { stage, building } = window
    const counts = {}
    const drawn = new Set()
    const label = (object) => { let at = object; while (at.parent && at.parent !== building.root) at = at.parent; const name = at === object ? (object.isInstancedMesh ? 'instanced' : 'merged') + (object.material.name || object.material.uuid.slice(0, 4)) : 'group ' + building.root.children.indexOf(at); return name }
    stage.scene.traverse((object) => { if (object.isMesh) object.onBeforeRender = () => drawn.add(object) })
    stage.render(0.016)
    for (const object of drawn) { const name = label(object); counts[name] = (counts[name] ?? 0) + 1 }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 24)
  })()`)
  console.log(JSON.stringify(report))
} finally {
  await close()
}
