// Wind you can see: faint streaks around the plane that drift the way the air
// is moving, faster and brighter in a gust. One small draw call; the streaks
// wrap round a box that travels with the plane, so there are never more than N.
import * as THREE from "three";

const N = 56;
const BOX = new THREE.Vector3(240, 70, 240);

export function createWindLines(scene: THREE.Scene) {
  const base = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    base[i * 3] = Math.random() * BOX.x;
    base[i * 3 + 1] = Math.random() * BOX.y;
    base[i * 3 + 2] = Math.random() * BOX.z;
    seed[i] = Math.random();
  }
  const positions = new Float32Array(N * 6);
  const fade = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    fade[i * 2] = 1; // head
    fade[i * 2 + 1] = 0; // tail
  }
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("aFade", new THREE.BufferAttribute(fade, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xffffff) } },
    vertexShader: /* glsl */ `
      attribute float aFade;
      varying float vFade;
      varying float vDist;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFade = aFade;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vFade;
      varying float vDist;
      void main() {
        // Clear of the camera, gone before the box edge, so nothing pops.
        float near = smoothstep(9.0, 24.0, vDist);
        float far = 1.0 - smoothstep(70.0, 118.0, vDist);
        gl_FragColor = vec4(uColor, uOpacity * vFade * near * far);
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 3;
  lines.visible = false;
  scene.add(lines);

  const drift = new THREE.Vector3();
  let shown = 0;

  return {
    /**
     * wind: the air's horizontal motion at the plane (m/s); level: how strong the
     * gust is now (0…1); on: whether to show them at all.
     */
    update(dt: number, at: THREE.Vector3, wind: { x: number; z: number }, level: number, on: boolean, night: boolean) {
      const speed = Math.hypot(wind.x, wind.z);
      const want = on && speed > 1.2 ? Math.min(1, 0.45 + speed / 14) * (0.55 + 0.45 * level) : 0;
      shown += (want - shown) * Math.min(1, dt * 3);
      lines.visible = shown > 0.01;
      if (!lines.visible) return;
      material.uniforms.uOpacity.value = shown * (night ? 0.42 : 0.55);
      material.uniforms.uColor.value.set(night ? 0xcfe8ff : 0xffffff);
      // Drawn faster than the real air so the eye reads the direction; the
      // plane itself is moved by the real speed.
      const pace = 3.2 + 2.4 * level;
      drift.x += wind.x * pace * dt;
      drift.z += wind.z * pace * dt;
      drift.y += Math.sin(performance.now() * 0.0004) * 0.4 * dt;
      const ux = speed ? wind.x / speed : 0;
      const uz = speed ? wind.z / speed : 0;
      const len = 6 + speed * 1.4 + level * 10;
      for (let i = 0; i < N; i++) {
        const wrap = (v: number, size: number, centre: number) => {
          const r = (((v - centre + size / 2) % size) + size) % size;
          return centre - size / 2 + r;
        };
        const x = wrap(base[i * 3] + drift.x * (0.8 + seed[i] * 0.4), BOX.x, at.x);
        const y = wrap(base[i * 3 + 1] + drift.y, BOX.y, at.y);
        const z = wrap(base[i * 3 + 2] + drift.z * (0.8 + seed[i] * 0.4), BOX.z, at.z);
        const l = len * (0.6 + seed[i] * 0.8);
        positions[i * 6] = x;
        positions[i * 6 + 1] = y;
        positions[i * 6 + 2] = z;
        positions[i * 6 + 3] = x - ux * l;
        positions[i * 6 + 4] = y;
        positions[i * 6 + 5] = z - uz * l;
      }
      posAttr.needsUpdate = true;
    },
    dispose() {
      scene.remove(lines);
      geometry.dispose();
      material.dispose();
    },
  };
}
