// A narrow-body twinjet built in code to A320-family proportions (37.6 m long,
// 35.8 m span, 3.95 m fuselage) at 1 unit = 10 m. No third-party model and no
// real airline's livery: a neutral white and slate scheme with a paper-plane
// emblem on the fin.
import * as THREE from "three";

const L = 3.76, R = 0.198;

/** Fuselage radius and centre-line height at s (0 nose .. 1 tail). */
function section(s: number) {
  const sn = 0.115, st = 0.7;
  if (s < sn) {
    const t = s / sn;
    const r = R * Math.pow(1 - Math.pow(1 - t, 2.3), 0.5);
    return { r: Math.max(r, 0.002), c: -0.32 * R * Math.pow(1 - t, 2), ky: 1 - 0.06 * (1 - t) };
  }
  if (s > st) {
    const t = (s - st) / (1 - st);
    const r = R * (1 - 0.86 * Math.pow(t, 1.15));
    const top = R * (1 - 0.12 * t * t);
    return { r, c: top - r, ky: 1 + 0.08 * t };
  }
  return { r: R, c: 0, ky: 1 };
}

function fuselageGeometry() {
  const N = 180, M = 64;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N; const { r, c, ky } = section(s);
    const x = L / 2 - s * L;
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * Math.PI * 2;
      pos.push(x, c + Math.cos(a) * r * ky, Math.sin(a) * r);
      uv.push(s, j / M);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** A lifting surface: NACA-like section swept along a span axis. */
function surface(o: {
  span: number; rootChord: number; tipChord: number; kink?: [number, number];
  sweep: number; dihedral: number; thick: number; vertical?: boolean; mirror?: boolean;
}) {
  const S = 28, K = 36;
  const pos: number[] = [], idx: number[] = [];
  const sides = o.mirror ? [1, -1] : [1];
  const tanS = Math.tan((o.sweep * Math.PI) / 180), tanD = Math.tan((o.dihedral * Math.PI) / 180);
  for (const side of sides) {
    const base = pos.length / 3;
    for (let i = 0; i <= S; i++) {
      const f = i / S; const y = f * o.span;
      let chord: number;
      if (o.kink && f < o.kink[0]) chord = THREE.MathUtils.lerp(o.rootChord, o.kink[1], f / o.kink[0]);
      else if (o.kink) chord = THREE.MathUtils.lerp(o.kink[1], o.tipChord, (f - o.kink[0]) / (1 - o.kink[0]));
      else chord = THREE.MathUtils.lerp(o.rootChord, o.tipChord, f);
      const le = -y * tanS; // leading edge moves aft (−x) with span
      const t = o.thick * (1 - 0.25 * f);
      for (let k = 0; k <= K; k++) {
        // cosine-spaced around the airfoil: upper surface then lower
        const u = k / K; const upper = u < 0.5; const xc = 0.5 - 0.5 * Math.cos((upper ? u * 2 : (1 - u) * 2) * Math.PI);
        const yt = 5 * t * (0.2969 * Math.sqrt(xc) - 0.126 * xc - 0.3516 * xc * xc + 0.2843 * xc ** 3 - 0.1036 * xc ** 4);
        const camber = 0.02 * Math.sin(Math.PI * xc) * (o.vertical ? 0 : 1);
        const ny = (upper ? yt : -yt) + camber;
        const px = le - xc * chord;
        const thickness = ny * chord;
        if (o.vertical) pos.push(px, y, thickness);
        else pos.push(px, thickness + y * tanD, y * side);
      }
    }
    for (let i = 0; i < S; i++) for (let k = 0; k < K; k++) {
      const a = base + i * (K + 1) + k, b = a + K + 1;
      if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    // tip cap
    const tip = base + S * (K + 1), c = pos.length / 3;
    const tx = pos[tip * 3], ty = pos[tip * 3 + 1], tz = pos[tip * 3 + 2];
    pos.push(tx - 0.5 * o.tipChord, ty, tz);
    for (let k = 0; k < K; k++) if (side > 0) idx.push(c, tip + k + 1, tip + k); else idx.push(c, tip + k, tip + k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function nacelle() {
  const pts: THREE.Vector2[] = [];
  const len = 0.44, r = 0.105;
  const prof: [number, number][] = [
    [0.0, 0.082], [0.004, 0.094], [0.014, 0.102], [0.04, 0.106], [0.12, 0.108], [0.22, 0.104],
    [0.3, 0.094], [0.36, 0.08], [0.4, 0.07], [0.44, 0.062],
  ];
  for (const [x, rr] of prof) pts.push(new THREE.Vector2(rr * (r / 0.108), x * (len / 0.44)));
  const g = new THREE.LatheGeometry(pts, 56);
  g.rotateZ(Math.PI / 2); // lathe axis y → x; intake faces +x after flip
  return g;
}

function livery(maxAniso: number) {
  const W = 4096, H = 1024;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const ink = "#0e171c", slate = "#263d44", teal = "#70ffdf";
  g.fillStyle = "#eef0ee"; g.fillRect(0, 0, W, H);
  // v runs round the fuselage from the crown (0) through one side (0.25) to the belly (0.5)
  const band = (v0: number, v1: number, col: string) => { g.fillStyle = col; g.fillRect(0, v0 * H, W, (v1 - v0) * H); };
  band(0.335, 0.665, slate);
  band(0.322, 0.335, teal); band(0.665, 0.678, teal);
  // subtle panel lines
  g.strokeStyle = "rgba(20,30,34,0.10)"; g.lineWidth = 2;
  for (let s = 0.12; s < 0.95; s += 0.052) { g.beginPath(); g.moveTo(s * W, 0); g.lineTo(s * W, H); g.stroke(); }
  // passenger windows, both sides
  const winRow = (v: number) => {
    for (let s = 0.17; s < 0.79; s += 0.0141) {
      if (Math.abs(s - 0.44) < 0.012 || Math.abs(s - 0.47) < 0.012) continue; // over-wing exits
      g.fillStyle = ink; const w = 0.0058 * W, h = 0.034 * H;
      g.beginPath(); g.roundRect(s * W - w / 2, v * H - h / 2, w, h, w * 0.45); g.fill();
    }
  };
  winRow(0.205); winRow(0.795);
  // doors
  g.strokeStyle = "rgba(20,30,34,0.45)"; g.lineWidth = 3;
  for (const s of [0.135, 0.455, 0.82]) for (const v of [0.215, 0.785]) {
    const w = (s === 0.455 ? 0.012 : 0.02) * W, h = (s === 0.455 ? 0.07 : 0.13) * H;
    g.beginPath(); g.roundRect(s * W - w / 2, v * H - h / 2, w, h, 8); g.stroke();
  }
  // cockpit windows: windshield, sliding window and rear side window on each side
  const panes: [number, number][][] = [
    [[0.0575, 0.115], [0.0712, 0.108], [0.0712, 0.19], [0.0535, 0.19]],
    [[0.0738, 0.108], [0.0878, 0.111], [0.0878, 0.19], [0.0738, 0.19]],
    [[0.0905, 0.116], [0.1005, 0.126], [0.1005, 0.186], [0.0905, 0.19]],
  ];
  g.lineJoin = "round"; g.lineWidth = 7;
  for (const flip of [false, true]) for (const pane of panes) {
    g.beginPath();
    pane.forEach(([u, v], k) => { const y = (flip ? 1 - v : v) * H; if (k) g.lineTo(u * W, y); else g.moveTo(u * W, y); });
    g.closePath();
    const gr = g.createLinearGradient(0, (flip ? 1 - 0.11 : 0.11) * H, 0, (flip ? 1 - 0.19 : 0.19) * H);
    gr.addColorStop(0, "#1d2a30"); gr.addColorStop(1, "#0a1014");
    g.fillStyle = gr; g.strokeStyle = gr; g.fill(); g.stroke();
  }
  // radome slightly darker
  const grd = g.createLinearGradient(0, 0, 0.05 * W, 0); grd.addColorStop(0, "rgba(40,52,56,0.55)"); grd.addColorStop(1, "rgba(40,52,56,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 0.05 * W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  return t;
}

function finArt(maxAniso: number) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#263d44"; g.fillRect(0, 0, 512, 512);
  // paper plane emblem
  g.save(); g.translate(300, 230); g.rotate(-0.35); g.scale(1.25, 1.25);
  g.fillStyle = "#e9f1ee"; g.beginPath(); g.moveTo(-70, 10); g.lineTo(80, -40); g.lineTo(-10, 40); g.closePath(); g.fill();
  g.fillStyle = "#70ffdf"; g.beginPath(); g.moveTo(-10, 40); g.lineTo(80, -40); g.lineTo(0, 62); g.closePath(); g.fill();
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  return t;
}

export function buildAircraft(maxAniso: number) {
  const plane = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ map: livery(maxAniso), roughness: 0.32, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const metal = new THREE.MeshPhysicalMaterial({ color: "#c9ced0", roughness: 0.42, metalness: 0.55, clearcoat: 0.2, side: THREE.DoubleSide });
  const slateMat = new THREE.MeshPhysicalMaterial({ color: "#2b444b", roughness: 0.38, metalness: 0.2, clearcoat: 0.5, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: "#14191c", roughness: 0.6, metalness: 0.6 });
  const lip = new THREE.MeshStandardMaterial({ color: "#d8dcde", roughness: 0.18, metalness: 1 });

  plane.add(new THREE.Mesh(fuselageGeometry(), paint));

  const wing = new THREE.Mesh(surface({ span: 1.79, rootChord: 0.62, tipChord: 0.155, kink: [0.36, 0.36], sweep: 25, dihedral: 5.1, thick: 0.13, mirror: true }), metal);
  wing.position.set(L / 2 - 0.395 * L, -0.62 * R, 0);
  plane.add(wing);
  // sharklets
  for (const side of [1, -1]) {
    const sh = new THREE.Mesh(surface({ span: 0.24, rootChord: 0.16, tipChord: 0.05, sweep: 40, dihedral: 0, thick: 0.08, vertical: true }), slateMat);
    const tipX = wing.position.x - 1.79 * Math.tan((25 * Math.PI) / 180);
    sh.position.set(tipX + 0.005, wing.position.y + 1.79 * Math.tan((5.1 * Math.PI) / 180) - 0.005, side * 1.79);
    sh.rotation.x = side * 0.12;
    plane.add(sh);
  }
  const tail = new THREE.Mesh(surface({ span: 0.62, rootChord: 0.36, tipChord: 0.13, sweep: 30, dihedral: 6, thick: 0.1, mirror: true }), metal);
  tail.position.set(L / 2 - 0.86 * L, 0.32 * R, 0);
  plane.add(tail);
  const fin = new THREE.Mesh(surface({ span: 0.6, rootChord: 0.62, tipChord: 0.2, sweep: 36, dihedral: 0, thick: 0.1, vertical: true }), new THREE.MeshPhysicalMaterial({ color: "#ffffff", map: finArt(maxAniso), roughness: 0.32, clearcoat: 0.6, side: THREE.DoubleSide }));
  // planar UVs for the fin art
  {
    const g = fin.geometry as THREE.BufferGeometry; const p = g.attributes.position; const uv: number[] = [];
    for (let i = 0; i < p.count; i++) uv.push((p.getX(i) + 0.75) / 0.85, p.getY(i) / 0.6);
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  }
  fin.position.set(L / 2 - 0.78 * L, R * 0.75, 0);
  plane.add(fin);

  for (const side of [1, -1]) {
    const eng = new THREE.Group();
    const n = new THREE.Mesh(nacelle(), new THREE.MeshPhysicalMaterial({ color: "#eef0ee", roughness: 0.3, clearcoat: 0.6 }));
    n.material.side = THREE.DoubleSide;
    eng.add(n);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.008, 12, 48), lip); ring.rotation.y = Math.PI / 2; ring.position.x = 0.002; eng.add(ring);
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.086, 48), dark); fan.rotation.y = Math.PI / 2; fan.position.x = -0.07; eng.add(fan);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 32), lip); spinner.rotation.z = -Math.PI / 2; spinner.position.x = -0.05; eng.add(spinner);
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 32), dark); core.rotation.z = Math.PI / 2; core.position.x = -0.49; eng.add(core);
    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(-0.12, 0); pylonShape.lineTo(0.12, 0); pylonShape.lineTo(0.05, 0.11); pylonShape.lineTo(-0.3, 0.11); pylonShape.closePath();
    const pylon = new THREE.Mesh(new THREE.ExtrudeGeometry(pylonShape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), new THREE.MeshPhysicalMaterial({ color: "#e4e7e6", roughness: 0.35, clearcoat: 0.4 }));
    pylon.position.set(-0.12, 0.07, -0.015); eng.add(pylon);
    const z = 0.575;
    eng.position.set(wing.position.x - z * Math.tan((25 * Math.PI) / 180) + 0.3, wing.position.y - 0.155 + z * 0.089, side * z);
    plane.add(eng);
  }
  // belly fairing
  const fair = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), slateMat);
  fair.scale.set(0.62, 0.11, 0.2); fair.position.set(wing.position.x - 0.26, -0.75 * R, 0); plane.add(fair);
  return plane;
}
