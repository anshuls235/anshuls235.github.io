// Chapter 02: the skills as a labelled star map. Each topic is a cluster
// around its hub, with the skills that shipped nearest the centre; an edge
// joins two skills wherever they shipped in the same project. The map sways
// gently rather than spinning, and names sit on the stars so it reads at a
// glance. Drag to turn it, hover a star to read it, click to focus.
import * as THREE from "three";
import { modelState, readGraph, type Graph } from "../motion/model-ui";
import { damp, smooth, type Frame, type Layer, type Placement, hex } from "./types";

const TOPIC_COLORS = ["#f2b45a", "#ff6a3d", "#7cf0b8", "#9db4ff", "#f7d9a6", "#ff9f6b"].map((c) => hex(c));
const LIGHT_COLORS = ["#a3620f", "#c2380e", "#14845a", "#3150b8", "#8a6a2a", "#b4531c"].map((c) => hex(c));

export function createModel(scene: THREE.Scene, camera: THREE.PerspectiveCamera): Layer {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  root.visible = false;
  scene.add(root);

  let graph: Graph | null = null;
  let stage: HTMLElement | null = null;
  let tip: HTMLElement | null = null;
  let positions: THREE.Vector3[] = [];
  let nodeMesh: THREE.Mesh | null = null;
  let edgeLines: THREE.LineSegments | null = null;
  let focusAttr: THREE.InstancedBufferAttribute | null = null;
  let edgeFocus: THREE.BufferAttribute | null = null;
  let light = false;
  const cleanup: (() => void)[] = [];
  // Names on the map: topics always, the most-used skills by default, and
  // every skill of a topic once it is picked or hovered.
  let labelLayer: HTMLElement | null = null;
  let labels: (HTMLElement | null)[] = [];
  let labelAt: THREE.Vector3[] = [];
  let prefLeft: boolean[] = [];
  let labelWidth: number[] = [];
  let featured = new Set<number>();
  function buildLabels(g: Graph, wide: boolean) {
    labelLayer?.remove();
    labelLayer = document.createElement("div");
    labelLayer.className = "model-labels";
    labelLayer.setAttribute("aria-hidden", "true");
    featured = new Set<number>();
    g.topics.forEach((_, topic) => {
      g.nodes
        .filter((n) => !n.hub && n.topic === topic && n.projects.length)
        .sort((a, b) => b.projects.length - a.projects.length)
        .slice(0, wide ? 2 : 0)
        .forEach((n) => featured.add(n.id));
    });
    labels = g.nodes.map((n) => {
      const el = document.createElement("span");
      el.className = n.hub ? "model-label is-hub" : "model-label";
      el.textContent = n.hub ? g.topics[n.topic] : n.label;
      el.style.setProperty("--c", (light ? LIGHT_COLORS : TOPIC_COLORS)[n.topic % TOPIC_COLORS.length].getStyle());
      labelLayer!.append(el);
      return el;
    });
    stage!.append(labelLayer);
  }

  const nodeUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uUnit: { value: 1 }, uLight: { value: 0 } };
  const nodeMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: nodeUniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec3 aColor;
      attribute vec3 aInfo; // size, shipped, hub
      attribute float aFocus;
      uniform float uUnit;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vBright;
      varying float vHub;
      void main() {
        vec4 mv = modelViewMatrix * vec4(aOffset, 1.0);
        float size = aInfo.x * (0.85 + 0.3 * aFocus);
        mv.xy += position.xy * size * uUnit;
        vUv = uv;
        vColor = aColor;
        vHub = aInfo.z;
        vBright = (0.3 + 0.7 * aInfo.y) * (0.18 + 0.82 * aFocus);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uLight;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vBright;
      varying float vHub;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float aa = fwidth(d) * 1.5;
        // Skills: a crisp disc with a short glow. Hubs: a ring around a dot.
        float core = mix(1.0 - smoothstep(0.3 - aa, 0.3 + aa, d), 1.0 - smoothstep(0.16 - aa, 0.16 + aa, d), vHub);
        float ring = vHub * (1.0 - smoothstep(0.035, 0.035 + aa, abs(d - 0.62)));
        float halo = pow(max(0.0, 1.0 - d), 4.0) * mix(0.32, 0.12, uLight) * (1.0 - vHub * 0.5);
        float a = (core + ring * 0.9 + halo) * vBright * uOpacity;
        vec3 col = mix(vColor, vec3(1.0, 0.96, 0.88), core * (1.0 - uLight) * 0.45);
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  const edgeUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uLight: { value: 0 } };
  const edgeMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: edgeUniforms,
    vertexShader: /* glsl */ `
      attribute float aT;
      attribute float aSeed;
      attribute float aFocus;
      attribute vec3 aColor;
      varying float vT;
      varying float vSeed;
      varying float vFocus;
      varying vec3 vColor;
      void main() {
        vT = aT; vSeed = aSeed; vFocus = aFocus; vColor = aColor;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying float vT;
      varying float vSeed;
      varying float vFocus;
      varying vec3 vColor;
      void main() {
        // Still lines, no travelling pulses: moving sparks on thin lines are
        // what made the old constellation shimmer.
        float a = vFocus * uOpacity * (0.75 + 0.25 * sin(vT * 3.14159));
        gl_FragColor = vec4(vColor * a, a);
      }`,
  });
  const shellUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uDpr: { value: 1 }, uLight: { value: 0 } };

  function build() {
    if (nodeMesh) {
      spin.remove(nodeMesh);
      nodeMesh.geometry.dispose();
    }
    if (edgeLines) {
      spin.remove(edgeLines);
      edgeLines.geometry.dispose();
    }
    cleanup.splice(0).forEach((c) => c());
    graph = readGraph();
    stage = document.querySelector<HTMLElement>("[data-model]");
    tip = stage?.querySelector<HTMLElement>("[data-model-tip]") ?? null;
    if (!graph || !stage) return;
    const g = graph;
    const topics = g.topics.length;
    // Hubs sit on a wide, shallow ellipse, so every topic reads as its own
    // cluster and nothing hides behind anything else.
    const wide = stage.clientWidth > 560;
    const hubs = g.topics.map((_, i) => {
      if (topics < 2) return new THREE.Vector3();
      const t = (i / topics) * Math.PI * 2 + Math.PI / 4;
      return new THREE.Vector3(Math.cos(t) * (wide ? 1.12 : 1.15), Math.sin(t) * (wide ? 0.78 : 1.1), Math.sin(t * 2) * 0.12);
    });
    positions = [];
    g.topics.forEach((_, topic) => {
      // Shipped skills (by how many projects used them) sit nearest the hub.
      const skills = g.nodes.filter((m) => !m.hub && m.topic === topic).sort((a, b) => b.projects.length - a.projects.length);
      skills.forEach((n, k) => {
        const r = (0.22 + 0.42 * Math.sqrt((k + 0.5) / skills.length)) * (wide ? 1 : 0.68);
        const a = k * 2.39996 + topic;
        positions[n.id] = new THREE.Vector3(hubs[topic].x + Math.cos(a) * r * 1.15, hubs[topic].y + Math.sin(a) * r * 0.85, hubs[topic].z + Math.sin(k * 1.7) * 0.06);
      });
    });
    g.nodes.forEach((n) => n.hub && (positions[n.id] = hubs[n.topic].clone()));
    // Topic names sit on the outer side of their cluster, clear of its stars;
    // skill names point away from their hub.
    labelAt = g.nodes.map((n) => (n.hub ? hubs[n.topic].clone().add(new THREE.Vector3(0, Math.sign(hubs[n.topic].y || 1) * (wide ? 0.78 : 0.55), 0)) : positions[n.id]));
    buildLabels(g, wide);
    prefLeft = g.nodes.map((n) => !n.hub && positions[n.id].x < hubs[n.topic].x);
    // Measured on first show, so building the map never forces a layout.
    labelWidth = [];
    const colors = light ? LIGHT_COLORS : TOPIC_COLORS;
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute("position", quad.getAttribute("position"));
    geo.setAttribute("uv", quad.getAttribute("uv"));
    const n = g.nodes.length;
    geo.setAttribute("aOffset", new THREE.InstancedBufferAttribute(new Float32Array(positions.flatMap((p) => p.toArray())), 3));
    geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(new Float32Array(g.nodes.flatMap((nd) => colors[nd.topic % colors.length].toArray())), 3));
    geo.setAttribute("aInfo", new THREE.InstancedBufferAttribute(new Float32Array(g.nodes.flatMap((nd) => [nd.hub ? 0.24 : 0.065 + Math.min(0.05, nd.projects.length * 0.012), nd.hub || nd.projects.length ? 1 : 0, nd.hub ? 1 : 0])), 3));
    focusAttr = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1);
    geo.setAttribute("aFocus", focusAttr);
    geo.instanceCount = n;
    nodeMesh = new THREE.Mesh(geo, nodeMaterial);
    nodeMesh.frustumCulled = false;
    nodeMesh.renderOrder = 2;
    spin.add(nodeMesh);

    // Edges: co-shipped skills, plus faint spokes from each hub.
    const pairs: [number, number, boolean][] = g.links.map(([a, b]) => [a, b, false]);
    g.nodes.forEach((nd) => {
      if (nd.hub) return;
      const hub = g.nodes.find((h) => h.hub && h.topic === nd.topic);
      if (hub) pairs.push([hub.id, nd.id, true]);
    });
    const SEG = 12;
    const pos: number[] = [];
    const at: number[] = [];
    const seed: number[] = [];
    const col: number[] = [];
    const ends: [number, number][] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    pairs.forEach(([i, j, spoke], k) => {
      const s = Math.random();
      const ca = colors[g.nodes[i].topic % colors.length];
      const cb = colors[g.nodes[j].topic % colors.length];
      // Bow each edge outwards a little so the web reads as curved space.
      const mid = positions[i].clone().add(positions[j]).multiplyScalar(0.5);
      if (!spoke) mid.z += 0.12;
      const curve = new THREE.QuadraticBezierCurve3(positions[i], mid, positions[j]);
      for (let q = 0; q < SEG; q++) {
        curve.getPoint(q / SEG, a);
        curve.getPoint((q + 1) / SEG, b);
        pos.push(...a.toArray(), ...b.toArray());
        at.push(q / SEG, (q + 1) / SEG);
        seed.push(spoke ? s * 0.3 : s, spoke ? s * 0.3 : s);
        const c1 = ca.clone().lerp(cb, q / SEG).multiplyScalar(spoke ? 0.5 : 1);
        const c2 = ca.clone().lerp(cb, (q + 1) / SEG).multiplyScalar(spoke ? 0.5 : 1);
        col.push(...c1.toArray(), ...c2.toArray());
      }
      ends[k] = [i, j];
    });
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    lineGeo.setAttribute("aT", new THREE.Float32BufferAttribute(at, 1));
    lineGeo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    lineGeo.setAttribute("aColor", new THREE.Float32BufferAttribute(col, 3));
    edgeFocus = new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1);
    lineGeo.setAttribute("aFocus", edgeFocus);
    lineGeo.userData.ends = ends;
    lineGeo.userData.seg = SEG;
    edgeLines = new THREE.LineSegments(lineGeo, edgeMaterial);
    edgeLines.frustumCulled = false;
    spin.add(edgeLines);

    // Drag to turn, hover to read, click to focus.
    const onDown = (ev: PointerEvent) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      drag = { x: ev.clientX, y: ev.clientY, moved: 0 };
    };
    const onMove = (ev: PointerEvent) => {
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
      if (!drag) return;
      const dx = ev.clientX - drag.x;
      const dy = ev.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      velY += dx * 0.006;
      velX += dy * 0.004;
      drag.x = ev.clientX;
      drag.y = ev.clientY;
    };
    const onUp = () => {
      if (drag && drag.moved < 6 && modelState.hover >= 0) {
        const node = g.nodes[modelState.hover];
        if (node.hub) modelState.set(modelState.topic === node.topic && modelState.node < 0 ? -1 : node.topic);
        else modelState.set(node.topic, modelState.node === node.id ? -1 : node.id);
      }
      drag = null;
    };
    const onLeave = () => {
      pointer.x = pointer.y = -9999;
    };
    stage.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    stage.addEventListener("pointerleave", onLeave);
    cleanup.push(() => {
      stage?.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      stage?.removeEventListener("pointerleave", onLeave);
    });
  }

  let drag: { x: number; y: number; moved: number } | null = null;
  const pointer = { x: -9999, y: -9999 };
  let velX = 0;
  let velY = 0;
  let rotX = 0.12;
  let rotY = 0;
  let weight = 0;
  let lastFocusKey = "";
  const anchor = new THREE.Vector3();
  const screen = new THREE.Vector3();
  build();

  /** Which nodes are lit: everything by default, else the topic or the node's web. */
  function applyFocus() {
    if (!graph || !focusAttr || !edgeFocus || !edgeLines) return;
    const key = `${modelState.topic}:${modelState.node}:${modelState.hover}`;
    if (key === lastFocusKey) return;
    lastFocusKey = key;
    const g = graph;
    const node = modelState.node >= 0 ? modelState.node : modelState.hover >= 0 && !g.nodes[modelState.hover].hub ? modelState.hover : -1;
    const topic = modelState.topic >= 0 ? modelState.topic : modelState.hover >= 0 ? g.nodes[modelState.hover].topic : -1;
    const lit = new Set<number>();
    if (node >= 0) {
      lit.add(node);
      g.links.forEach(([a, b]) => {
        if (a === node) lit.add(b);
        if (b === node) lit.add(a);
      });
      const hub = g.nodes.find((h) => h.hub && h.topic === g.nodes[node].topic);
      if (hub) lit.add(hub.id);
    } else if (topic >= 0) g.nodes.forEach((nd) => nd.topic === topic && lit.add(nd.id));
    const all = lit.size === 0;
    g.nodes.forEach((nd, i) => focusAttr!.setX(i, all ? 1 : lit.has(nd.id) ? 1 : 0.12));
    labels.forEach((el, i) => {
      if (!el) return;
      const nd = g.nodes[i];
      const on = all ? nd.hub || featured.has(nd.id) : lit.has(nd.id);
      el.classList.toggle("is-on", on);
      el.classList.toggle("is-dim", !all && !lit.has(nd.id));
    });
    focusAttr.needsUpdate = true;
    const ends = edgeLines.geometry.userData.ends as [number, number][];
    const seg = edgeLines.geometry.userData.seg as number;
    ends.forEach(([a, b], k) => {
      const spoke = g.nodes[a].hub || g.nodes[b].hub;
      const on = all ? (spoke ? 0.4 : 0.14) : lit.has(a) && lit.has(b) && (node < 0 || a === node || b === node || spoke) ? (spoke ? 0.45 : 0.8) : 0.02;
      for (let q = 0; q < seg * 2; q++) edgeFocus!.setX(k * seg * 2 + q, on);
    });
    edgeFocus.needsUpdate = true;
  }
  modelState.listeners.add(applyFocus);

  return {
    rebind() {
      lastFocusKey = "";
      build();
    },
    setTheme(isLight) {
      light = isLight;
      const blend = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
      nodeMaterial.blending = edgeMaterial.blending = blend;
      nodeMaterial.needsUpdate = edgeMaterial.needsUpdate = true;
      nodeUniforms.uLight.value = shellUniforms.uLight.value = isLight ? 1 : 0;
      lastFocusKey = "";
      build();
    },
    update(f: Frame, place: Placement) {
      if (!stage || !graph) return;
      const H = f.height;
      const rect = stage.getBoundingClientRect();
      // Gone before the next chapter's heading comes up under it.
      const target = smooth(H, H * 0.55, rect.top) * smooth(H * 0.25, H * 0.7, rect.bottom);
      weight = f.still ? target : damp(weight, target, 5, f.dt || 1 / 60);
      root.visible = weight > 0.003;
      if (!root.visible) {
        if (tip) tip.classList.remove("is-shown");
        if (labelLayer) labelLayer.style.opacity = "0";
        return;
      }
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      place.at(cx, cy, 0, anchor);
      root.position.copy(anchor);
      const radius = Math.min(rect.width * 0.5, rect.height * 0.52);
      const unit = place.unit(0);
      root.scale.setScalar((radius / 1.62) * unit);

      const dt = f.dt || 1 / 60;
      // A slow sway, never a spin: a dragged map eases back to face you.
      rotY = Math.max(-1, Math.min(1, rotY + velY * 0.12));
      rotX = Math.max(-0.6, Math.min(0.6, rotX + velX * 0.12));
      velX *= Math.exp(-4 * dt);
      velY *= Math.exp(-3 * dt);
      if (!drag) {
        rotY = damp(rotY, 0, 0.8, dt);
        rotX = damp(rotX, 0.12, 0.8, dt);
      }
      const sway = f.still ? 0 : Math.sin(f.time * 0.13) * 0.14;
      spin.rotation.set(rotX + f.mouse.y * 0.05, rotY + sway + f.mouse.x * 0.08, 0);
      // Entering, the constellation unfolds from a point.
      const unfold = 0.6 + 0.4 * smooth(0, 1, weight);
      spin.scale.setScalar(unfold);

      nodeUniforms.uTime.value = edgeUniforms.uTime.value = shellUniforms.uTime.value = f.time;
      nodeUniforms.uOpacity.value = edgeUniforms.uOpacity.value = shellUniforms.uOpacity.value = weight;
      nodeUniforms.uUnit.value = root.scale.x * unfold;
      shellUniforms.uDpr.value = f.dpr;

      // Pin each name to its star.
      if (labelLayer) {
        if (!labelWidth.length) labelWidth = labels.map((el) => el?.offsetWidth ?? 0);
        labelLayer.style.opacity = String(smooth(0.45, 0.9, weight));
        spin.updateMatrixWorld();
        labelAt.forEach((p, i) => {
          const el = labels[i];
          if (!el) return;
          screen.copy(p).applyMatrix4(spin.matrixWorld).project(camera);
          const x = (screen.x * 0.5 + 0.5) * f.width - rect.left;
          const y = (-screen.y * 0.5 + 0.5) * f.height - rect.top;
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          // Names point away from their hub, unless that would leave the map.
          if (!graph!.nodes[i].hub) {
            const w = labelWidth[i] + 12;
            const fitsLeft = x - w > 0;
            const fitsRight = x + w < rect.width;
            const side = prefLeft[i] ? (fitsLeft ? "is-left" : "is-below") : fitsRight ? "" : fitsLeft ? "is-left" : "is-below";
            if (el.dataset.side !== side) {
              el.classList.remove("is-left", "is-below");
              if (side) el.classList.add(side);
              el.dataset.side = side;
            }
          }
        });
      }

      // Hover: the star nearest the pointer, within reach.
      let best = -1;
      let bestD = 28 * 28;
      if (pointer.x > -9000 && pointer.x >= rect.left && pointer.x <= rect.right && pointer.y >= rect.top && pointer.y <= rect.bottom) {
        spin.updateMatrixWorld();
        positions.forEach((p, i) => {
          screen.copy(p).applyMatrix4(spin.matrixWorld).project(camera);
          const sx = (screen.x * 0.5 + 0.5) * f.width;
          const sy = (-screen.y * 0.5 + 0.5) * f.height;
          const d = (sx - pointer.x) ** 2 + (sy - pointer.y) ** 2;
          const reach = graph!.nodes[i].hub ? 1.8 : 1;
          if (d < bestD * reach) {
            bestD = d / reach;
            best = i;
          }
        });
      }
      if (best !== modelState.hover) {
        modelState.hover = best;
        stage.classList.toggle("is-hovering", best >= 0);
        if (tip) {
          if (best >= 0) {
            const nd = graph.nodes[best];
            tip.textContent = nd.hub ? `${nd.label} · topic` : nd.projects.length ? `${nd.label} · ${nd.projects.length} project${nd.projects.length > 1 ? "s" : ""}` : `${nd.label} · toolkit`;
          }
          tip.classList.toggle("is-shown", best >= 0);
        }
      }
      if (best >= 0 && tip) {
        screen.copy(positions[best]).applyMatrix4(spin.matrixWorld).project(camera);
        tip.style.transform = `translate(${(screen.x * 0.5 + 0.5) * f.width - rect.left}px, ${(-screen.y * 0.5 + 0.5) * f.height - rect.top}px) translate(-50%, -160%)`;
      }
      applyFocus();
    },
    destroy() {
      cleanup.forEach((c) => c());
      modelState.listeners.delete(applyFocus);
      scene.remove(root);
      nodeMesh?.geometry.dispose();
      edgeLines?.geometry.dispose();
      nodeMaterial.dispose();
      edgeMaterial.dispose();
      labelLayer?.remove();
    },
  };
}
