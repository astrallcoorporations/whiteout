import * as THREE from 'three';

/**
 * Air with light in it, the way a big mountain looks. Distant haze glows warm toward the sun and turns cooler and
 * bluer away from it, instead of one flat fog colour. Only lit materials know where the sun is, so only they get it;
 * everything else keeps the plain fog it always had. Import once, before anything is drawn.
 */
const LIT = '( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON ) )';

THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  vec3 airColor = fogColor;
  #if ${LIT} && NUM_DIR_LIGHTS > 0
    vec3 rayDir = normalize( - vViewPosition );
    float toSun = max( dot( rayDir, directionalLights[ 0 ].direction ), 0.0 );
    vec3 sunLight = min( directionalLights[ 0 ].color * 0.3, vec3( 1.2 ) );
    // Dark air (a tunnel, the night) does not scatter much light.
    float lit = smoothstep( 0.08, 0.45, dot( fogColor, vec3( 0.333 ) ) );
    float glow = pow( toSun, 4.0 ) * 0.6 + pow( toSun, 24.0 ) * 0.5;
    airColor = mix( fogColor * vec3( 0.93, 0.97, 1.05 ), fogColor * vec3( 1.04, 1.0, 0.94 ) + sunLight * vec3( 1.0, 0.84, 0.62 ) * 0.42, clamp( glow, 0.0, 1.0 ) * lit );
    // Thin air high up the view: far peaks fade into the sky, near snow stays crisp.
    fogFactor *= 0.82 + 0.18 * smoothstep( 0.0, 0.35, fogFactor );
    // Mist settles in the valleys: ground far below you sinks into it, ground near your own height stays clear.
    vec3 fromEye = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
    float below = smoothstep( -15.0, -95.0, fromEye.y );
    float reach = smoothstep( 110.0, 380.0, vFogDepth );
    fogFactor = max( fogFactor, below * reach * 0.5 * lit );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, airColor, fogFactor );
#endif
`;
