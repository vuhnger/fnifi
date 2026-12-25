import { ShaderChunk } from 'three'

const IS_LIT = 'directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0'
const IS_UNSHADED = 'any( greaterThan( directLight.color, vec3( 0.0 ) ) )'

ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin
  .replaceAll('( directLight.visible && receiveShadow )', `( ${IS_LIT} && receiveShadow )`)
  .replaceAll('RE_Direct( directLight,', `if ( ${IS_LIT} && ${IS_UNSHADED} ) RE_Direct( directLight,`)

const SPREAD_LOOKUPS = /float texelSize = shadowRadius[\s\S]*?shadow \*= 0\.2;/
const SINGLE_LOOKUP = `vec3 axes = abs( bd3D );
			shadow = texture( shadowMap, vec4( bd3D, depthA + depthB / max( max( axes.x, axes.y ), axes.z ) ) );`

ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(SPREAD_LOOKUPS, SINGLE_LOOKUP)

ShaderChunk.opaque_fragment += `
if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
`
