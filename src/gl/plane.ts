// The folded paper plane that flies through every chapter, and its contrail.
import * as THREE from "three";

/** A dart fold: nose forward (+Z), wings out, a keel underneath. */
export function paperPlaneGeometry() {
  const N = [0, 0, 0.62];
  const L = [-0.46, 0.03, -0.38];
  const R = [0.46, 0.03, -0.38];
  const C = [0, 0.0, -0.36];
  const K = [0, -0.15, -0.34];
  const tris = [N, C, L, N, R, C, N, K, C, N, C, K];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
  // The two wings and the keel catch light differently, like a real fold.
  const shade = [1, 1, 1, 0.92, 0.92, 0.92, 0.72, 0.72, 0.72, 0.6, 0.6, 0.6];
  geometry.setAttribute("aShade", new THREE.Float32BufferAttribute(shade, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export function paperPlaneMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    uniforms: { uOpacity: { value: 1 }, uLight: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aShade;
      varying float vShade;
      varying vec3 vN;
      void main() {
        vShade = aShade;
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uLight;
      varying float vShade;
      varying vec3 vN;
      void main() {
        vec3 paper = mix(vec3(1.0, 0.96, 0.88), vec3(0.98, 0.95, 0.9), uLight);
        float lit = 0.55 + 0.45 * abs(dot(normalize(vN), normalize(vec3(0.4, 0.8, 0.5))));
        vec3 col = paper * lit * vShade;
        col += vec3(1.0, 0.7, 0.3) * 0.25 * (1.0 - vShade);
        gl_FragColor = vec4(col * 1.25, uOpacity);
      }`,
  });
}

/** A ribbon that follows a moving point and thins out behind it. */
export class Contrail {
  readonly mesh: THREE.Mesh;
  private readonly points: THREE.Vector3[];
  private readonly positions: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private filled = false;
  private readonly tangent = new THREE.Vector3();
  private readonly side = new THREE.Vector3();

  constructor(
    private readonly count = 72,
    private readonly width = 0.06,
    color = new THREE.Color(1, 0.72, 0.36),
  ) {
    this.points = Array.from({ length: count }, () => new THREE.Vector3());
    this.positions = new Float32Array(count * 2 * 3);
    const along = new Float32Array(count * 2);
    const side = new Float32Array(count * 2);
    const index: number[] = [];
    for (let i = 0; i < count; i++) {
      along[i * 2] = along[i * 2 + 1] = i / (count - 1);
      side[i * 2] = -1;
      side[i * 2 + 1] = 1;
      if (i < count - 1) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute("aAlong", new THREE.BufferAttribute(along, 1));
    this.geometry.setAttribute("aSide", new THREE.BufferAttribute(side, 1));
    this.geometry.setIndex(index);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: color }, uOpacity: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aAlong;
        attribute float aSide;
        varying float vAlong;
        varying float vSide;
        void main() {
          vAlong = aAlong;
          vSide = aSide;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlong;
        varying float vSide;
        void main() {
          float head = 1.0 - vAlong;
          float edge = 1.0 - abs(vSide);
          float a = pow(head, 1.6) * smoothstep(0.0, 0.7, edge) * uOpacity;
          gl_FragColor = vec4(uColor * (0.6 + 1.4 * pow(head, 6.0)), a);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  set opacity(v: number) {
    this.material.uniforms.uOpacity.value = v;
  }

  set color(c: THREE.Color) {
    (this.material.uniforms.uColor.value as THREE.Color).copy(c);
  }

  reset() {
    this.filled = false;
  }

  /** Push the newest head position (in the mesh's parent space) and the view direction. */
  push(head: THREE.Vector3, toCamera: THREE.Vector3) {
    if (!this.filled) {
      this.points.forEach((p) => p.copy(head));
      this.filled = true;
    }
    for (let i = this.count - 1; i > 0; i--) this.points[i].copy(this.points[i - 1]);
    this.points[0].copy(head);
    const tangent = this.tangent;
    const side = this.side;
    for (let i = 0; i < this.count; i++) {
      const a = this.points[Math.max(0, i - 1)];
      const b = this.points[Math.min(this.count - 1, i + 1)];
      tangent.subVectors(a, b);
      if (tangent.lengthSq() < 1e-10) tangent.set(1, 0, 0);
      side.crossVectors(tangent, toCamera).normalize();
      const w = this.width * (1 - i / this.count) * 0.5;
      const p = this.points[i];
      this.positions.set([p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w], i * 6);
    }
    this.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
