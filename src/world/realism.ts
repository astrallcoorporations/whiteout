import * as THREE from 'three';

/**
 * The open mountain's rock: ribs and ledges at three sizes from one sheet that holds which way the stone leans (rg),
 * how far it stands out (b) and how light it is (a). Snow keeps to the ledges and gullies.
 */
export const CRAG_GLSL = `
  uniform sampler2D tCrag;
  vec4 cragTex(vec3 p, vec3 w, float s){
    vec4 a = w.x > w.z ? texture2D(tCrag, p.zy * s) : texture2D(tCrag, p.xy * s);
    return w.y > 0.45 ? mix(a, texture2D(tCrag, p.xz * s), smoothstep(0.45, 0.75, w.y)) : a;
  }
  // p and g in the world, want: how much this wall asks to be bare, hue: the colour of the stone round here.
  void cragAt(vec3 p, vec3 g, float dist, float want, vec3 hue, out vec3 stone, out vec3 lean, out float bare){
    vec3 w = abs(g);
    float fine = 1.0 - smoothstep(70.0, 280.0, dist);
    vec4 r3 = cragTex(p, w, 0.0093);
    vec4 r2 = cragTex(p, w, 0.036);
    vec4 r1 = cragTex(p, w, 0.16);
    float steep = 1.0 - g.y;
    // Ledges run level across a wall, and every one of them has caught some snow.
    float ledge = sin(p.y * 0.62 + (r3.b - 0.5) * 9.0 + (r3.r - 0.5) * 6.0);
    bare = want * 0.5 + (steep - 0.36) * 1.2 + (r3.b - 0.5) * 0.9 + (r2.b - 0.5) * 0.9 + (r1.b - 0.5) * 0.5 * fine - smoothstep(0.55, 1.0, ledge) * 0.42;
    bare = smoothstep(0.33, 0.47, bare) * smoothstep(0.02, 0.16, want);
    vec2 rb = (r3.rg - 0.5) * 1.0 + (r2.rg - 0.5) * 1.3 + (r1.rg - 0.5) * 1.2 * fine;
    lean = normalize(g + (w.x > w.z ? vec3(0.0, rb.y, rb.x) : vec3(rb.x, rb.y, 0.0)));
    float tone = (0.45 + r2.a * 0.62) * (0.55 + r3.a * 0.9) * mix(1.0, 0.45 + r1.a * 1.15, fine);
    vec3 tint = hue / max(dot(hue, vec3(0.3, 0.59, 0.11)), 0.02);
    stone = mix(vec3(0.235, 0.215, 0.225), vec3(0.40, 0.335, 0.29), clamp(r2.a * 0.6 + r3.a * 0.7 - 0.1, 0.0, 1.0)) * tone * 1.5 * mix(vec3(1.0), clamp(tint, 0.0, 1.6), 0.3);
  }`;

/** Flat, level and mid grey: what the crag and powder sheets read as before they arrive. */
export function plainSheet(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** Boulders and rock towers. Vertex colour carries the tint; snow settles on whatever faces up. */
export function stoneMaterial(crag: { value: THREE.Texture }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['tCrag'] = crag;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;\nvarying vec3 vRockN;')
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        mat4 toWorld = modelMatrix;
        #ifdef USE_INSTANCING
          toWorld = modelMatrix * instanceMatrix;
        #endif
        vRockPos = (toWorld * vec4(position, 1.0)).xyz;
        // Towers are stretched many times taller than wide, so the normals have to be squashed to match.
        vec3 stretch = vec3(dot(toWorld[0].xyz, toWorld[0].xyz), dot(toWorld[1].xyz, toWorld[1].xyz), dot(toWorld[2].xyz, toWorld[2].xyz));
        vRockN = normalize(mat3(toWorld) * (normal / stretch));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRockPos;\nvarying vec3 vRockN;\n${CRAG_GLSL}\nfloat stoneBare = 0.0;\nvec3 stoneLean = vec3(0.0, 1.0, 0.0);`)
      .replace(
        '#include <color_fragment>',
        `vec3 stoneColor;
        cragAt(vRockPos, normalize(vRockN), distance(cameraPosition, vRockPos), 1.0, vColor.rgb, stoneColor, stoneLean, stoneBare);
        diffuseColor.rgb = mix(vec3(0.86, 0.91, 1.0), stoneColor, stoneBare);`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, (viewMatrix * vec4(stoneLean, 0.0)).xyz, stoneBare));')
      // Stone in the shade still sees the bright snow all round it.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.17, 0.21, 0.28) * stoneBare;');
  };
  return mat;
}
