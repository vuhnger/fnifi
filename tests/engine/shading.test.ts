import { ShaderChunk, ShaderLib } from 'three'
import { expect, test } from 'vitest'
import '../../src/render/engine/shading.ts'

test.each(['basic', 'lambert', 'standard', 'physical'] as const)('a %s surface never hands an undefined colour to the effects', (name) => {
  const { fragmentShader } = ShaderLib[name]
  const guarded = fragmentShader.replace('#include <opaque_fragment>', ShaderChunk.opaque_fragment)
  expect(guarded.indexOf('isnan(gl_FragColor)')).toBeGreaterThan(guarded.indexOf('gl_FragColor = vec4( outgoingLight'))
  expect(guarded.indexOf('isnan(gl_FragColor)')).toBeLessThan(guarded.indexOf('#include <tonemapping_fragment>'))
})

test('a surface does no work for a light that cannot reach it', () => {
  const lit = 'directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0'
  const lines = ShaderChunk.lights_fragment_begin.split('\n')
  const costly = lines.filter((line) => /RE_Direct\( directLight|get(Point|Sun)?Shadow\(/.test(line))
  expect(costly.length).toBeGreaterThan(5)
  for (const line of costly) expect(line).toContain(lit)
})

test('a surface in full shadow skips the shine of that light', () => {
  const lines = ShaderChunk.lights_fragment_begin.split('\n').filter((line) => line.includes('RE_Direct( directLight'))
  expect(lines.length).toBeGreaterThan(1)
  for (const line of lines) expect(line).toContain('any( greaterThan( directLight.color, vec3( 0.0 ) ) )')
})

test('a lamp shadow is looked up once per pixel, and the torch shadow keeps its soft edge', () => {
  const [torch, lamps] = ShaderChunk.shadowmap_pars_fragment.split('float getPointShadow( samplerCubeShadow')
  expect(lamps.split('#elif')[0].match(/texture\( shadowMap/g)).toHaveLength(1)
  expect(lamps).not.toContain('vogelDiskSample')
  expect(torch.match(/texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample/g)).toHaveLength(5)
})
