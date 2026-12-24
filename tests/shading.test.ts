import { ShaderChunk, ShaderLib } from 'three'
import { expect, test } from 'vitest'
import '../src/render/shading.ts'

test.each(['basic', 'lambert', 'standard', 'physical'] as const)('a %s surface never hands an undefined colour to the effects', (name) => {
  const { fragmentShader } = ShaderLib[name]
  const guarded = fragmentShader.replace('#include <opaque_fragment>', ShaderChunk.opaque_fragment)
  expect(guarded.indexOf('isnan(gl_FragColor)')).toBeGreaterThan(guarded.indexOf('gl_FragColor = vec4( outgoingLight'))
  expect(guarded.indexOf('isnan(gl_FragColor)')).toBeLessThan(guarded.indexOf('#include <tonemapping_fragment>'))
})
