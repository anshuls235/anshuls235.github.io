// The sea of cloud under the aircraft: soft, lumpy tops you can see into, lit by
// the low sun from behind. Its shapes come from two noise pictures the graphics
// chip paints once, so nothing is downloaded. The cloud is drawn at a fraction of
// the screen's resolution into a picture of its own, and only when the view has
// changed; the deck in the scene just shows that picture.
import * as THREE from "three";

/** The highest the cloud reaches, and how deep it goes, in units of 10 m. */
export const CLOUD_TOP = -7.4, CLOUD_DEEP = 10;
const PERIOD = 170; // the pattern repeats this far apart, and is turned and mixed so it never shows

const quad = `void main(){ gl_Position = vec4(position.xy, 0., 1.); }`;
const HASH = /* glsl */ `
vec3 h3(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
// Round cells, wrapping every n: 1 in the middle of a puff, 0 in the creases.
float puffs(vec3 p, float n){ vec3 i = floor(p), f = fract(p); float d = 1.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++){ vec3 g = vec3(x, y, z), r = g + h3(mod(i + g, n)) - f; d = min(d, dot(r, r)); }
  return 1. - sqrt(d); }
float soft(vec3 p, float n){ vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); float s[8]; int k = 0;
  for (int z = 0; z < 2; z++) for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++){ vec3 g = vec3(x, y, z); s[k++] = dot(h3(mod(i + g, n)) * 2. - 1., f - g); }
  return mix(mix(mix(s[0], s[1], u.x), mix(s[2], s[3], u.x), u.y), mix(mix(s[4], s[5], u.x), mix(s[6], s[7], u.x), u.y), u.z) * .5 + .5; }`;

export interface Clouds {
  /** Laid flat at the top of the cloud, this shows the finished picture. */
  mesh: THREE.Mesh;
  /** Draws the picture if the view moved. Leaves the renderer as it found it. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, width: number, height: number, inside: boolean): void;
  dispose(): void;
}

export function buildClouds(uSun: { value: THREE.Vector3 }, uDusk: { value: number }, uOff: { value: THREE.Vector2 }, small: boolean): Clouds {
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  sheet.frustumCulled = false;
  const N3 = small ? 48 : 64, N2 = 512;
  const shape = new THREE.WebGLRenderTarget(N2, N2, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  const curl = new THREE.WebGL3DRenderTarget(N3, N3, N3, { depthBuffer: false });
  curl.texture.wrapS = curl.texture.wrapT = curl.texture.wrapR = THREE.RepeatWrapping; curl.texture.minFilter = curl.texture.magFilter = THREE.LinearFilter;
  const view = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

  const march = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    defines: { SEEK: small ? 20 : 26, FILL: small ? 9 : 12 },
    uniforms: { uSun, uDusk, uOff, uShape: { value: shape.texture }, uCurl: { value: curl.texture }, uSize: { value: new THREE.Vector2() }, uInv: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() } },
    vertexShader: quad,
    fragmentShader: /* glsl */ `precision highp float; precision highp sampler3D;
      uniform sampler2D uShape; uniform sampler3D uCurl; uniform vec2 uSize, uOff; uniform mat4 uInv; uniform vec3 uEye, uSun; uniform float uDusk;
      const float TOP = ${CLOUD_TOP.toFixed(2)}, DEEP = ${CLOUD_DEEP.toFixed(2)}, PER = ${PERIOD.toFixed(1)};
      // How high the cloud stands here, 0..DEEP above its floor.
      float tall(vec2 p, float lod){ p += uOff; vec2 a = textureLod(uShape, p / PER, lod).rg, b = textureLod(uShape, vec2(p.x * .8 - p.y * .6, p.x * .6 + p.y * .8) / (PER * .37) + .37, lod + 1.4).rg;
        return DEEP * clamp(a.r * .74 + b.g * .30 - .06, 0., 1.); }
      float soften = 0.;
      float thick(vec3 p, float far){ float h = tall(p.xz, 0.) - (p.y - (TOP - DEEP));
        vec3 q = vec3(p.x + uOff.x, p.y, p.z + uOff.y); vec2 c = textureLod(uCurl, q / 17., 0.).rg; float f = textureLod(uCurl, q / 5.3 + .3, 0.).g;
        h += (c.r - .55) * 3.4 + ((c.g - .5) * 1.5 + (f - .5) * .75) * far;
        return smoothstep(-.25, 1.9 + soften, h); }
      float n2(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      void main(){
        vec2 s = gl_FragCoord.xy / uSize * 2. - 1.; vec4 w = uInv * vec4(s, 1., 1.); vec3 V = normalize(w.xyz / w.w - uEye);
        vec3 warm = mix(vec3(1., .60, .32), vec3(1., .44, .15), uDusk), hor = mix(vec3(.30, .34, .37), vec3(.285, .225, .235), uDusk);
        float mu = max(dot(V, uSun), 0.); vec3 haze = mix(hor, warm, pow(mu, 3.) * .82);
        float down = -V.y; if (down < .0006) { gl_FragColor = vec4(haze, 1.); return; }
        float t = max(0., (uEye.y - TOP) / down), end = (uEye.y - TOP + DEEP) / down, far0 = t;
        if (t > 620.) { gl_FragColor = vec4(haze, 1.); return; }
        end = min(end, t + 260.);
        // Seek the surface: long strides while high above it, short ones close by.
        float lodk = log2(1. + t * .034), gap = 0., last = t;
        for (int i = 0; i < SEEK; i++){ vec3 p = uEye + V * t; gap = p.y - (TOP - DEEP) - tall(p.xz, lodk) - 1.1; if (gap < 0. || t > end) break; last = t; t += max(.26 + t * .008, gap * (.6 / (down + .42))); }
        if (gap < 0.) for (int i = 0; i < 4; i++){ float m = .5 * (last + t); vec3 p = uEye + V * m; if (p.y - (TOP - DEEP) - tall(p.xz, lodk) - 1.1 < 0.) t = m; else last = m; }
        // From the flight deck we skim the tops, where fine curls would read as wool: keep the big soft shapes.
        float fine = (1. - smoothstep(40., 190., t)) * (1. - .72 * uDusk), ds = .30 + t * .0085; soften = t * .012 + 1.3 * uDusk;
        t += ds * (n2(gl_FragCoord.xy) - .5) * .45;
        // Sunlight comes through the cloud from behind; the sky fills the hollows.
        vec3 key = mix(vec3(1., .74, .50), vec3(1., .50, .24), uDusk) * 3.1;
        vec3 up = mix(vec3(.225, .26, .31), vec3(.150, .155, .220), uDusk), low = mix(vec3(.175, .195, .235), vec3(.112, .108, .152), uDusk);
        float phase = .15 + .50 * pow(mu, 3.) + 1.5 * pow(mu, 22.); vec2 sd = normalize(uSun.xz); float rise = uSun.y / length(uSun.xz);
        vec3 c = vec3(0.); float T = 1.;
        for (int i = 0; i < FILL; i++){
          vec3 p = uEye + V * t; float d = thick(p, fine); d = max(d, smoothstep(1.2, 4.5, tall(p.xz, 1.) - (p.y - (TOP - DEEP))));
          if (d > .004) {
            float y = (p.y - (TOP - DEEP)), od = 0.;
            for (int k = 0; k < 3; k++){ float r = k == 0 ? 1. : k == 1 ? 3.2 : 9.; od += clamp(tall(p.xz + sd * r, 1. + float(k) * .6) - y - r * rise * 1.7, 0., 3.) * (k == 0 ? .38 : .42); }
            float sun = .64 * exp(-od * .90) + .36 * exp(-od * .17);
            float inner = clamp(tall(p.xz, 1.) - y, 0., 6.);
            vec3 L = key * sun * phase * (1. - .55 * exp(-inner * 1.4 - .25)) + mix(low, up, clamp(y / DEEP * 1.25, 0., 1.)) * (.62 + .5 * exp(-inner * .7));
            float a = 1. - exp(-d * ds * 1.15); c += T * a * L; T *= 1. - a; if (T < .02) break;
          }
          t += ds * (1. + float(i) * .25);
        }
        c += T * mix(low, up, .55) * .85;
        float air = 1. - exp(-max(t - 14., 0.) * .0040); air = mix(air, 1., smoothstep(330., 610., far0));
        gl_FragColor = vec4(mix(c, haze, air), 1.);
      }`,
  });

  const show = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uView: { value: view.texture }, uSize: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `uniform sampler2D uView; uniform vec2 uSize;
      void main(){ gl_FragColor = vec4(texture2D(uView, gl_FragCoord.xy / uSize).rgb, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2100, 2100), show);
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = CLOUD_TOP;

  // Clouds are soft enough to be drawn small. A device that still falls behind draws them smaller again, and stays there.
  let ease = 1, late = 0, drawn = 0;
  let painted = false; const was = new Float64Array(36), now = new Float64Array(36);
  function paint(renderer: THREE.WebGLRenderer) {
    const m2 = new THREE.ShaderMaterial({ depthTest: false, toneMapped: false, vertexShader: quad, fragmentShader: /* glsl */ `precision highp float; ${HASH}
      void main(){ vec2 u = gl_FragCoord.xy / ${N2.toFixed(1)}; float big = soft(vec3(u * 4., .5), 4.) * .62 + soft(vec3(u * 8., 2.5), 8.) * .38;
        vec2 w = (vec2(soft(vec3(u * 9., 4.5), 9.), soft(vec3(u * 9., 6.5), 9.)) - .5) * .05; vec2 q = u + w;
        float p1 = puffs(vec3(q * 11., .5), 11.), p2 = puffs(vec3(q * 23., 3.5), 23.), p3 = puffs(vec3(q * 47., 5.5), 47.);
        float heap = smoothstep(.36, .66, big); float r = heap * .42 + p1 * (.26 + .30 * heap) + p2 * .17 + p3 * .07;
        gl_FragColor = vec4(r, p1 * .5 + p2 * .32 + p3 * .18, 0., 1.); }` });
    const m3 = new THREE.ShaderMaterial({ depthTest: false, toneMapped: false, uniforms: { uZ: { value: 0 } }, vertexShader: quad, fragmentShader: /* glsl */ `precision highp float; uniform float uZ; ${HASH}
      void main(){ vec3 u = vec3(gl_FragCoord.xy / ${N3.toFixed(1)}, uZ); float a = puffs(u * 4., 4.), b = puffs(u * 8., 8.), c = puffs(u * 15., 15.);
        gl_FragColor = vec4(a * .62 + b * .26 + c * .12, b * .6 + c * .4, 0., 1.); }` });
    sheet.material = m2; renderer.setRenderTarget(shape); renderer.render(sheet, flat);
    sheet.material = m3; for (let z = 0; z < N3; z++) { m3.uniforms.uZ.value = (z + 0.5) / N3; renderer.setRenderTarget(curl, z); renderer.render(sheet, flat); }
    m2.dispose(); m3.dispose(); painted = true;
  }

  return {
    mesh,
    draw(renderer, camera, width, height, inside) {
      const px = renderer.getPixelRatio(), scale = Math.min(1, ((inside ? 0.45 : small ? 0.6 : 0.52) * ease) / Math.max(1, px * 0.75));
      const w = Math.max(2, Math.round(width * px * scale)), h = Math.max(2, Math.round(height * px * scale));
      now.set(camera.matrixWorld.elements, 0); now.set(camera.projectionMatrix.elements, 16); now[32] = w; now[33] = h; now[34] = uOff.value.x + uOff.value.y * 7; now[35] = uDusk.value + uSun.value.x * 3;
      if (painted && now.every((v, i) => Math.abs(v - was[i]) < 1e-7)) return;
      const at = performance.now(), took = at - drawn; drawn = at;
      if (painted && took < 400) { late = took > 30 ? late + 1 : Math.max(0, late - 2); if (late > 10 && ease > 0.5) { ease *= 0.7; late = 0; } }
      was.set(now);
      const target = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      if (!painted) paint(renderer);
      if (view.width !== w || view.height !== h) view.setSize(w, h);
      march.uniforms.uSize.value.set(w, h); show.uniforms.uSize.value.set(width * px, height * px);
      march.uniforms.uInv.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse); march.uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld);
      sheet.material = march; renderer.setRenderTarget(view); renderer.render(sheet, flat);
      renderer.setRenderTarget(target); renderer.shadowMap.autoUpdate = auto;
    },
    dispose() { shape.dispose(); curl.dispose(); view.dispose(); march.dispose(); show.dispose(); mesh.geometry.dispose(); sheet.geometry.dispose(); },
  };
}
