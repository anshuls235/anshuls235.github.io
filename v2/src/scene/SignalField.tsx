import { useEffect, useRef } from "react";
import * as THREE from "three";

const vert = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  uniform vec2 uPointer;
  attribute float aRand;
  attribute float aCore;
  varying float vCore;
  varying float vFog;
  void main() {
    vec3 p = position;
    float fly = uScroll * 8.5;
    p.z += fly;
    float bend = uPointer.x * (0.85 + smoothstep(-12.0, 6.0, p.z) * 0.9);
    p.x += bend + sin(p.z * 0.42 + uTime * 0.55 + aRand * 6.2) * (0.045 + (1.0 - aCore) * 0.08);
    p.y += uPointer.y * 0.28 + sin(uTime * 0.7 + aRand * 12.0) * 0.03;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float depth = length(mv.xyz);
    float twinkle = 0.75 + 0.25 * sin(uTime * 1.6 + aRand * 20.0);
    float size = mix(1.7, 5.4, aCore) * twinkle;
    gl_PointSize = clamp(size * (240.0 / max(depth, 0.001)), 1.0, 18.0);
    vCore = aCore;
    vFog = exp(-depth * 0.042);
  }
`;

const frag = /* glsl */ `
  precision highp float;
  varying float vCore;
  varying float vFog;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.05, r);
    vec3 gold = vec3(0.91, 0.62, 0.24);
    vec3 molten = vec3(1.0, 0.86, 0.55);
    vec3 color = mix(gold, molten, smoothstep(0.35, 1.0, vCore));
    float alpha = soft * vFog * mix(0.28, 0.95, vCore);
    gl_FragColor = vec4(color, alpha);
  }
`;

const moteVert = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  uniform vec2 uPointer;
  attribute float aRand;
  varying float vRand;
  void main() {
    vec3 p = position;
    p.z += uScroll * 8.5;
    p.x += uPointer.x * 0.45 + sin(uTime * 0.18 + aRand * 8.0) * 0.12;
    p.y += cos(uTime * 0.14 + aRand * 5.0) * 0.08;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((1.4 + aRand * 3.2) * (180.0 / max(length(mv.xyz), 0.001)), 1.0, 10.0);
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
    vec3 bone = vec3(0.96, 0.91, 0.82);
    vec3 gold = vec3(0.86, 0.58, 0.22);
    gl_FragColor = vec4(mix(gold, bone, vRand), soft * 0.42);
  }
`;

function cubic(t: number, a: number, b: number, c: number, d: number) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

function buildThread(steps: number, strands: number) {
  const count = steps * strands;
  const positions = new Float32Array(count * 3);
  const rand = new Float32Array(count);
  const core = new Float32Array(count);
  let i = 0;
  for (let step = 0; step < steps; step += 1) {
    const t = step / (steps - 1);
    const x = cubic(t, 5.4, 3.6, 1.1, -0.6);
    const y = cubic(t, -0.55, 0.05, 0.35, 0.85);
    const z = cubic(t, 6.4, 1.2, -5.5, -13.5);
    for (let strand = 0; strand < strands; strand += 1) {
      const offset = strand - (strands - 1) / 2;
      const spread = offset * 0.16;
      positions[i * 3] = x + spread;
      positions[i * 3 + 1] = y + (Math.random() - 0.5) * 0.05;
      positions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.12;
      rand[i] = Math.random();
      core[i] = Math.exp(-offset * offset * 0.55);
      i += 1;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aRand", new THREE.BufferAttribute(rand, 1));
  geo.setAttribute("aCore", new THREE.BufferAttribute(core, 1));
  return geo;
}

function buildMotes(count: number) {
  const positions = new Float32Array(count * 3);
  const rand = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const t = Math.random();
    const x = cubic(t, 5.4, 3.6, 1.1, -0.6);
    const y = cubic(t, -0.55, 0.05, 0.35, 0.85);
    const z = cubic(t, 6.4, 1.2, -5.5, -13.5);
    const side = Math.random() > 0.35 ? 1 : -1;
    positions[i * 3] = x + side * (0.5 + Math.random() * 2.4);
    positions[i * 3 + 1] = y + Math.random() * 1.6;
    positions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.8;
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
    renderer.setClearColor(0x070910, 1);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
    camera.position.set(0.15, 2.15, 10.2);

    const uniforms = {
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uPointer: { value: new THREE.Vector2(0.2, -0.05) },
    };
    const points = new THREE.Points(
      buildThread(coarse ? 70 : 140, coarse ? 7 : 11),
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
      buildMotes(coarse ? 70 : 160),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: moteVert,
        fragmentShader: moteFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    scene.add(points, motes);

    const pointer = { x: 0.2, y: -0.05 };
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
      const hero = document.getElementById("home");
      const next = document.getElementById("experience");
      const heroBottom = hero?.getBoundingClientRect().bottom ?? window.innerHeight;
      const nextTop = next?.getBoundingClientRect().top ?? window.innerHeight;
      const reveal = Math.min(1, Math.max(0, 1 - heroBottom / (window.innerHeight * 0.92)));
      const hold = Math.min(1, Math.max(0, nextTop / (window.innerHeight * 0.7)));
      const fade = Math.min(reveal, hold);
      field.style.opacity = String(fade);
      live = fade > 0.03 && !document.hidden;
      scroll.value = Math.min(1.2, Math.max(0, window.scrollY / Math.max(window.innerHeight, 1)));
    };

    const render = () => {
      uniforms.uPointer.value.x += (pointer.x - uniforms.uPointer.value.x) * 0.06;
      uniforms.uPointer.value.y += (pointer.y - uniforms.uPointer.value.y) * 0.06;
      uniforms.uScroll.value = scroll.value;
      if (animateRef.current && !reduced) uniforms.uTime.value += 0.016;
      camera.position.z = 10.2 - scroll.value * 5.8;
      camera.position.y = 2.15 + scroll.value * 0.35;
      camera.position.x = 0.15 + uniforms.uPointer.value.x * 0.7;
      camera.lookAt(0.35, 0.2, -6);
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
      (points.material as THREE.Material).dispose();
      (motes.material as THREE.Material).dispose();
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
