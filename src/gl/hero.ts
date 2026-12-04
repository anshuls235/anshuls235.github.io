// An analytic, antialiased planet and rings. The sphere, annuli, atmosphere
// and ring shadows are composited by depth in one draw, with no transparent
// Three.js object sorting, coplanar meshes, texture seams, bloom or grain pass.
import * as THREE from "three";
import { smooth, type Layer } from "./types";
import { heroBeats, pinProgress } from "../motion/beats";

const fragment = /* glsl */ `
  uniform vec2 uCentre;
  uniform vec2 uSize;
  uniform float uRadius;
  uniform float uRise;
  uniform float uDpr;
  uniform float uFade;
  uniform vec3 uInk;
  varying vec2 vUv;

  float disk(float x, float l, float h, float a) {
    return smoothstep(l-a,l+a,x)*(1.0-smoothstep(h-a,h+a,x));
  }
  // Stable procedural star layers at different depths. No time or random
  // per-frame values: position determines both translation and exposure.
  float skySpark(vec2 px, float size, float density, float seed) {
    vec2 cell = floor(px / size);
    vec2 g = fract(px/size);
    float h = fract(sin(dot(cell,vec2(127.1,311.7))+seed)*43758.5453);
    vec2 at = vec2(fract(h*31.19),fract(h*61.41))*0.65+0.16;
    float d = length((g-at)*size);
    return (1.0-smoothstep(0.3,1.5,d))*step(1.0-density,h)*h;
  }

  void main() {
    vec2 px = vUv*uSize;
    vec2 p = (vec2(vUv.x,1.0-vUv.y)*uSize-uCentre)/uRadius;
    p.y = -p.y;
    float r = length(p);
    float aa = max(0.001,1.10/(uRadius*uDpr));
    vec3 L = normalize(vec3(-0.78+uRise*0.18,0.52,0.17+uRise*0.37));
    vec3 Nring = normalize(vec3(0.13+uRise*0.29,0.89,0.25+uRise*0.39));
    float limb = 1.0-smoothstep(1.0-aa,1.0+aa,r);
    float sphereZ = sqrt(max(0.0,1.0-dot(p,p)));
    vec3 n = normalize(vec3(p,sphereZ));
    vec3 aurora = vec3(0.43,0.88,0.82);
    vec3 chalk = vec3(0.80,0.89,0.88);
    float light = dot(n,L);
    float lat = dot(n,Nring);
    // Multiple soft atmospheric bands; no noise octaves above pixel Nyquist.
    float drift = sin(n.x*5.8+n.z*2.8+lat*4.0+uRise*1.5)*0.30
                + sin(n.x*13.1-n.z*7.0+lat*15.0)*0.075;
    float filaments = 0.03*sin(lat*96.0 + drift*3.1 + sin(n.x*15.0+n.z*7.0));
    float swirl = 0.014*sin(n.z*16.0+n.x*12.0+sin(lat*50.0)*1.6);
    float bands = sin(lat*18.0 + drift + sin(lat*8.3)*0.75)*0.25
                + sin(lat*35.0 + drift*3.0 + sin(n.z*3.0))*0.10
                + sin(lat*57.0 + sin(n.x*13.0)*0.5 + drift*2.0)*0.035;
    vec3 surface = mix(vec3(0.21,0.30,0.32),chalk,0.45+bands+filaments+swirl);
    float wrap = smoothstep(-0.20,0.86,light);
    float fresnel = pow(1.0-max(0.0,n.z),3.2);
    float ray = -dot(n,Nring)/max(0.04,dot(L,Nring));
    float shadow = step(0.0,ray)*disk(length(n+ray*L),1.31,2.12,0.045);
    vec3 body = mix(uInk,surface,0.15+wrap*0.79)*(1.0-shadow*0.29);
    body += aurora*fresnel*(0.14+0.30*smoothstep(-0.20,0.73,light));
    float z = -dot(p,Nring.xy)/Nring.z;
    vec3 ringP = vec3(p,z);
    float rr = length(ringP);
    float ringAA = max(aa,fwidth(rr)*0.8);
    float ring = disk(rr,1.30,1.48,ringAA)*0.42
               + disk(rr,1.51,1.79,ringAA)*0.73
               + disk(rr,1.83,2.04,ringAA)*0.40
               + disk(rr,2.075,2.13,ringAA)*0.14;
    ring *= 0.75+0.13*cos(rr*96.0)*exp(-rr*0.38)+0.13*cos(rr*37.0);
    float along = dot(ringP,L);
    ring *= mix(0.20,1.0,max(step(0.0,along),smoothstep(0.89,1.12,length(ringP-along*L))));
    float sunward = smoothstep(-0.47,0.88,dot(normalize(vec3(p,0.0001)),L));
    float halo = exp(-max(0.0,r-1.0)*18.0)*smoothstep(0.95,1.015,r);
    float rays = exp(-max(0.0,r-1.0)*4.8)*(1.0-limb);
    float field = skySpark(px+vec2(uRise*12.0,-uRise*7.0),18.0,0.16,2.1)*0.24
      + skySpark(px+vec2(uRise*36.0,-uRise*13.0),43.0,0.18,8.7)*0.37;
    float leftMask = smoothstep(0.15,0.48,vUv.x);
    vec3 background = uInk + aurora*(halo*(0.028+sunward*0.16)+rays*(0.012+sunward*0.050));
    background += mix(chalk,aurora,0.24)*field*mix(0.38,1.0,leftMask);
    // A secondary body emerges from the shadow during the move. Its orbit is
    // computed in the same pixel space, so there is no transparent mesh order.
    float pass = smoothstep(0.20,0.76,uRise);
    vec2 moonPos = vec2(0.30+1.44*pass,-0.52+0.87*pass);
    vec2 mp = (p-moonPos)/0.135;
    float mr = dot(mp,mp);
    vec3 mn = normalize(vec3(mp,sqrt(max(0.0,1.0-mr))));
    float moonFill = (1.0-smoothstep(1.0-aa*24.0,1.0+aa*24.0,mr))*smoothstep(0.13,0.47,uRise);
    float moonLight = smoothstep(-0.08,0.80,dot(mn,L));
    vec3 moon = mix(uInk,vec3(0.43,0.61,0.62),0.13+moonLight*0.75);
    background = mix(background,moon,moonFill);
    vec3 ringColor = mix(vec3(0.16,0.30,0.32),chalk,0.76);
    vec3 result = mix(background,ringColor,ring);
    result = mix(result,body,limb);
    result = mix(result,ringColor,ring*limb*smoothstep(sphereZ-aa,sphereZ+aa,z));
    gl_FragColor = vec4(mix(uInk,result,uFade),1.0);
  }
`;

export function createHero(scene: THREE.Scene): Layer {
  const uniforms = {
    uCentre: { value: new THREE.Vector2() },
    uSize: { value: new THREE.Vector2(1, 1) },
    uRadius: { value: 1 }, uRise: { value: 0 }, uFade: { value: 1 }, uDpr: { value: 1 },
    // Display-space values match the CSS ground exactly.
    uInk: { value: new THREE.Vector3(9 / 255, 14 / 255, 18 / 255) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, fragmentShader: fragment, depthTest: false, depthWrite: false,
    vertexShader: "varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.999,1.0);}",
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  scene.add(mesh);
  let hero = document.querySelector<HTMLElement>("#home");

  return {
    rebind() { hero = document.querySelector<HTMLElement>("#home"); },
    update(f) {
      const box = hero?.getBoundingClientRect();
      mesh.visible = !!box && box.bottom > 1 && box.top < f.height;
      if (!mesh.visible) return;
      const b = heroBeats(f.still ? 0 : pinProgress(hero, hero?.querySelector(".hero-pin")?.clientHeight || f.height));
      const portrait = f.width <= 760 || (f.width < 1100 && f.width / f.height < 1);
      const short = f.height < 720;
      const portraitY = short ? 0.24 : 0.265;
      const pinTop = hero?.querySelector(".hero-pin")?.getBoundingClientRect().top ?? 0;
      uniforms.uSize.value.set(f.width, f.height);
      uniforms.uCentre.value.set(
        f.width * (portrait ? (0.54 - b.rise*0.04) : (0.79 - b.rise*0.28)),
        f.height * (portrait ? portraitY + b.rise*0.015 : 0.37 - b.rise*0.035) + pinTop,
      );
      uniforms.uRadius.value = portrait ? Math.min(f.width * (0.29+b.rise*0.05),f.height*0.205) :
        Math.min(f.width * (0.161 + b.rise*0.044),f.height * (0.248+b.rise*0.043));
      uniforms.uRise.value = b.rise;
      uniforms.uFade.value = (1-b.apron*0.52) * (box ? smooth(0, f.height*0.56, box.bottom) : 1);
      uniforms.uDpr.value = f.dpr;
    },
    destroy() { scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
