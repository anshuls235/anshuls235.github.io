// A believable Earth in one opaque shader: NASA Blue Marble day colour, city
// lights on the night side, ocean glint from a water mask, and clouds composited
// in the same pass (with their own shadows) so nothing needs depth sorting.
import * as THREE from "three";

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
uniform sampler2D uDay, uNight, uCloud, uSurf, uVisit; uniform vec3 uSun, uHome, uAway; uniform float uCloudShift, uExposure, uMark;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){
  vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vP);
  float ndl = dot(n, uSun);
  float lit = smoothstep(-0.08, 0.35, ndl);
  vec2 cuv = vUv + vec2(uCloudShift, 0.);
  float cloud = texture2D(uCloud, cuv).r; cloud = smoothstep(0.08, 0.95, cloud);
  // cloud shadow: sample the cloud map offset away from the sun along the surface
  float shadow = smoothstep(0.1, 0.9, texture2D(uCloud, cuv + vec2(0.0018, -0.0012)).r);
  vec3 day = texture2D(uDay, vUv).rgb;
  vec2 s = texture2D(uSurf, vUv).rg; float water = s.r;
  day = mix(day, day * vec3(0.82, 0.92, 1.05), water * 0.5);
  vec3 col = day * (1.0 - 0.45 * shadow) * (max(ndl, 0.) * 1.15 + 0.012);
  vec3 h = normalize(uSun + v);
  float glint = pow(max(dot(n, h), 0.), 900.) * 0.22 + pow(max(dot(n, h), 0.), 40.) * 0.02;
  col += vec3(1.0, 0.93, 0.8) * glint * water * (1. - cloud) * step(0., ndl);
  float lights = texture2D(uNight, vUv).r; lights = pow(lights, 1.6);
  col += vec3(1.0, 0.72, 0.42) * lights * (1. - lit) * (1. - cloud * 0.85) * 1.9;
  vec3 cloudCol = vec3(1.0, 0.985, 0.96) * (max(ndl, 0.) * 1.05 + 0.006);
  // a warm band along the terminator
  cloudCol *= mix(vec3(1.), vec3(1.0, 0.72, 0.5), smoothstep(0.35, 0.0, ndl) * step(0.0, ndl));
  // Home (R) and the countries he has been to (G): a light wash over the land,
  // and a hairline border traced on the 0.5 contour so it stays crisp at any zoom.
  vec2 m = texture2D(uVisit, vUv).rg;
  float fill = max(m.r, m.g);
  vec3 tint = m.r >= m.g ? uHome : uAway;
  float fw = max(fwidth(fill), 1e-4);
  float line = (1. - smoothstep(fw * 0.7, fw * 1.9, abs(fill - 0.5))) * uMark * smoothstep(0.04, 0.22, dot(n, v));
  float wash = smoothstep(0.35, 0.65, fill) * uMark;
  col = mix(col, col * 0.7 + tint * col * 0.9 + tint * 0.025, wash * 0.55);
  col = mix(col, cloudCol, cloud * 0.92 * (1. - wash * 0.3));
  col = mix(col, tint * (0.55 + 0.6 * lit), line * 0.85);
  float rim = pow(1. - max(dot(n, v), 0.), 2.6);
  col += vec3(0.32, 0.6, 1.0) * rim * smoothstep(-0.25, 0.4, ndl) * 0.55;
  gl_FragColor = vec4(col * uExposure, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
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

  constructor(private cities: City[], loader: THREE.TextureLoader, base: string, maxAniso: number) {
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
        uVisit: { value: tex("visited-4k.webp", false) }, uMark: { value: 1 },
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
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
        fragmentShader: arcFrag, uniforms: { uDraw: { value: 0 }, uColor: { value: new THREE.Color("#70ffdf") } },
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
    // The aircraft at globe scale is a small light, never a continent-sized model.
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.0), toneMapped: false }));
    this.marker.visible = false;
    this.spin.add(this.marker);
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
