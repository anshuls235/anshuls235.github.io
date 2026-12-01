import { useEffect, useRef } from "react";
import * as THREE from "three";

const vert = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  uniform vec2 uPointer;
  attribute float aRand;
  attribute float aAvenue;
  varying float vGlow;
  varying float vFog;
  void main() {
    vec3 p = position;
    float wave = sin(p.x * 0.42 + uTime * 0.32 + aRand * 6.2831) * 0.07;
    wave += sin(p.z * 0.31 - uTime * 0.2) * 0.05;
    vec2 pointer = vec2(uPointer.x * 9.0, uPointer.y * 5.5);
    float dist = distance(p.xz, pointer);
    float wake = exp(-dist * dist * 0.045);
    p.y += wave + wake * 1.05;
    p.z += uScroll * 5.5;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float depth = length(mv.xyz);
    float size = mix(1.5, 3.6, aRand) + aAvenue * 1.4 + wake * 7.0;
    gl_PointSize = clamp(size * (190.0 / max(depth, 0.001)), 1.0, 16.0);
    vGlow = clamp(wake * 1.25 + aAvenue * 0.35 + step(0.965, aRand) * 0.95, 0.0, 1.0);
    vFog = exp(-depth * 0.055);
  }
`;

const frag = /* glsl */ `
  precision highp float;
  varying float vGlow;
  varying float vFog;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.08, r);
    vec3 bone = vec3(0.957, 0.937, 0.902);
    vec3 ember = vec3(1.0, 0.302, 0.11);
    vec3 color = mix(bone, ember, smoothstep(0.2, 0.95, vGlow));
    gl_FragColor = vec4(color, soft * vFog * mix(0.22, 0.95, vGlow));
  }
`;

const moteVert = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  attribute float aRand;
  varying float vRand;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.15 + aRand * 8.0) * 0.35;
    p.y += cos(uTime * 0.12 + aRand * 5.0) * 0.25 + uScroll * 0.4;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((2.0 + aRand * 5.0) * (160.0 / max(length(mv.xyz), 0.001)), 1.0, 18.0);
    vRand = aRand;
  }
`;

const moteFrag = /* glsl */ `
  precision highp float;
  varying float vRand;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.0, r);
    vec3 ember = vec3(1.0, 0.42, 0.18);
    vec3 gold = vec3(0.92, 0.75, 0.45);
    gl_FragColor = vec4(mix(gold, ember, vRand), soft * 0.55);
  }
`;

const horizonVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const horizonFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uScroll;
  void main() {
    float band = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.48, vUv.y);
    float core = smoothstep(0.22, 0.0, abs(vUv.y - 0.46));
    vec3 gold = vec3(0.84, 0.62, 0.32);
    vec3 ember = vec3(1.0, 0.32, 0.1);
    vec3 color = mix(gold, ember, core);
    float fade = (1.0 - uScroll * 0.35) * band;
    gl_FragColor = vec4(color, fade * 0.55);
  }
`;

function buildGrid(cols: number, rows: number) {
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const rand = new Float32Array(count);
  const avenue = new Float32Array(count);
  let i = 0;
  for (let z = 0; z < rows; z += 1) {
    for (let x = 0; x < cols; x += 1) {
      positions[i * 3] = (x / (cols - 1) - 0.5) * 26;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = (z / (rows - 1) - 0.5) * 20;
      rand[i] = Math.random();
      avenue[i] = x % 11 === 0 || z % 9 === 0 ? 1 : 0;
      i += 1;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aRand", new THREE.BufferAttribute(rand, 1));
  geo.setAttribute("aAvenue", new THREE.BufferAttribute(avenue, 1));
  return geo;
}

function buildMotes(count: number) {
  const positions = new Float32Array(count * 3);
  const rand = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 18;
    positions[i * 3 + 1] = Math.random() * 3.2;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 14;
    rand[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aRand", new THREE.BufferAttribute(rand, 1));
  return geo;
}

export default function SignalField({ animate }: { animate: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animateRef = useRef(animate);
  animateRef.current = animate;

  useEffect(() => {
    const canvas = canvasRef.current;
    const field = canvas?.parentElement;
    if (!canvas || !field) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
        stencil: false,
      });
    } catch {
      return;
    }

    const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 800;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.25 : 1.5));
    renderer.setClearColor(0x07080b, 1);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    camera.position.set(0, 3.5, 9.4);

    const uniforms = {
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uPointer: { value: new THREE.Vector2(0.15, -0.08) },
    };
    const points = new THREE.Points(
      buildGrid(coarse ? 44 : 86, coarse ? 26 : 52),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const motes = new THREE.Points(
      buildMotes(coarse ? 40 : 80),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: moteVert,
        fragmentShader: moteFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const horizon = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 9),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: horizonVert,
        fragmentShader: horizonFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    horizon.rotation.x = -0.55;
    horizon.position.set(0, 0.15, -2);
    scene.add(horizon, points, motes);

    const pointer = { x: 0.15, y: -0.08 };
    const scroll = { value: 0 };
    let live = true;
    let raf = 0;

    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 800 ? 1.25 : 1.5));
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
    };

    const place = () => {
      const next = document.getElementById("experience");
      const top = next?.getBoundingClientRect().top ?? window.innerHeight;
      const fade = Math.min(1, Math.max(0, top / (window.innerHeight * 0.72)));
      field.style.opacity = String(fade);
      live = fade > 0.03 && !document.hidden;
      scroll.value = Math.min(1.25, Math.max(0, window.scrollY / Math.max(window.innerHeight, 1)));
    };

    const render = () => {
      uniforms.uPointer.value.x += (pointer.x - uniforms.uPointer.value.x) * 0.06;
      uniforms.uPointer.value.y += (pointer.y - uniforms.uPointer.value.y) * 0.06;
      uniforms.uScroll.value = scroll.value;
      if (animateRef.current && !reduced) uniforms.uTime.value += 0.016;
      camera.position.z = 9.4 - scroll.value * 3.1;
      camera.position.y = 3.5 + scroll.value * 1.15;
      camera.position.x = uniforms.uPointer.value.x * 0.35;
      camera.lookAt(0, 0.15, -2);
      renderer.render(scene, camera);
    };

    const loop = () => {
      raf = 0;
      place();
      render();
      if (live && animateRef.current && !reduced) raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };

    const onPointer = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = -((event.clientY / window.innerHeight) * 2 - 1);
      kick();
    };
    const onScroll = () => kick();
    const onHide = () => kick();
    const onLost = (event: Event) => {
      event.preventDefault();
      live = false;
    };

    resize();
    place();
    render();
    kick();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
      canvas.removeEventListener("webglcontextlost", onLost);
      points.geometry.dispose();
      motes.geometry.dispose();
      horizon.geometry.dispose();
      (points.material as THREE.Material).dispose();
      (motes.material as THREE.Material).dispose();
      (horizon.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="field" aria-hidden="true">
      <canvas ref={canvasRef} />
      <div className="vignette" />
    </div>
  );
}
