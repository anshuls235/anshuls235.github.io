// The captain's skin. One material, two strengths:
//
// full   his light is drawn into the skin's own map, blurred at three widths in
//        millimetres and mixed again, red furthest: light that went into the flesh
//        and came out somewhere else.
// light  the same spread from a formula: each colour wraps round the form by its own
//        distance. No extra passes.
//
// Colour is melanin and blood (flesh.ts), shine is two layers, a thin oily one and a
// wide one, and pores are worked out in real millimetres where the camera is close
// enough to see them. Ideas after "Nobody" by Ediz Ege Mercan (MIT); no code from it.
import * as THREE from "three";
import { LIGHT_GLSL } from "../deck-light";
import { FLESH_GLSL, fleshTable } from "./flesh";
import { CAPTAIN_GLSL, type CaptainLight } from "./light";

export interface SkinMaps { tone: THREE.Texture; flesh: THREE.Texture; relief: THREE.Texture; depth: THREE.Texture; folds: THREE.Texture | null }
export interface Skin {
  material: THREE.ShaderMaterial;
  /** x: raised brow, y: frown, z: smile and squint, w: pressed lips. 0 to 1. */
  strain: THREE.Vector4;
  /** Where every bit of skin has moved to since rest, in metres round the head bone, by its place on the map. */
  moved: THREE.Texture;
  dispose(): void;
}

const VERTEX = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  uniform mat4 uToRoom, uToHead, uFromWorld; varying vec2 vUv; varying vec3 vRoom, vN, vRest;
  void main(){
    #include <beginnormal_vertex>
    #include <morphinstance_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    vRest = (uToHead * vec4(position, 1.)).xyz * 1000.;
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    vUv = uv; vec4 w = modelMatrix * vec4(transformed, 1.);
    #ifdef SHIFT
      vN = (uFromWorld * w).xyz - vRest * .001;
    #endif
    vRoom = (uToRoom * w).xyz;
    #ifndef SHIFT
      vN = mat3(uToRoom) * mat3(modelMatrix) * objectNormal;
    #endif
    #ifdef FLAT
      gl_Position = vec4(uv * 2. - 1., 0., 1.);
    #else
      gl_Position = projectionMatrix * viewMatrix * w;
    #endif
  }`;

/** Light arriving at a patch of skin, without its colour. */
const ARRIVING = /* glsl */ `
  uniform sampler2D uDepth;
  // wrap: how far round the form each colour gets by travelling inside the flesh
  vec3 bend(float c, vec3 wrap){ return clamp((vec3(c) + wrap) / ((1. + wrap) * (1. + wrap)), 0., 1.); }
  vec3 arriving(vec3 p, vec3 n, vec3 soft, vec2 uv, vec3 wrap, out vec2 sun){
    vec3 d = texture2D(uDepth, uv).rgb; float ao = d.r, thin = d.g; vec3 open = pow(vec3(ao), vec3(.80, 1.0, 1.08)); // shade in a crease of flesh is red, not grey
    sun = sunSeen(p, soft);
    vec3 e = mix(roomLight(soft), roomLight(n), .5) * open;
    vec3 l = LAMP_AT - p; float far = length(l); l /= far; float side = smoothstep(-.1, .45, ao - .25);
    e += uLampC * bend(dot(n, l), wrap + .18) * open * side * (2.2 / (far * far));
    e += uRimC * bend(dot(n, RIM_D), wrap + .10) * ao;
    e += uSunC * uPower * bend(dot(n, SUN_AT), wrap) * mix(vec3(sun.x), vec3(sun.y, sun.x, sun.x), .6);
    // through the thin parts, ears first: the sun behind him comes out red
    float back = pow(clamp(dot(-soft, SUN_AT) * .6 + .4, 0., 1.), 1.5);
    e += uSunC * uPower * vec3(1.0, .20, .07) * thin * back * mix(.35, 1., sun.y) * .55;
    return e;
  }`;

export function buildSkin(maps: SkinMaps, light: CaptainLight, toHead: THREE.Matrix4, full: boolean): Skin & { attach(head: THREE.SkinnedMesh, bone: THREE.Object3D): void } {
  const strain = new THREE.Vector4(), table = fleshTable(), size = 512;
  const half = (n: number) => new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  const moved = half(256), scale = full ? half(128) : null, arrived = full ? half(size) : null, near = full ? half(size) : null, mid = full ? half(size / 2) : null, wide = full ? half(size / 4) : null;
  const shared = { ...light.uniforms, uToHead: { value: toHead }, uFromWorld: { value: new THREE.Matrix4() }, uTone: { value: maps.tone }, uBlood: { value: maps.flesh }, uRelief: { value: maps.relief }, uDepth: { value: maps.depth }, uFolds: { value: maps.folds }, uFlesh: { value: table }, uStrain: { value: strain } };

  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uNear: { value: near?.texture ?? null }, uMid: { value: mid?.texture ?? null }, uWide: { value: wide?.texture ?? null } },
    defines: { ...(full ? { FULL: "" } : {}), ...(maps.folds ? { FOLDS: "" } : {}) },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      ${LIGHT_GLSL}
      ${CAPTAIN_GLSL}
      ${ARRIVING}
      ${FLESH_GLSL}
      uniform sampler2D uTone, uBlood, uRelief, uFolds, uNear, uMid, uWide; uniform vec4 uStrain; varying vec2 vUv; varying vec3 vN, vRest;
      vec3 cell(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
      // Pores: small pits scattered through space and cut by the skin, so they never stretch. Returns the slope, and in w how deep.
      vec4 pores(vec3 q){ vec3 i = floor(q), f = q - i; vec4 o = vec4(0.);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), r = g + .15 + .7 * cell(i + g) - f; float d2 = dot(r, r), k = exp(-d2 * 9.); o += vec4(r * k * 5., k); }
        return o; }
      void main(){
        vec3 v = normalize(uEye - vRoom), soft = normalize(vN); if (!gl_FrontFacing) soft = -soft;
        // the map's own directions on his skin
        vec3 px = dFdx(vRoom), py = dFdy(vRoom); vec2 ux = dFdx(vUv), uy = dFdy(vUv); vec3 a = cross(py, soft), b = cross(soft, px);
        vec3 t = a * ux.x + b * uy.x, c = a * ux.y + b * uy.y; float s = inversesqrt(max(max(dot(t, t), dot(c, c)), 1e-20)); t *= s; c *= s;
        vec4 rel = texture2D(uRelief, vUv), look = texture2D(uBlood, vUv); float tone = texture2D(uTone, vUv).r; vec3 deep = texture2D(uDepth, vUv).rgb;
        vec2 tilt = (rel.rg * 2. - 1.) * 1.15; float hairy = look.b, rough = rel.b, blood = look.g, sheen = 1.; vec3 pale = vec3(1.);
        #ifdef FOLDS
          // creases that form as he moves: each strain draws its own
          vec3 fold = texture2D(uFolds, vUv).rgb; vec2 e = vec2(1. / 512., 0.);
          vec3 fx = texture2D(uFolds, vUv + e.xy).rgb - fold, fy = texture2D(uFolds, vUv + e.yx).rgb - fold; float crease = dot(fold - .5, uStrain.xyz);
          tilt += vec2(dot(fx, uStrain.xyz), dot(fy, uStrain.xyz)) * 5.; blood += .10 * max(-crease, 0.) + .045 * uStrain.z * smoothstep(.10, .0, length((vUv - vec2(vUv.x < .5 ? .33 : .67, .60)) * vec2(1., 1.2))) - .07 * uStrain.w * smoothstep(.09, .03, length((vUv - vec2(.5, .77)) * vec2(1., 2.4)));
          sheen -= clamp(-crease, 0., 1.) * .8;
          // drawn tight over his teeth, his lips go paler and pinker
          float lipped = smoothstep(1.1, .75, length((vUv - vec2(.5, .772)) / vec2(.098, .036))) * uStrain.z; pale = 1. + lipped * vec3(.62, .34, .34); pale *= 1. - .34 * uStrain.z * clamp(-crease * 2.2, 0., 1.);
        #endif
        vec3 n = normalize(soft + t * tilt.x + c * tilt.y);
        // relief too fine for the maps, by the size of a pixel on his skin
        float mm = length(px) * 1000., close = smoothstep(.34, .10, mm) * (1. - .8 * hairy); vec3 nf = n;
        if (close > .01) { vec4 p1 = pores(vRest / 1.15), p2 = pores(vRest / .52 + 7.); vec3 g = p1.xyz * .10 + p2.xyz * .085; g -= soft * dot(g, soft); nf = normalize(n + g * close * (.7 + .5 * deep.b)); rough += .05 * close * p1.w; }
        // colour: melanin and blood, then what else the scan showed
        vec3 skin = fleshColour(look.r, blood) * (2. * tone * tone); float y = dot(skin, vec3(.3, .6, .1)); skin = mix(skin, y * vec3(1.0, .93, .92), hairy * .8) * pale * (1. - .42 * hairy * smoothstep(.56, .64, vUv.y));
        vec2 sun; vec3 wrap = vec3(.42, .16, .10) * (1. - hairy * .7), e0;
        #ifdef FULL
          e0 = arriving(vRoom, n, soft, vUv, vec3(.05, .02, .01), sun);
          vec4 B1 = texture2D(uNear, vUv), B2 = texture2D(uMid, vUv), B3 = texture2D(uWide, vUv); B1.rgb /= max(B1.a, 1e-3); B2.rgb /= max(B2.a, 1e-3); B3.rgb /= max(B3.a, 1e-3);
          vec3 w0 = mix(vec3(.24, .46, .60), vec3(.8), hairy), rest = 1. - w0; e0 = e0 * w0 + (B1.rgb * vec3(.27, .50, .66) + B2.rgb * vec3(.33, .33, .26) + B3.rgb * vec3(.40, .17, .08)) * rest;
        #else
          vec3 e1 = arriving(vRoom, n, soft, vUv, wrap, sun); e0 = e1;
        #endif
        vec3 col = skin * e0 * .31831;
        // shine: a thin oily layer over a wide one
        float a1 = max(rough * rough * .55, .045), a2 = clamp(rough * rough * 1.9, .12, .9), nv = max(dot(nf, v), 0.); vec3 l = normalize(LAMP_AT - vRoom), r = reflect(-v, nf), shine = vec3(0.);
        float lit = smoothstep(.15, .75, deep.r) * sheen * (1. - .72 * hairy) * smoothstep(0., .25, deep.b + .1);
        // the lamp is wide: its reflection is a soft patch, not a spot
        vec3 at = onLamp(vRoom, r); vec2 k = clamp(at.xy, -1., 1.); vec3 lr = normalize(LAMP_AT + LAMP_W * k.x + LAMP_H * k.y - vRoom); float wide1 = a1 + .10;
        float f = schlick(.028, dot(v, normalize(lr + v))); shine += uLampC * f * (.45 * glint(nf, v, lr, wide1) + .55 * glint(n, v, lr, a2 + .05)) * .58;
        shine += uSunC * uPower * sun.x * min(schlick(.028, dot(v, normalize(SUN_AT + v))), .34) * (.4 * glint(nf, v, SUN_AT, a1 + .06) + .6 * glint(n, v, SUN_AT, a2)) * .55;
        shine += uRimC * min(schlick(.028, dot(v, normalize(RIM_D + v))), .22) * glint(n, v, RIM_D, a2 + .10) * .40;
        float g0 = schlick(.028, nv) * (1. - rough * .75); g0 = min(g0, .16); shine += roomLight(r) * g0 * .26 + windowIn(vRoom, r, .5 + .4 * rough) * g0 * .3;
        col += shine * lit;
        // the finest hairs on his skin catch light where he turns away
        float edge = pow(1. - nv, 3.5); col += (roomLight(-v) * .010 + uSunC * uPower * sun.y * .022 * smoothstep(.1, .8, dot(-v, SUN_AT))) * edge * (1. - hairy) * deep.r;
        gl_FragColor = vec4(col + cabinAir() * mix(.8, .3, hairy * smoothstep(.56, .64, vUv.y)), 1.); // the haze must not wash out his beard: it draws his jaw
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  // —— the passes on his own map
  const flat = (define: string, frag: string) => new THREE.ShaderMaterial({ uniforms: shared, defines: { FLAT: "", [define]: "" }, vertexShader: VERTEX, side: THREE.DoubleSide, depthTest: false, depthWrite: false, fragmentShader: frag });
  const shiftMat = flat("SHIFT", `varying vec3 vN; void main(){ gl_FragColor = vec4(vN, 1.); }`);
  const scaleMat = full ? flat("SCALE", `varying vec3 vRest; void main(){ gl_FragColor = vec4(length(dFdx(vRest)), length(dFdy(vRest)), 0., 1.) ; }`) : null; // mm a texel
  const lightMat = full ? flat("LIGHT", `#include <common>\n#include <packing>\n uniform vec3 uEye; varying vec3 vRoom, vN; varying vec2 vUv;\n${CAPTAIN_GLSL}\n${ARRIVING}\n void main(){ vec2 s; vec3 n = normalize(vN); gl_FragColor = vec4(arriving(vRoom, n, n, vUv, vec3(.02), s), 1.); }`) : null;
  const blurMat = full ? new THREE.ShaderMaterial({
    uniforms: { uFrom: { value: null }, uScale: { value: scale!.texture }, uMm: { value: 1 } }, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`,
    // Two rings of six and the middle: close to a bell curve of width uMm, stretched as the map is stretched.
    fragmentShader: `uniform sampler2D uFrom, uScale; uniform float uMm; varying vec2 vUv;
      void main(){ vec2 mm = texture2D(uScale, vUv).xy * 128.; vec4 c = texture2D(uFrom, vUv); if (mm.x < 1. || mm.y < 1.) { gl_FragColor = c; return; }
        vec2 k = min(uMm / mm, vec2(.03)); vec4 o = c * .16;
        for (int i = 0; i < 6; i++) { float t = float(i) * 1.0472; vec2 d = vec2(cos(t), sin(t)); o += texture2D(uFrom, vUv + d * k * .9) * .088; d = vec2(cos(t + .5236), sin(t + .5236)); o += texture2D(uFrom, vUv + d * k * 1.9) * .052; }
        gl_FragColor = o; }`,
  }) : null;
  const stage = new THREE.Scene(), cam = new THREE.Camera(); stage.matrixWorldAutoUpdate = false;
  const tri = new THREE.BufferGeometry(); tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri, undefined); quad.frustumCulled = false;
  const blurStage = new THREE.Scene(); blurStage.add(quad);
  const clear = new THREE.Color(); let measured = false, inside = false;

  return {
    material, strain, moved: moved.texture,
    attach(head, bone) {
      const twin = new THREE.SkinnedMesh(head.geometry, shiftMat); twin.bind(head.skeleton, head.bindMatrix); twin.frustumCulled = false; twin.matrixWorldAutoUpdate = false; stage.add(twin);
      twin.morphTargetInfluences = head.morphTargetInfluences;
      // Just before he is drawn the sun's shadow and his pose are ready: light him on his own map then.
      head.onBeforeRender = (renderer) => {
        if (inside) return; inside = true;
        const was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, alpha = renderer.getClearAlpha(), wipe = renderer.autoClear, tone = renderer.toneMapping; renderer.getClearColor(clear);
        renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0x000000, 0); renderer.autoClear = true; renderer.toneMapping = THREE.NoToneMapping;
        twin.matrixWorld.copy(head.matrixWorld); shared.uFromWorld.value.copy(bone.matrixWorld).invert(); twin.bindMatrixInverse.copy(head.bindMatrixInverse);
        const draw = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => { twin.material = m; renderer.setRenderTarget(to); renderer.render(stage, cam); };
        const blur = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, mm: number) => { blurMat!.uniforms.uFrom.value = from.texture; blurMat!.uniforms.uMm.value = mm; quad.material = blurMat!; renderer.setRenderTarget(to); renderer.render(blurStage, cam); };
        draw(shiftMat, moved);
        if (full) {
          if (!measured) { draw(scaleMat!, scale!); measured = true; }
          draw(lightMat!, arrived!); blur(arrived!, near!, 0.7); blur(near!, mid!, 1.7); blur(mid!, wide!, 4.2);
        }
        renderer.setRenderTarget(was); renderer.shadowMap.autoUpdate = auto; renderer.setClearColor(clear, alpha); renderer.autoClear = wipe; renderer.toneMapping = tone; inside = false;
      };
    },
    dispose() { for (const t of [moved, scale, arrived, near, mid, wide]) t?.dispose(); for (const m of [material, shiftMat, scaleMat, lightMat, blurMat]) m?.dispose(); table.dispose(); },
  };
}
