import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

const planetVert = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const planetFrag = /* glsl */ `
  precision highp float;
  varying vec3 vNormal;
  varying vec3 vWorld;
  uniform float uTime;
  uniform vec3 uCam;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash(i);
    float n100 = hash(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash(i + vec3(1.0, 1.0, 1.0));
    return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
  }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 viewDir = normalize(uCam - vWorld);
    float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 2.6);
    vec3 p = normalize(vWorld);
    float land = noise(p * 2.4 + 1.7);
    float coast = smoothstep(0.42, 0.58, land);
    float lights = pow(noise(p * 14.0 + uTime * 0.05), 7.0) * coast;
    vec3 col = mix(vec3(0.015, 0.035, 0.08), vec3(0.07, 0.1, 0.16), coast);
    col += vec3(1.0, 0.76, 0.36) * lights * 1.35;
    col += vec3(0.98, 0.8, 0.45) * fres * 0.9;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const grade = {
  uniforms: { tDiffuse: { value: null }, uAmount: { value: 0.0018 }, uTime: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uAmount;
    uniform float uTime;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec2 d = (vUv - 0.5) * uAmount;
      float r = texture2D(tDiffuse, vUv + d).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - d).b;
      float grain = (hash(vUv * 900.0 + uTime) - 0.5) * 0.045;
      gl_FragColor = vec4(vec3(r, g, b) + grain, 1.0);
    }
  `,
};

function latLon(lat: number, lon: number, radius: number) {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
}

function arc(a: THREE.Vector3, b: THREE.Vector3) {
  const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(a.length() * 1.38);
  return new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 64, 0.018, 8, false),
    new THREE.MeshBasicMaterial({ color: 0xffc56a, toneMapped: false }),
  );
}

interface Boot {
  canvas: OffscreenCanvas;
  width: number;
  height: number;
  dpr: number;
  coarse: boolean;
  animate: boolean;
}

const state = { pointerX: 0.25, pointerY: 0.05, pull: 0, live: true, animate: true, width: 1, height: 1, dpr: 1 };

self.addEventListener("message", (event: MessageEvent<Partial<Boot> & { type: string; pointerX?: number; pointerY?: number; pull?: number; live?: boolean }>) => {
  const data = event.data;
  if (data.type === "view") {
    if (data.pointerX !== undefined) state.pointerX = data.pointerX;
    if (data.pointerY !== undefined) state.pointerY = data.pointerY;
    if (data.pull !== undefined) state.pull = data.pull;
    if (data.live !== undefined) state.live = data.live;
    if (data.animate !== undefined) state.animate = data.animate;
    if (data.width && data.height && data.dpr) {
      state.width = data.width;
      state.height = data.height;
      state.dpr = data.dpr;
    }
    return;
  }
  if (data.type !== "init" || !data.canvas || !data.width || !data.height || !data.dpr) return;

  const renderer = new THREE.WebGLRenderer({ canvas: data.canvas as unknown as HTMLCanvasElement, antialias: !data.coarse, alpha: false, powerPreference: "high-performance" });
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const software = /swiftshader|llvmpipe|software/i.test(String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ""));
  renderer.setClearColor(0x070910, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40);
  const world = new THREE.Group();
  scene.add(world);
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, data.coarse ? 48 : 96, data.coarse ? 32 : 64),
    new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uCam: { value: camera.position } }, vertexShader: planetVert, fragmentShader: planetFrag }),
  );
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(1.48, 48, 32),
    new THREE.MeshBasicMaterial({ color: 0xc98a3a, transparent: true, opacity: 0.08, side: THREE.BackSide }),
  );
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.012, 12, 180), new THREE.MeshBasicMaterial({ color: 0xffd48a, transparent: true, opacity: 0.9, toneMapped: false }));
  ring.rotation.x = Math.PI / 2.35;
  ring.rotation.y = 0.4;
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.28, 0.005, 8, 160), new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: 0.45, toneMapped: false }));
  ring2.rotation.x = Math.PI / 2.8;
  const cities: [number, number][] = [[12.97, 77.59], [28.61, 77.21], [25.2, 55.27]];
  const points = cities.map(([lat, lon]) => latLon(lat, lon, 1.35));
  const arcs = new THREE.Group();
  arcs.add(arc(points[0], points[1]), arc(points[1], points[2]));
  points.forEach((p) => {
    const mark = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe7b0, toneMapped: false }));
    mark.position.copy(p.clone().normalize().multiplyScalar(1.38));
    arcs.add(mark);
  });
  const count = data.coarse ? 180 : 420;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const radius = 2.2 + Math.random() * 1.8;
    positions.set([v.x * radius, v.y * radius, v.z * radius], i * 3);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffd27a, size: 0.025, transparent: true, opacity: 0.85, depthWrite: false }));
  const sats = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.028, 0), new THREE.MeshBasicMaterial({ color: 0xffe3ad, toneMapped: false }), 36);
  const dummy = new THREE.Object3D();
  world.add(planet, atmosphere, ring, ring2, arcs, dust);
  scene.add(sats);
  const facing = points[0].clone().add(points[1]).add(points[2]).normalize();
  world.rotation.y = Math.atan2(facing.x, facing.z);
  scene.add(new THREE.AmbientLight(0x8aa0c8, 0.35));
  const key = new THREE.DirectionalLight(0xffe2b0, 2.2);
  key.position.set(4, 2, 5);
  scene.add(key);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), software || data.coarse ? 0.25 : 0.45, 0.7, 0.82));
  const gradePass = new ShaderPass(grade);
  composer.addPass(gradePass);
  const useComposer = !software;
  const aim = { x: 0.25, y: 0.05 };
  state.animate = data.animate !== false;
  state.width = data.width;
  state.height = data.height;
  state.dpr = data.dpr;

  const resize = () => {
    const ratio = Math.min(state.dpr || 1, software ? 1 : state.width < 800 ? 1.2 : 1.6);
    renderer.setPixelRatio(ratio);
    renderer.setSize(state.width, state.height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(state.width, state.height);
    camera.aspect = state.width / Math.max(state.height, 1);
    camera.updateProjectionMatrix();
  };

  const render = () => {
    aim.x += (state.pointerX - aim.x) * 0.05;
    aim.y += (state.pointerY - aim.y) * 0.05;
    const time = (planet.material as THREE.ShaderMaterial).uniforms.uTime;
    if (state.animate) {
      time.value += 0.016;
      world.rotation.y += 0.0009;
      ring.rotation.z += 0.0024;
      ring2.rotation.z -= 0.0015;
      for (let i = 0; i < 36; i += 1) {
        const angle = time.value * (0.12 + (i % 5) * 0.01) + (i / 36) * Math.PI * 2;
        const radius = 2.2 + (i % 4) * 0.16;
        dummy.position.set(Math.cos(angle) * radius, Math.sin(angle * 2 + i) * 0.22, Math.sin(angle) * radius);
        dummy.scale.setScalar(i % 7 === 0 ? 1.8 : 1);
        dummy.updateMatrix();
        sats.setMatrixAt(i, dummy.matrix);
      }
      sats.instanceMatrix.needsUpdate = true;
    }
    world.rotation.x = aim.y * 0.28;
    world.rotation.z = aim.x * -0.08;
    camera.position.set(0.2 + aim.x * 0.7 - state.pull * 0.4, 0.35 + aim.y * 0.35, 6.4 + state.pull * 3.4);
    world.scale.setScalar(1 - Math.min(state.pull, 1) * 0.18);
    camera.lookAt(0, 0, 0);
    (planet.material as THREE.ShaderMaterial).uniforms.uCam.value.copy(camera.position);
    gradePass.uniforms.uTime.value = time.value;
    if (useComposer) composer.render();
    else renderer.render(scene, camera);
  };

  let sized = { w: 0, h: 0 };
  const loop = () => {
    if (sized.w !== state.width || sized.h !== state.height) {
      sized = { w: state.width, h: state.height };
      resize();
    }
    render();
    if (state.live && state.animate) requestAnimationFrame(loop);
  };
  resize();
  render();
  requestAnimationFrame(loop);
  self.addEventListener("message", (next: MessageEvent<{ type: string }>) => {
    if (next.data.type === "kick") requestAnimationFrame(loop);
  });
});
