// A believable Earth in one opaque shader: NASA Blue Marble day colour, city
// lights on the night side, ocean glint from a water mask, and clouds composited
// in the same pass (with their own shadows) so nothing needs depth sorting.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { palette, type Place } from "./countries";

export interface City { id: string; name: string; code: string; lon: number; lat: number }

export function lonLat(lon: number, lat: number, r = 1): THREE.Vector3 {
  const phi = ((lon + 180) / 360) * Math.PI * 2;
  const la = (lat * Math.PI) / 180;
  return new THREE.Vector3(-Math.cos(phi) * Math.cos(la) * r, Math.sin(la) * r, Math.sin(phi) * Math.cos(la) * r);
}

const earthVert = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const earthFrag = /* glsl */ `
uniform sampler2D uDay, uNight, uCloud, uSurf, uMarks; uniform vec3 uSun, uHome, uAway; uniform float uCloudShift, uExposure, uMark, uTime;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
float eh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float en(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(eh(i), eh(i + vec2(1, 0)), f.x), mix(eh(i + vec2(0, 1)), eh(i + vec2(1, 1)), f.x), f.y); }
void main(){
  vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vP);
  float ndl = dot(n, uSun);
  float lit = smoothstep(-0.08, 0.35, ndl);
  vec2 cuv = vUv + vec2(uCloudShift, 0.);
  float cloud = texture2D(uCloud, cuv).r; cloud = smoothstep(0.08, 0.95, cloud);
  // cloud shadow: sample the cloud map offset away from the sun along the surface
  float shadow = smoothstep(0.1, 0.9, texture2D(uCloud, cuv + vec2(0.0018, -0.0012)).r);
  vec3 day = texture2D(uDay, vUv).rgb;
  // Close up the photograph runs out of detail: bring back its own edges, then let
  // fine ridges and dry patches carry on where the picture stops.
  vec2 ts = vec2(textureSize(uDay, 0)); float mag = max(fwidth(vUv.x) * ts.x, fwidth(vUv.y) * ts.y), near = 1. - smoothstep(.35, 1.1, mag);
  if (near > 0.) {
    day = max(day + (day - textureLod(uDay, vUv, 2.2).rgb) * .75 * near, 0.);
    vec2 q = vUv * vec2(2., 1.) * 900.; q += 1.4 * vec2(en(q * .31), en(q * .31 + 9.));
    float rough = en(q) * .5 + en(q * 2.3 + 3.) * .3 + en(q * 5.1 + 7.) * .2;
    day *= 1. + (rough - .5) * .62 * near * (1. - texture2D(uSurf, vUv).r);
  }
  vec2 s = texture2D(uSurf, vUv).rg; float water = s.r;
  day = mix(day, day * vec3(0.82, 0.92, 1.05), water * 0.5);
  vec3 col = day * (1.0 - 0.45 * shadow) * (max(ndl, 0.) * 1.15 + 0.012);
  vec3 h = normalize(uSun + v);
  float glint = pow(max(dot(n, h), 0.), 900.) * 0.07 + pow(max(dot(n, h), 0.), 60.) * 0.004;
  col += vec3(1.0, 0.93, 0.8) * glint * water * (1. - cloud) * step(0., ndl);
  float lights = texture2D(uNight, vUv).r; lights = pow(lights, 1.6);
  col += vec3(1.0, 0.72, 0.42) * lights * (1. - lit) * (1. - cloud * 0.85) * 1.9;
  vec3 cloudCol = vec3(1.0, 0.985, 0.96) * (max(ndl, 0.) * 1.05 + 0.006);
  // a warm band along the terminator
  cloudCol *= mix(vec3(1.), vec3(1.0, 0.72, 0.5), smoothstep(0.35, 0.0, ndl) * step(0.0, ndl));
  // Home and the countries he has been to, from a map drawn once with soft edges
  // (drawMarks), so the border is a smooth curve at any distance. Marked land is lit
  // from within in its colour so it reads on the night side too, with a fine border
  // and a slow band of light that sweeps across.
  vec2 m = texture2D(uMarks, vUv, 1.6).rg; // a little softer than the screen needs, so the border never steps
  float fill = max(m.r, m.g);
  vec3 tint = m.r >= m.g ? uHome : uAway;
  float face = smoothstep(0.1, 0.32, dot(n, v));
  float inside = smoothstep(0.4, 0.6, fill) * uMark;
  float fw = max(fwidth(fill), 1e-4);
  float line = (1. - smoothstep(fw * 0.25, fw * 1.1, abs(fill - 0.5))) * uMark * face;
  float luma = dot(col, vec3(0.3, 0.59, 0.11));
  float sweep = pow(max(0., sin(vUv.x * 18.85 - uTime * 0.9)), 30.);
  vec3 glowLand = tint * (0.11 + 1.25 * luma + sweep * 0.35) + col * 0.3;
  col = mix(col, glowLand, inside * 0.9);
  col = mix(col, cloudCol, cloud * 0.92 * (1. - inside * 0.75));
  col = mix(col, mix(tint, vec3(1.), 0.25) * 1.05, line * .9);
  float rim = pow(1. - max(dot(n, v), 0.), 2.6);
  col += vec3(0.32, 0.6, 1.0) * rim * smoothstep(-0.25, 0.4, ndl) * 0.55;
  gl_FragColor = vec4(col * uExposure, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// The country map holds one country number a texel. This turns it into two soft
// masks (R home, G visited), once: each texel averages its neighbours, so the half
// way line between in and out runs smoothly instead of round the texels.
const marksFrag = /* glsl */ `
uniform sampler2D uIds, uPal; varying vec2 vUv;
vec2 markAt(vec2 uv){
  vec2 c = texture2D(uIds, uv).rg;
  float id = floor(c.r * 255. + 0.5) + 256. * floor(c.g * 255. + 0.5);
  return texture2D(uPal, vec2((mod(id, 256.) + 0.5) / 256., (floor(id / 256.) + 0.5) / 2.)).rg;
}
void main(){
  vec2 px = 1. / vec2(4096., 2048.), sum = vec2(0.); float all = 0.;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    float w = exp(-float(x * x + y * y) / 3.4); all += w;
    sum += w * markAt(vUv + vec2(float(x), float(y)) * px);
  }
  gl_FragColor = vec4(sum / all, 0., 1.);
}`;

const atmoVert = /* glsl */ `
varying vec3 vN; varying vec3 vP;
void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const atmoFrag = /* glsl */ `
uniform vec3 uSun; varying vec3 vN; varying vec3 vP;
void main(){
  vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vP);
  float d = clamp(-dot(n, v), 0., 1.);           // 0 at the outer edge, ~0.33 at the Earth's limb
  float a = pow(smoothstep(0.0, 0.34, d), 2.4);
  float sun = smoothstep(-0.45, 0.55, dot(n, uSun));
  vec3 c = mix(vec3(0.10, 0.30, 0.95), vec3(0.45, 0.75, 1.0), sun);
  gl_FragColor = vec4(c * a * (0.06 + 1.1 * sun), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const arcFrag = /* glsl */ `
uniform float uDraw; uniform vec3 uColor; varying vec2 vUv;
void main(){
  if (vUv.x > uDraw) discard;
  float head = smoothstep(uDraw - 0.08, uDraw, vUv.x);
  float edge = 1. - abs(vUv.y - 0.5) * 2.;
  gl_FragColor = vec4(uColor * (0.85 + head * 1.6) * (0.55 + edge * 0.6), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Lines keep the same fine width on screen from any distance: the tube is drawn in
// toward its middle to `uFine` of the picture's height, and never swells past its own size.
const LINE_GLSL = /* glsl */ `
uniform float uFine;
vec3 thin(float r){
  vec3 mid = position - normal * r;
  float w = (projectionMatrix * modelViewMatrix * vec4(mid, 1.)).w;
  return mid + normal * min(r, uFine * w / projectionMatrix[1][1]);
}`;

// Flight lines from the flight origin (India) to every country he has been to. Each line draws in
// on its own beat, then a light runs along it now and then, like a departure.
const tripVert = /* glsl */ `
${LINE_GLSL}
attribute float aPhase; varying vec2 vUv; varying float vPhase;
void main(){ vUv = uv; vPhase = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(thin(0.0026),1.); }`;
const tripFrag = /* glsl */ `
uniform float uTime, uShow, uGrow; uniform vec3 uColor; varying vec2 vUv; varying float vPhase;
void main(){
  float t = vUv.x;
  float draw = clamp(uGrow * 1.8 - vPhase * 0.8, 0., 1.);
  if (t > draw || uShow < 0.002) discard;
  float head = fract(uTime * 0.16 + vPhase * 1.7) * 1.6;
  float trail = smoothstep(head - 0.28, head, t) * step(t, head);
  float tip = smoothstep(draw - 0.06, draw, t) * step(draw, 0.999);
  float edge = 1. - abs(vUv.y - 0.5) * 2.;
  vec3 c = uColor * (0.32 + trail * 2.6 + tip * 2.2) * (0.35 + edge * 0.75);
  gl_FragColor = vec4(c * uShow, 1.);
}`;

const glowVert = /* glsl */ `
attribute float aHome; uniform float uSize; varying float vHome; varying float vFace;
void main(){
  vHome = aHome;
  vec4 w = modelMatrix * vec4(position, 1.);
  vec3 c = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
  vFace = dot(normalize(w.xyz - c), normalize(cameraPosition - w.xyz));
  gl_Position = projectionMatrix * viewMatrix * w;
  gl_PointSize = uSize;
}`;
const glowFrag = /* glsl */ `
uniform float uShow; uniform vec3 uHome, uAway; varying float vHome; varying float vFace;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.;
  float a = exp(-r * r * 5.) * (1. - smoothstep(0.8, 1., r)) * smoothstep(0.05, 0.3, vFace) * uShow;
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(uAway, uHome, vHome) * a * 0.9, 1.);
}`;

export class Earth {
  readonly root = new THREE.Group();
  readonly lean = new THREE.Group();
  readonly tilt = new THREE.Group();
  readonly spin = new THREE.Group();
  readonly sun = new THREE.Vector3(-0.85, 0.3, 0.43).normalize();
  private mat: THREE.ShaderMaterial;
  private atmo: THREE.ShaderMaterial;
  private arcs: { mat: THREE.ShaderMaterial; curve: THREE.CatmullRomCurve3 }[] = [];
  readonly marker: THREE.Mesh;
  private markers: THREE.Mesh[] = [];
  private hiRes = false;
  private trips: THREE.ShaderMaterial;
  private anchors: THREE.Vector3[];
  private glow: THREE.ShaderMaterial;
  /** Half a line's width as a share of the picture's height. */
  private fine = { value: 0.0017 };
  private marks: { ids: THREE.Texture; pal: THREE.Texture } | null = null;

  constructor(private cities: City[], places: Place[], loader: THREE.TextureLoader, base: string, maxAniso: number, onMap: () => void = () => {}) {
    this.anchors = places.map((x) => lonLat(x.lon, x.lat, 1.0));
    // The country map is read texel by texel: no filtering, no mipmaps.
    const ids = loader.load(`${base}assets/earth/country-ids.webp`, () => onMap());
    ids.colorSpace = THREE.NoColorSpace; ids.generateMipmaps = false;
    ids.minFilter = ids.magFilter = THREE.NearestFilter; ids.wrapS = THREE.RepeatWrapping;
    const pal = new THREE.DataTexture(palette(places), 256, 2, THREE.RGBAFormat);
    pal.minFilter = pal.magFilter = THREE.NearestFilter; pal.needsUpdate = true;
    this.marks = { ids, pal };
    const none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true;
    const tex = (name: string, srgb = true) => {
      const t = loader.load(`${base}assets/earth/${name}`);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = Math.min(8, maxAniso);
      return t;
    };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: earthVert, fragmentShader: earthFrag,
      uniforms: {
        uDay: { value: tex("day-2k.webp") }, uNight: { value: tex("night-2k.webp") },
        uCloud: { value: tex("clouds-2k.webp", false) }, uSurf: { value: tex("surface-1k.png", false) },
        uMarks: { value: none }, uMark: { value: 1 }, uTime: { value: 0 },
        uHome: { value: new THREE.Color("#ffbf6b") }, uAway: { value: new THREE.Color("#70ffdf") },
        uSun: { value: this.sun.clone() }, uCloudShift: { value: 0 }, uExposure: { value: 1.15 },
      },
    });
    const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 112), this.mat);
    this.atmo = new THREE.ShaderMaterial({
      vertexShader: atmoVert, fragmentShader: atmoFrag, side: THREE.BackSide,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      uniforms: { uSun: { value: this.sun.clone() } },
    });
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.06, 96, 64), this.atmo);
    atmo.renderOrder = 2;
    this.spin.add(globe);
    this.tilt.add(this.spin);
    this.lean.add(this.tilt);
    this.root.add(this.lean, atmo);

    const byId = Object.fromEntries(cities.map((c) => [c.id, c]));
    const legs: [string, string][] = [["bengaluru", "delhi"], ["delhi", "dubai"]];
    for (const [a, b] of legs) {
      const p = lonLat(byId[a].lon, byId[a].lat), q = lonLat(byId[b].lon, byId[b].lat);
      const pts: THREE.Vector3[] = [];
      const ang = p.angleTo(q);
      for (let i = 0; i <= 96; i++) {
        const t = i / 96;
        const v = new THREE.Vector3().copy(p).multiplyScalar(Math.sin((1 - t) * ang) / Math.sin(ang))
          .add(q.clone().multiplyScalar(Math.sin(t * ang) / Math.sin(ang)));
        pts.push(v.normalize().multiplyScalar(1.004 + Math.sin(Math.PI * t) * ang * 0.09));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const mat = new THREE.ShaderMaterial({
        vertexShader: `${LINE_GLSL} varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(thin(0.0032),1.); }`,
        fragmentShader: arcFrag, uniforms: { uFine: this.fine, uDraw: { value: 0 }, uColor: { value: new THREE.Color("#70ffdf") } },
      });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.0032, 8, false), mat);
      this.spin.add(tube);
      this.arcs.push({ mat, curve });
    }
    const dotGeo = new THREE.CircleGeometry(0.0085, 24);
    for (const c of cities) {
      const m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: "#e9f4f0", toneMapped: false }));
      const pos = lonLat(c.lon, c.lat, 1.0025);
      m.position.copy(pos); m.lookAt(pos.clone().multiplyScalar(2));
      this.spin.add(m); this.markers.push(m);
    }
    // Flight lines from the origin (India) to every country he has been to.
    const from = places.find((x) => x.origin);
    const hub = from ? lonLat(from.lon, from.lat) : null;
    const dests = hub ? places.filter((x) => !x.home && !x.origin) : [];
    const geos = dests.map((x, i, all) => {
      const q = lonLat(x.lon, x.lat); const ang = hub!.angleTo(q);
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 64; k++) {
        const t = k / 64;
        const v = hub!.clone().multiplyScalar(Math.sin((1 - t) * ang) / Math.sin(ang)).add(q.clone().multiplyScalar(Math.sin(t * ang) / Math.sin(ang)));
        pts.push(v.normalize().multiplyScalar(1.003 + Math.sin(Math.PI * t) * Math.min(0.12, 0.02 + ang * 0.07)));
      }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.0026, 6, false);
      g.setAttribute("aPhase", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i / all.length), 1));
      return g;
    });
    this.trips = new THREE.ShaderMaterial({
      vertexShader: tripVert, fragmentShader: tripFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uFine: this.fine, uTime: { value: 0 }, uShow: { value: 0 }, uGrow: { value: 0 }, uColor: { value: new THREE.Color("#70ffdf") } },
    });
    if (geos.length) {
      const trips = new THREE.Mesh(mergeGeometries(geos), this.trips);
      geos.forEach((g) => g.dispose());
      trips.renderOrder = 1;
      this.spin.add(trips);
    }
    // A soft glow on each marked place, so even Singapore shows from afar.
    this.glow = new THREE.ShaderMaterial({
      vertexShader: glowVert, fragmentShader: glowFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uShow: { value: 0 }, uSize: { value: 30 * Math.min(window.devicePixelRatio || 1, 2) }, uHome: { value: new THREE.Color("#ffbf6b") }, uAway: { value: new THREE.Color("#70ffdf") } },
    });
    if (places.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(places.flatMap((x) => lonLat(x.lon, x.lat, 1.004).toArray())), 3));
      g.setAttribute("aHome", new THREE.BufferAttribute(new Float32Array(places.map((x) => (x.home ? 1 : 0))), 1));
      const pts = new THREE.Points(g, this.glow);
      pts.renderOrder = 1;
      this.spin.add(pts);
    }
    // The aircraft at globe scale is a small light, never a continent-sized model.
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.0), toneMapped: false }));
    this.marker.visible = false;
    this.spin.add(this.marker);
  }

  /** Draws the marked countries' soft masks, once their map has arrived. Call before each frame; it does its work once. */
  drawMarks(renderer: THREE.WebGLRenderer) {
    const m = this.marks;
    if (!m || !(m.ids.image as HTMLImageElement | undefined)?.width) return;
    this.marks = null;
    const target = new THREE.WebGLRenderTarget(4096, 2048, { format: THREE.RGFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false, anisotropy: 4 });
    const mat = new THREE.ShaderMaterial({
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: marksFrag, uniforms: { uIds: { value: m.ids }, uPal: { value: m.pal } }, depthTest: false, depthWrite: false, toneMapped: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target); renderer.render(quad, new THREE.Camera()); renderer.setRenderTarget(was);
    (this.mat.uniforms.uMarks.value as THREE.Texture).dispose();
    this.mat.uniforms.uMarks.value = target.texture;
    // The number map has done its job.
    quad.geometry.dispose(); mat.dispose(); m.ids.dispose(); m.pal.dispose();
  }

  /** Swap to the 4K day map once the first frame is up. */
  upgrade(loader: THREE.TextureLoader, base: string, onReady: () => void) {
    if (this.hiRes) return; this.hiRes = true;
    loader.load(`${base}assets/earth/day-4k.webp`, (t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const old = this.mat.uniforms.uDay.value as THREE.Texture;
      this.mat.uniforms.uDay.value = t; old.dispose(); onReady();
    });
  }

  /** Face a longitude/latitude toward +z (the camera side). */
  face(lon: number, lat: number) {
    const v = lonLat(lon, 0);
    this.spin.rotation.y = -Math.atan2(v.x, v.z);
    this.tilt.rotation.x = (lat * Math.PI) / 180;
  }

  setLegs(a: number, b: number, plane: { leg: number; t: number } | null) {
    this.arcs[0].mat.uniforms.uDraw.value = a;
    this.arcs[1].mat.uniforms.uDraw.value = b;
    if (plane) {
      this.marker.visible = true;
      this.marker.position.copy(this.arcs[plane.leg].curve.getPointAt(Math.min(0.999, plane.t)));
    } else this.marker.visible = false;
  }

  /** Axial tilt toward the viewer's frame, in degrees (Earth's is 23.44). */
  setLean(deg: number) { this.lean.rotation.z = (-deg * Math.PI) / 180; }

  /** Turn the sunlight: yaw around the globe and declination, in degrees. */
  setSun(yawDeg: number, decDeg: number) {
    const v = this.sun.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (yawDeg * Math.PI) / 180);
    v.y += Math.sin((decDeg * Math.PI) / 180); v.normalize();
    (this.mat.uniforms.uSun.value as THREE.Vector3).copy(v);
    (this.atmo.uniforms.uSun.value as THREE.Vector3).copy(v);
  }

  /** Sunlight from an explicit direction (world space). */
  setSunVec(v: THREE.Vector3) {
    (this.mat.uniforms.uSun.value as THREE.Vector3).copy(v).normalize();
    (this.atmo.uniforms.uSun.value as THREE.Vector3).copy(v).normalize();
  }

  /** The opening's flight lines and glow: show fades them, grow draws them in. */
  setTrips(show: number, grow: number, time: number) {
    const u = this.trips.uniforms; u.uShow.value = show; u.uGrow.value = grow; u.uTime.value = time;
    this.glow.uniforms.uShow.value = show * Math.min(1, grow * 2);
    this.mat.uniforms.uTime.value = time;
  }

  /** Screen positions of the marked countries, with how squarely each faces the camera. */
  places(camera: THREE.Camera, w: number, h: number) {
    this.root.updateMatrixWorld();
    const cam = new THREE.Vector3(); camera.getWorldPosition(cam);
    return this.anchors.map((a) => {
      const p = a.clone().applyMatrix4(this.spin.matrixWorld);
      const c = new THREE.Vector3(); this.root.getWorldPosition(c);
      const facing = p.clone().sub(c).normalize().dot(cam.clone().sub(p).normalize());
      const s = p.project(camera);
      return { x: (s.x * 0.5 + 0.5) * w, y: (-s.y * 0.5 + 0.5) * h, facing };
    });
  }

  setClouds(shift: number) { this.mat.uniforms.uCloudShift.value = shift; }

  /** Screen-space positions of the cities (for HTML labels); null when on the far side. */
  project(camera: THREE.Camera, w: number, h: number) {
    this.root.updateMatrixWorld();
    const cam = new THREE.Vector3(); camera.getWorldPosition(cam);
    return this.cities.map((c, i) => {
      const p = new THREE.Vector3(); this.markers[i].getWorldPosition(p);
      const facing = p.clone().normalize().dot(cam.clone().sub(p).normalize());
      const s = p.clone().project(camera);
      return { id: c.id, x: (s.x * 0.5 + 0.5) * w, y: (-s.y * 0.5 + 0.5) * h, visible: facing > 0.15 };
    });
  }

  markerScreen(camera: THREE.Camera, w: number, h: number) {
    const p = new THREE.Vector3(); this.marker.getWorldPosition(p);
    const s = p.project(camera);
    return { x: (s.x * 0.5 + 0.5) * w, y: (-s.y * 0.5 + 0.5) * h };
  }
}
