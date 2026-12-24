import { ShaderChunk } from 'three'

const IS_LIT = 'directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0'

ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin
  .replaceAll('( directLight.visible && receiveShadow )', `( ${IS_LIT} && receiveShadow )`)
  .replaceAll('RE_Direct( directLight,', `if ( ${IS_LIT} ) RE_Direct( directLight,`)

ShaderChunk.opaque_fragment += `
if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
`
