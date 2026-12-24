// 05. Цвета: три пары на сцене → платформа метро → облёт с фразами → гравировка → итог.
import * as THREE from './vendor/three.module.min.js';
import { createHeadphones, applyFinish, studioEnvironment, canvasTexture, surface, CUP, inTurn, pause } from './headphones.js?v=13';

const section = document.querySelector('[data-colors]');
const stage = section.querySelector('.colors__stage');
const canvas = section.querySelector('[data-colors-gl]');
const picks = [...section.querySelectorAll('[data-pick]')];
const swatches = [...section.querySelectorAll('[data-swatch]')];
const panels = [...section.querySelectorAll('[data-panel]')];
const nameInput = section.querySelector('[data-name]');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// названия и фразы лежат в разметке, здесь только свет для каждого цвета
const LIGHT = { obsidian: '#a3bfe2', steel: '#e8edf5', ice: '#c4ecf5' };
const PRODUCTS = [...section.querySelectorAll('[data-product]')].map(el => ({
  key: el.dataset.product, name: el.querySelector('h3').textContent, light: new THREE.Color(LIGHT[el.dataset.product]),
  notes: [...el.querySelectorAll('li')].map(li => [li.querySelector('b').textContent, li.querySelector('span').textContent])
}));

// Раскадровка в высотах экрана от начала блока
const T = { warp: [.5, 1.3], cut: [1.8, 2.45], notes: [[2.35, 3.15], [3.2, 4], [4.05, 4.85]], name: [5, 5.95], final: 6.15, end: 6.6 };

const PI = Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * t * (t * (t * 6 - 15) + 10), lin = (v, a, b) => clamp((v - a) / (b - a)), span = (v, a, b) => smooth(lin(v, a, b));
const wrap = i => (i % PRODUCTS.length + PRODUCTS.length) % PRODUCTS.length;
const basic = (color, k = 1, extra = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...extra });
const glowy = (map, color, k) => basic(color, k, { map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });

let renderer, env, camera, rtA, rtB, comp, quad, quadCam;
let picked = 0, wipe = null, hovered = -1, chosen = false;
// пока человек не выбрал цвет сам, прокрутка показывает все три по очереди: по одному на фразу
const tour = u => u < (T.notes[0][1] + T.notes[1][0]) / 2 ? 0 : u < (T.notes[1][1] + T.notes[2][0]) / 2 ? 1 : 2;
let line, room, studio, hero, ghost, engraving;

/* ---------- Общие детали ---------- */
let softTex, beamTex, streakTex, flareTex;
function textures() {
  softTex = canvasTexture(256, 256, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, '#fff'); r.addColorStop(.4, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }, [1, 1], true);
  flareTex = canvasTexture(256, 256, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    for (let i = 0; i <= 14; i++) r.addColorStop(i / 14, `rgba(255,255,255,${Math.pow(1 - i / 14, 3)})`);
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }, [1, 1], true);
  beamTex = canvasTexture(128, 4, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgba(255,255,255,${Math.pow(1 - Math.abs(i / 5 - 1), 2.2)})`);
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }, [1, 1], true);
  // тот же луч с мягкими концами
  const fade = stops => canvasTexture(128, 256, (g, w, h) => {
    g.drawImage(beamTex.image, 0, 0, w, h);
    g.globalCompositeOperation = 'destination-in'; const r = g.createLinearGradient(0, 0, 0, h);
    stops.forEach(([at, a]) => r.addColorStop(at, `rgba(255,255,255,${a})`)); g.fillStyle = r; g.fillRect(0, 0, w, h);
  }, [1, 1], true);
  streakTex = fade([[0, 0], [.3, .8], [.5, 1], [.7, .8], [1, 0]]);
  streakTex.wrapS = streakTex.wrapT = THREE.ClampToEdgeWrapping;
}
// Напольный прожектор: корпус с линзой, расходящийся вверх луч, пятно света на полу и отражение
const shafts = [];
function shaftMaterial() {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color('#fff') }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uTime;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y); }
      void main(){ float y=vUv.y, w=mix(.085,.6,y), d=(vUv.x-.5)*2./w;
        float a=exp(-d*d*2.6)*.6+exp(-d*d*13.)*.75;
        a*=pow(1.-y,1.7)*smoothstep(0.,.012,y)*mix(1.5,.75,smoothstep(0.,.4,y));
        a*=.78+.44*n(vec2(d*1.6,y*5.-uTime*.12))*n(vec2(d*.8+4.,y*2.2-uTime*.07))*2.;
        gl_FragColor=vec4(uColor*a,1.); }`
  });
  shafts.push(m); return m;
}
function projector(scene, mirror, { x, y, z, k, tilt = 0, size = 1, h = 3 }) {
  const metal = new THREE.MeshStandardMaterial({ color: '#15171b', metalness: .8, roughness: .45, envMap: env, envMapIntensity: .4 });
  const glass = basic('#fff', 1, { fog: false });
  const build = () => {
    const g = new THREE.Group(), head = new THREE.Group(), add = (to, geo, mat, py = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = py; to.add(m); return m; };
    add(g, new THREE.CylinderGeometry(.15, .165, .022, 40), metal, .011);                       // основание
    for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(.014, .13, .05), metal, .08).position.x = s * .128;   // скоба
    add(head, new THREE.CylinderGeometry(.112, .088, .13, 40), metal); add(head, new THREE.CylinderGeometry(.12, .12, .018, 40), metal, .062);
    for (let i = 0; i < 3; i++) add(head, new THREE.CylinderGeometry(.106, .106, .007, 40), metal, -.045 + i * .024);
    add(head, new THREE.CircleGeometry(.096, 40), glass, .0725).rotation.x = -PI / 2;
    head.position.y = .115; head.rotation.z = -tilt; g.add(head); g.userData.head = head; g.position.set(x, y, z); g.scale.setScalar(size); return g;
  };
  const beamOn = (g, power) => {
    const geo = new THREE.PlaneGeometry(h * .62, h); geo.translate(0, h / 2 + .07, 0);
    const m = new THREE.Mesh(geo, shaftMaterial()); m.renderOrder = 4; g.userData.head.add(m);
    const flare = new THREE.Mesh(new THREE.PlaneGeometry(.95, .62), glowy(flareTex, '#fff', 1)); flare.position.set(0, .09, 0); flare.renderOrder = 4; g.userData.head.add(flare);
    return c => { m.material.uniforms.uColor.value.copy(c).multiplyScalar(k * power); flare.material.color.copy(c).multiplyScalar(k * power * .6); };
  };
  const real = build(), twin = build(); scene.add(real); mirror.add(twin);
  const tints = [beamOn(real, 1), beamOn(twin, .5)];
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.8 * size, 2.2 * size), glowy(flareTex, '#fff', 1)); pool.rotation.x = -PI / 2; pool.position.set(x, y + .004, z + .1); pool.renderOrder = 3; scene.add(pool);
  return c => { tints.forEach(f => f(c)); glass.color.copy(c).multiplyScalar(3); pool.material.color.copy(c).multiplyScalar(k * .24); };
}
function wetFloor(w, d, map) {
  const rough = canvasTexture(512, 512, (g, W, H) => {
    g.fillStyle = '#5a5a5a'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() > .5 ? '255,255,255' : '0,0,0'},.022)`; g.beginPath(); g.ellipse(Math.random() * W, Math.random() * H, 4 + Math.random() * 26, 3 + Math.random() * 14, 0, 0, 7); g.fill(); }
  }, [w / 5, d / 5]);
  const m = new THREE.MeshStandardMaterial({ color: map ? '#8d949f' : '#0a0c10', ...(map && { map }), roughness: .55, roughnessMap: rough, metalness: .4, transparent: true, opacity: .8, envMap: env, envMapIntensity: .05 });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); f.rotation.x = -PI / 2; f.renderOrder = 2; return f;
}
function lights(scene) {
  const key = new THREE.DirectionalLight('#eef2f8', .9); key.position.set(-2, 4, 5);
  const rim = new THREE.DirectionalLight('#fff', 2.6); rim.position.set(1.5, 2.6, -4);
  scene.add(key, rim); return rim;
}
// копия модели со своими материалами, геометрия и текстуры общие
function ownCopy(src) {
  const c = src.clone(true), map = new Map();
  c.traverse(o => { if (o.isMesh) { if (!map.has(o.material)) map.set(o.material, o.material.clone()); o.material = map.get(o.material); } });
  c.mats = [...map.values()]; c.mats.forEach(m => { m.envMap = env; });
  return c;
}

/* ---------- Сцена 1: три пары ---------- */
const FLOOR = -.86;
function buildLine(src, low) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#050608'); scene.fog = new THREE.FogExp2('#050608', .06);
  const rim = lights(scene), mirror = new THREE.Group(); mirror.scale.y = -1; mirror.position.y = 2 * FLOOR; scene.add(mirror);
  const lamps = [[0, 1.15, -1.7, 0, 1.1], [-1.05, .8, -2, -.13, .95], [1.05, .8, -2, .13, .95]].map(([x, k, z, tilt, size]) => projector(scene, mirror, { x, y: FLOOR, z, k, tilt, size, h: 2.7 }));
  const floor = wetFloor(60, 60); floor.position.y = FLOOR; scene.add(floor);
  const fog = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowy(softTex, '#5d7290', .05 + Math.random() * .06));
    const s = 3 + Math.random() * 3; m.scale.set(s * 1.8, s * .5, 1); m.position.set(-6 + Math.random() * 12, FLOOR + s * .16, -4.6 + Math.random() * 3); m.userData.v = (Math.random() - .5) * .1; m.renderOrder = 3; scene.add(m); fog.push(m);
  }
  const items = PRODUCTS.map((p, i) => {
    const g = new THREE.Group(), m = ownCopy(src); applyFinish(m, p.key); m.scale.setScalar(1.32); g.add(m); scene.add(g);
    const r = new THREE.Group(), c = ownCopy(low); applyFinish(c, p.key); c.scale.copy(m.scale); r.add(c); mirror.add(r);
    return { g, r, mats: [...m.mats, ...c.mats], x: (i - 1) * 1.42, z: i === 1 ? .1 : -.25, ry: [.5, -.42, -.55][i], on: 0, off: 0 };
  });
  const tint = PRODUCTS[1].light.clone();
  return { scene, items, update(t, dt) {
    const k = 1 - Math.exp(-dt * 5), goal = PRODUCTS[hovered >= 0 ? hovered : p > T.warp[0] ? picked : 1].light;
    tint.lerp(goal, k); rim.color.copy(tint); lamps.forEach(f => f(tint));
    items.forEach((it, i) => {
      it.on += ((hovered === i) - it.on) * k; it.off += ((hovered >= 0 && hovered !== i) - it.off) * k;
      const y = Math.sin(t * .9 + i * 1.7) * .018;
      it.g.position.set(it.x, y, it.z + it.on * .5 - it.off * .12); it.g.rotation.set(0, it.ry * (1 - it.on * .55) + Math.sin(t * .4 + i) * .05 + mouse.cx * .1, 0);
      it.r.position.copy(it.g.position); it.r.rotation.copy(it.g.rotation);
      it.mats.forEach(m => { m.envMapIntensity = 1 - it.off * .74; });
    });
    fog.forEach(m => { m.position.x += m.userData.v * dt; if (Math.abs(m.position.x) > 7) m.position.x *= -.98; });
    // перед переходом камера сдвигается к той паре, которую сейчас покажем
    const to = items[picked].x * span(p, T.warp[0] - .1, T.warp[0] + .4);
    camera.fov = 26; camera.position.set(to + mouse.cx * .35, .12 - mouse.cy * .08, 6 * Math.max(1, 1.55 / camera.aspect)); camera.lookAt(to, tall ? -.05 : .05, 0); camera.updateProjectionMatrix();
  } };
}

/* ---------- Сцена 2: платформа метро ---------- */
function buildRoom() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#05070b'); scene.fog = new THREE.FogExp2('#05070b', .085);
  const F = -1, rim = lights(scene); scene.add(new THREE.HemisphereLight('#4a5a74', '#0a0b0e', 2.2));
  const mirror = new THREE.Group(); mirror.scale.y = -1; mirror.position.y = 2 * F; scene.add(mirror);
  const tiles = (n, a, b, gap) => canvasTexture(1024, 1024, (g, w) => {
    const s = w / n; g.fillStyle = gap; g.fillRect(0, 0, w, w);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = a + Math.random() * b; g.fillStyle = `rgb(${v},${v + 4},${v + 11})`; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4); }
  }, [1, 1], true);
  const wallTex = tiles(8, 104, 26, '#3a404a'), floorTex = tiles(4, 34, 12, '#0c0e13'); wallTex.repeat.set(12, 1.6); floorTex.repeat.set(2, 16);
  const plane = (w, h, m, x, y, z, rx, ry) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.set(rx, ry, 0); scene.add(p); return p; };
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...extra });
  const floor = wetFloor(5, 40, floorTex); floor.position.set(-.3, F, -12); scene.add(floor);
  plane(40, 5, std('#8791a0', { map: wallTex, roughness: .3, metalness: .1, envMap: env, envMapIntensity: .12 }), -2.8, F + 2.5, -12, 0, PI / 2);
  plane(14, 40, std('#0d1016'), 2, F + 4.8, -12, PI / 2, 0);
  plane(6, 40, std('#030406'), 5.2, F - 1.2, -12, -PI / 2, 0);
  plane(40, 7, std('#10141c'), 7.6, F + 2, -12, 0, -PI / 2);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(.34, .06, 40), std('#8a8f98')); edge.position.set(2.2, F - .02, -12); scene.add(edge);
  for (const x of [3.6, 5]) { const r = new THREE.Mesh(new THREE.BoxGeometry(.07, .1, 40), std('#9aa3b0', { metalness: 1, roughness: .25, envMap: env, envMapIntensity: .5 })); r.position.set(x, F - 1.1, -12); scene.add(r); }
  const tinted = [];
  for (let i = 0; i < 12; i++) for (const x of [-1.6, 3.4]) {
    const m = basic('#fff', 1), s = new THREE.Mesh(new THREE.BoxGeometry(.1, .04, 1.7), m); s.position.set(x, F + 4.5, 2 - i * 3); scene.add(s); tinted.push([m, 2]);
    if (x < 0) { const r = s.clone(); mirror.add(r); }
  }
  const bench = new THREE.Group(), bm = std('#3a414d', { roughness: .4, metalness: .6, envMap: env, envMapIntensity: .3 });
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(.07, .04, 1.9), bm); s.position.set(-.22 + i * .11, .46, 0); bench.add(s); }
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(.04, .08, 1.9), bm); s.position.set(-.32, .64 + i * .13, 0); bench.add(s); }
  for (const z of [-.8, .8]) { const s = new THREE.Mesh(new THREE.BoxGeometry(.5, .46, .06), bm); s.position.set(0, .23, z); bench.add(s); }
  for (const z of [.3, -3.4, -7]) { const b = bench.clone(); b.position.set(-2.2, F, z); scene.add(b); const r = bench.clone(); r.position.copy(b.position); mirror.add(r); }
  const lamps = [[0, 1.2, -1.5, 0, 1.05], [-.95, .85, -1.9, -.14, .9], [.95, .85, -1.9, .14, .9]].map(([x, k, z, tilt, size]) => projector(scene, mirror, { x, y: F, z, k, tilt, size, h: 3.4 }));
  // поезд: полоса окон, которая проносится по пути
  const train = new THREE.Group(), winTex = canvasTexture(1024, 64, (g, w, h) => { g.fillStyle = '#05070a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9; i++) { g.fillStyle = i % 3 === 1 ? '#8fa3bd' : '#fff'; g.fillRect(i * w / 9 + 8, 10, w / 9 - 16, h - 24); } }, [3, 1], true);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(26, .8), basic('#dbe6f5', 1.5, { map: winTex })); win.rotation.y = -PI / 2; win.position.set(3.2, F + 1.2, 0);
  const body = new THREE.Mesh(new THREE.PlaneGeometry(26, 2.6), std('#1a2029', { metalness: .7, roughness: .4, envMap: env, envMapIntensity: .25 })); body.rotation.y = -PI / 2; body.position.set(3.22, F + .6, 0);
  train.add(body, win); scene.add(train);
  const slot = new THREE.Group(), ghost = new THREE.Group(); scene.add(slot); mirror.add(ghost);
  return { scene, slot, ghost, update(t, i) {
    const c = PRODUCTS[i].light; rim.color.copy(c); lamps.forEach(f => f(c)); tinted.forEach(([m, k]) => m.color.copy(c).multiplyScalar(k));
    const y = Math.sin(t * 1.1) * .03 - .06, ry = -.4 + Math.sin(t * .35) * .22 + spin;
    for (const g of [slot, ghost]) { g.position.set(0, y, 0); g.rotation.set(0, ry, 0); g.scale.setScalar(1.08); }
    train.position.z = reduce ? -40 : 34 - (t * 15) % 110;
    const near = lin(p, T.warp[0], T.cut[1]);
    camera.fov = 30; camera.position.set(mouse.cx * .9 + .25, .28 - mouse.cy * .25, lerp(5.7, 4.1, near) * (tall ? 1.35 : 1)); camera.lookAt(0, -.06, 0); camera.updateProjectionMatrix();
  } };
}

/* ---------- Сцена 3: облёт, гравировка, итог ---------- */
// u: место на прокрутке, a: угол камеры, d: расстояние, y: высота, s: сдвиг модели от центра
const PATH = [
  { u: 1.8, a: -1.5, d: 3.7, y: -.35, s: 0 }, { u: 2.72, a: -.5, d: 3.15, y: -.05, s: .43 }, { u: 3.6, a: .75, d: 3.2, y: .3, s: -.43 },
  { u: 4.45, a: 4.25, d: 3.1, y: .12, s: .45 }, { u: 5.35, a: 2 * PI + 1.34, d: 3.5, y: .02, s: 0 }, { u: 6.3, a: 2 * PI + 1.2, d: 3.75, y: .08, s: 0 }
];
const NOTE = [{ a: -.5, side: 1 }, { a: .75, side: -1 }, { a: 4.25, side: 1 }], NAME_A = 2 * PI + 1.34;
function noteTexture([title, text]) {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 800; const g = c.getContext('2d');
  const wrapText = (s, max) => s.split(' ').reduce((L, w) => { const n = L.at(-1) ? L.at(-1) + ' ' + w : w; if (g.measureText(n).width > max && L.at(-1)) L.push(w); else L[L.length - 1] = n; return L; }, ['']);
  g.textBaseline = 'alphabetic'; g.letterSpacing = '-8px'; g.font = '500 162px Onest, Arial'; const a = wrapText(title, 1500);
  g.letterSpacing = '-1.6px'; g.font = '500 62px Onest, Arial'; const b = wrapText(text, 1220);
  let y = (800 - a.length * 166 - 50 - b.length * 80) / 2 + 130;
  g.fillStyle = '#fff'; g.letterSpacing = '-8px'; g.font = '500 162px Onest, Arial'; a.forEach(s => { g.fillText(s, 10, y); y += 166; });
  y -= 22; g.fillStyle = 'rgba(255,255,255,.5)'; g.letterSpacing = '-1.6px'; g.font = '500 62px Onest, Arial'; b.forEach(s => { g.fillText(s, 14, y); y += 80; });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function noteMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { map: { value: null }, uIn: { value: 0 }, uOut: { value: 0 }, uColor: { value: new THREE.Color('#fff') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; vec3 q=position; q.z-=q.x*q.x*.22; gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform float uIn,uOut; uniform vec3 uColor;
      void main(){ float x=vUv.x+(1.-vUv.y)*.35;
        float a=smoothstep(0.,.3,uIn*1.65-x), b=1.-smoothstep(0.,.3,uOut*1.65-x);
        vec2 q=vUv; q.y+=(1.-a)*.05-(1.-b)*.05; vec4 t=texture2D(map,q);
        gl_FragColor=vec4(mix(uColor*.35,uColor*2.2,a*b),t.a*a*b*mix(.55,1.,t.r)); }`
  });
}
function buildStudio() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#060709');
  const rim = lights(scene), slot = new THREE.Group(); scene.add(slot);
  const streaks = Array.from({ length: 24 }, (_, i) => {
    const near = i % 4 === 0, k = .1 + Math.random() * .3, m = new THREE.Mesh(new THREE.PlaneGeometry(near ? .34 : .14, near ? 4 : 2.8), glowy(streakTex, '#fff', k));
    const a = i / 24 * PI * 2 + Math.random() * .2, r = near ? 3.2 : 4.6 + Math.random() * 3; m.position.set(Math.cos(a) * r, -1 + Math.random() * 2, Math.sin(a) * r);
    m.lookAt(0, m.position.y, 0); m.material.side = THREE.DoubleSide; m.userData = { k, v: .05 + Math.random() * .1, y: m.position.y }; scene.add(m); return m;
  });
  // мягкое пятно света за моделью всегда развёрнуто к камере
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowy(softTex, '#fff', .1)); halo.renderOrder = -1; scene.add(halo);
  const notes = NOTE.map(n => {
    const g = new THREE.Group(), m = new THREE.Mesh(new THREE.PlaneGeometry(1, .5, 24, 1), noteMaterial()); g.rotation.y = n.a; m.renderOrder = 5; g.add(m); scene.add(g); return { ...n, m };
  });
  const tex = PRODUCTS.map(pr => pr.notes.map(noteTexture));
  // бегущие строки с именем
  const rows = new THREE.Group(); rows.rotation.y = NAME_A; rows.position.y = -.08; scene.add(rows);
  const rc = document.createElement('canvas'); rc.width = 2048; rc.height = 256;
  const bands = [[.5, -1.1, 1], [0, -1.25, -1.2], [-.5, -1.4, .85]].map(([y, z, v]) => {
    const t = new THREE.CanvasTexture(rc); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9, .52), basic('#fff', .5, { map: t, transparent: true, depthWrite: false })); m.position.set(0, y, z); m.userData.v = v; rows.add(m); return m;
  });
  const drawRows = text => {
    const g = rc.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 2048, 256); g.font = '500 224px Onest, Arial'; g.letterSpacing = '-12px'; g.textBaseline = 'middle';
    const w = g.measureText(text).width + 110; g.setTransform(2048 / w, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillText(text, 40, 140);
    bands.forEach(b => { b.material.map.repeat.x = 9 / (.52 * w / 256); b.material.map.needsUpdate = true; });
  };
  return { scene, slot, drawRows, update(t, i) {
    const c = PRODUCTS[i].light; rim.color.copy(c);
    let k = 0; while (k < PATH.length - 2 && p > PATH[k + 1].u) k++;
    const A = PATH[k], B = PATH[k + 1], raw = lin(p, A.u, B.u), e = lerp(raw, smooth(raw), .75), at = n => lerp(A[n], B[n], e);
    const a = at('a') + mouse.cx * .06, d = at('d') * (tall ? 1.75 : 1), s = tall ? 0 : at('s') * Math.min(1, camera.aspect / 1.6), rx = Math.cos(a) * s, rz = -Math.sin(a) * s;
    const cy = at('y') - mouse.cy * .06, low = tall ? -.22 : lerp(0, -.12, span(p, 4.8, 5.3));
    camera.fov = 26; camera.position.set(Math.sin(a) * d + rx, cy + low, Math.cos(a) * d + rz); camera.lookAt(rx, low, rz); camera.updateProjectionMatrix();
    halo.position.set(-Math.sin(a) * 2, -.1, -Math.cos(a) * 2); halo.quaternion.copy(camera.quaternion); halo.scale.set(6.5, 4.6, 1); halo.material.color.copy(c).multiplyScalar(.1);
    slot.position.set(0, Math.sin(t * 1.1) * .012, 0); slot.scale.setScalar(1); slot.rotation.set(0, spin + Math.sin(t * .5) * .05 * span(p, 5.9, 6.3), 0);
    streaks.forEach(m => { m.material.color.copy(c).multiplyScalar(m.userData.k * (1 - .75 * span(p, 4.8, 5.1) * (1 - span(p, 5.9, 6.2)))); m.position.y = (m.userData.y + 1 + t * m.userData.v) % 2.4 - 1.2; });
    notes.forEach((n, j) => {
      const [x, y] = T.notes[j], u = n.m.material.uniforms, w = tall ? 1.12 : .27 * d;
      u.map.value = tex[i][j]; u.uColor.value.set('#f2f1ee'); u.uIn.value = lin(p, x, lerp(x, y, .38)); u.uOut.value = lin(p, lerp(x, y, .78), y);
      n.m.visible = u.uIn.value > 0 && u.uOut.value < 1; n.m.scale.setScalar(w);
      n.m.position.set(tall ? 0 : n.side > 0 ? .52 + w / 2 : -.52 - w / 2 + .06, (tall ? -.8 : 0) + lerp(-.05, .05, lin(p, x, y)), .12);
    });
    const show = span(p, 4.85, 5.2) * (1 - span(p, 5.85, 6.15)); rows.visible = show > .001;
    bands.forEach(b => { b.material.opacity = show; b.material.color.copy(c).multiplyScalar(.28); b.material.map.offset.x = (reduce ? 0 : t * .035 * b.userData.v) + (1 - show) * .3 * Math.sign(b.userData.v); });
  } };
}
// надпись лежит по кривизне чаши
function buildEngraving() {
  const { RY, RZ, D } = CUP, c = document.createElement('canvas'); c.width = 1024; c.height = 304;
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
  const geo = surface((u, v, o) => {
    const z = lerp(.104, -.146, u), y = lerp(-.037, .037, v), r = Math.min(.999, Math.hypot(y / RY, z / RZ));
    o.set(D * Math.sqrt(1 - Math.pow(r, 2.5)) + .0014, y, z);
  }, 40, 8);
  const mat = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, metalness: .3, roughness: .6, side: THREE.DoubleSide, envMap: env, envMapIntensity: .8 });
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 4; mesh.visible = false;
  const draw = text => {
    const g = c.getContext('2d'); g.clearRect(0, 0, 1024, 304); g.font = '500 236px Onest, Arial'; g.letterSpacing = '-6px'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    const w = g.measureText(text).width, k = Math.min(1, 980 / w); g.save(); g.translate(512, 160); g.scale(k, k); g.fillText(text, 0, 0); g.restore();
    map.needsUpdate = true; mesh.visible = !!text;
  };
  return { mesh, draw, tint: key => mat.color.set(key === 'obsidian' ? '#d9dbe0' : '#17181a') };
}

/* ---------- Сборка кадра: переходы между сценами и цветами ---------- */
function buildComposite() {
  const opt = { type: THREE.HalfFloatType, samples: 4 }; rtA = new THREE.WebGLRenderTarget(2, 2, opt); rtB = new THREE.WebGLRenderTarget(2, 2, opt);
  const lines = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); g.filter = 'blur(2px)';
    for (let i = 0; i < 130; i++) { const v = Math.random() * 255 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, Math.random() * h, w, 1 + Math.random() * 10); }
  }, [1, 1]);
  comp = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tA: { value: rtA.texture }, tB: { value: rtB.texture }, tL: { value: lines }, uMode: { value: 0 }, uT: { value: 0 }, uDir: { value: 1 }, uTime: { value: 0 }, uRatio: { value: 1.6 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D tA,tB,tL; uniform float uMode,uT,uDir,uTime,uRatio;
      float par(float x){ return max(4.*x*(1.-x),0.); }
      float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 uv=vUv; vec3 col;
        if(uMode<.5) col=texture2D(tA,uv).rgb;
        else if(uMode<1.5){                       // вход: кадр рвётся на полосы и раскрывается от середины
          float n=texture2D(tL,vec2(uv.x*.1,uv.y)).r*2.-1., m=texture2D(tL,vec2(.3,uv.y*.23+uTime*.05)).r*2.-1.;
          float s=clamp((uT*1.75-abs(uv.x-.5)*1.1-n*.16)/.2,0.,1.), k=par(uT), z=par(s);
          vec2 a=uv, b=uv; a.x=.5+(a.x-.5)*(1.-.45*z*abs(n)-.12*uT)+k*m*.09; b.x=.5+(b.x-.5)*(1.+.3*(1.-s)*abs(n))-k*m*.05; a.y=.5+(a.y-.5)*(1.-.12*uT);
          float o=.0035*k; vec3 A=vec3(texture2D(tA,a+vec2(o,0.)).r,texture2D(tA,a).g,texture2D(tA,a-vec2(o,0.)).b);
          col=mix(A,texture2D(tB,b).rgb,s)*(1.+.5*z); }
        else if(uMode<2.5){                       // диагональный срез снизу вверх
          float inc=.09*uRatio, e=uv.y+uv.x*inc, w=fwidth(e), l=uT*(1.+inc);
          col=mix(texture2D(tB,uv-vec2(0.,(1.-uT)*.12)).rgb,texture2D(tA,uv+vec2(0.,-uT*.12)).rgb,smoothstep(l-w,l+w,e)); }
        else {                                    // смена цвета: наклонная шторка со смазом
          float x=uDir>0.?1.-uv.x:uv.x, tilt=(uv.y-.5)*.22, e=x+tilt*par(uT), n=texture2D(tL,uv*vec2(.6,1.)).r*2.;
          float cut=smoothstep(uT*1.02-.002,uT*1.02+.002,e), d=uDir*par(uT);
          vec3 A=texture2D(tA,uv+vec2(d*.09*n*uT,0.)).rgb, B=texture2D(tB,uv-vec2(d*.09*n*(1.-uT),0.)).rgb;
          col=mix(B,A,cut)+vec3(.5,.56,.62)*exp(-abs(e-uT*1.02)*70.)*par(uT); }
        vec2 q=vUv-.5; col*=1.-dot(q,q)*.7;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(hash(vUv*917.+fract(uTime))-.5)*.014; }`
  });
  quad = new THREE.Scene(); const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), comp); m.frustumCulled = false; quad.add(m); quadCam = new THREE.Camera();
}

async function init() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  env = studioEnvironment(renderer); camera = new THREE.PerspectiveCamera(26, 1, .05, 60);
  textures(); buildComposite();
  await pause(); const src = createHeadphones('steel');
  await pause(); const low = createHeadphones('steel', .35), mid = createHeadphones('steel', .7);
  await pause(); line = buildLine(mid, low);
  await pause(); room = buildRoom(); studio = buildStudio();
  await pause();
  hero = ownCopy(src); engraving = buildEngraving();
  hero.children.find(o => o.isGroup && o.name !== 'left').getObjectByName('cup').add(engraving.mesh);
  ghost = ownCopy(low); room.ghost.add(ghost); setFinish(picked); setName('');
}
function setFinish(i) { applyFinish(hero, PRODUCTS[i].key); applyFinish(ghost, PRODUCTS[i].key); engraving.tint(PRODUCTS[i].key); }

/* ---------- Прокрутка и кадр ---------- */
let W = 1, H = 1, top = 0, pT = 0, p = 0, spin = 0, spinT = 0, tall = false, name = '', time = 0;
const mouse = { x: 0, y: 0, cx: 0, cy: 0 };
function read() { pT = clamp((scrollY - top) / H, -1, T.end); }
function measure() {
  W = section.clientWidth; H = stage.clientHeight; tall = W < 900 || H > W; top = section.getBoundingClientRect().top + scrollY;
  if (renderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(W, H, false); const r = renderer.getPixelRatio();
    rtA.setSize(W * r | 0, H * r | 0); rtB.setSize(W * r | 0, H * r | 0); camera.aspect = W / H; comp.uniforms.uRatio.value = W / H;
  }
  read();
}
function shoot(which, target, i, dt) {
  if (which !== line) { setFinish(i); which.slot.add(hero); }
  which.update(time, which === line ? dt : i); renderer.setRenderTarget(target); renderer.render(which.scene, camera);
}
function render(dt) {
  const warp = lin(p, ...T.warp), cut = lin(p, ...T.cut), u = comp.uniforms; let mode = 0, t = 0;
  const main = warp < .5 ? line : cut < .5 ? room : studio;
  if (wipe && main !== line) { mode = 3; t = wipe.e; u.uDir.value = wipe.dir; shoot(main, rtA, wipe.from, dt); shoot(main, rtB, wipe.to, dt); }
  else if (warp > 0 && warp < 1) { mode = 1; t = warp; shoot(line, rtA, picked, dt); shoot(room, rtB, picked, dt); }
  else if (cut > 0 && cut < 1) { mode = 2; t = smooth(cut); shoot(room, rtA, picked, dt); shoot(studio, rtB, picked, dt); }
  else shoot(main, rtA, picked, dt);
  u.uMode.value = mode; u.uT.value = t; u.uTime.value = time; renderer.setRenderTarget(null); renderer.render(quad, quadCam);
}

const inPanel = { line: () => p > -.4 && p < .72, room: () => p > 1.12 && p < 1.95, name: () => p > 4.95 && p < 5.8, final: () => p > T.final - .12 };
function ui() {
  panels.forEach(el => {
    const on = inPanel[el.dataset.panel](); if (el.classList.contains('is-in') === on) return;
    el.classList.toggle('is-in', on); el.inert = !on; if (!on && el.contains(document.activeElement)) document.activeElement.blur();
  });
  const inside = p > 1.1; section.classList.toggle('is-inside', inside); section.querySelector('[data-swatches]').inert = !inside;
}
// стык с блоком «Что внутри»: низ прошлого блока растворяется, верх этого проявляется из того же тона
let veiled = '';
function veil() {
  const v = `${clamp((p + 1) / .4).toFixed(3)} ${(1 - span(p, -.35, .12)).toFixed(3)}`; if (v === veiled) return; veiled = v;
  const [a, b] = v.split(' '); section.style.setProperty('--veil', a); section.style.setProperty('--seam', b);
}
let last = performance.now(), covered = null;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (scrollY < top - H - 50 || scrollY > top + section.offsetHeight - H) { p = pT; return; }   // не виден: ещё ниже окна или уже закрыт характеристиками
  time += reduce ? 0 : dt;
  p += (pT - p) * (reduce ? 1 : 1 - Math.exp(-dt * 8)); spin += (spinT - spin) * (1 - Math.exp(-dt * 7));
  mouse.cx += (mouse.x - mouse.cx) * (1 - Math.exp(-dt * 3)); mouse.cy += (mouse.y - mouse.cy) * (1 - Math.exp(-dt * 3));
  if (wipe) { wipe.t += dt / (reduce ? .01 : .95); wipe.e = smooth(clamp(wipe.t)); if (wipe.t >= 1) wipe = null; }
  if (!chosen) choose(tour(p), 0, true);
  shafts.forEach(m => { m.uniforms.uTime.value = time; });
  veil(); ui(); if (renderer) render(dt);
}

/* ---------- Действия ---------- */
const out = { name: section.querySelectorAll('[data-color-name]'), count: section.querySelector('[data-count]'), sum: section.querySelector('[data-summary]') };
const cartBtn = section.querySelector('[data-add]');
// экран заказа внизу страницы показывает ту же пару
function announce() {
  window.vantaPick = { chosen, key: PRODUCTS[picked].key, color: PRODUCTS[picked].name, engraving: name };
  document.dispatchEvent(new CustomEvent('vanta:pick', { detail: window.vantaPick }));
}
function markCart() {
  const own = (window.vantaCart ? window.vantaCart() : []).some(i => i.key === PRODUCTS[picked].key && i.name === name);
  cartBtn.textContent = own ? 'В корзине' : 'В корзину'; cartBtn.classList.toggle('is-done', own);
}
function describe() {
  const n = PRODUCTS[picked].name;
  out.name.forEach(el => { el.textContent = n; }); out.count.textContent = `${picked + 1} / ${PRODUCTS.length}`;
  out.sum.textContent = name ? `С гравировкой «${name}»` : 'Без гравировки';
  swatches.forEach((b, i) => b.setAttribute('aria-pressed', i === picked)); markCart();
  announce();
}
function choose(i, dir, auto) {
  if (!auto) chosen = true;
  i = wrap(i); if (i === picked) { if (!auto) announce(); return; }
  if (renderer && p > .9) wipe = { from: picked, to: i, dir: dir || Math.sign(i - picked), t: 0, e: 0 };
  picked = i; describe();
}
function setName(v) { name = v; if (v) chosen = true; if (engraving) engraving.draw(v); if (studio) studio.drawRows(v || 'Vanta One'); describe(); }
let glide = 0;
function goTo(u, ms) {
  const from = scrollY, to = top + u * H, t0 = performance.now(), id = ++glide; if (reduce) { scrollTo(0, to); return; }
  const step = now => { if (id !== glide) return; const k = clamp((now - t0) / ms); scrollTo({ top: lerp(from, to, smooth(k)), behavior: 'instant' }); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
for (const e of ['wheel', 'touchstart', 'keydown']) addEventListener(e, () => { glide++; }, { passive: true, capture: true });
picks.forEach((b, i) => {
  const on = () => { hovered = i; }, off = () => { if (hovered === i) hovered = -1; };
  b.addEventListener('pointerenter', on); b.addEventListener('pointerleave', off); b.addEventListener('focus', () => { if (b.matches(':focus-visible')) on(); }); b.addEventListener('blur', off);
  b.addEventListener('click', () => { chosen = true; picked = i; describe(); goTo(1.5, 1700); });
});
swatches.forEach((b, i) => b.addEventListener('click', () => choose(i)));
section.querySelector('[data-prev]').addEventListener('click', () => choose(picked - 1, -1));
section.querySelector('[data-next]').addEventListener('click', () => choose(picked + 1, 1));
nameInput.addEventListener('input', () => { const v = nameInput.value.replace(/[^\p{L}\p{N} .&'’-]/gu, ''); if (v !== nameInput.value) nameInput.value = v; setName(v.trim()); });
section.querySelector('[data-name-form]').addEventListener('submit', e => { e.preventDefault(); nameInput.blur(); setTimeout(() => goTo(T.end, 1300)); });
cartBtn.addEventListener('click', () => { chosen = true; announce(); document.dispatchEvent(new CustomEvent('vanta:add', { detail: window.vantaPick })); });
document.addEventListener('vanta:cart', markCart);

// перетаскивание: наушники чуть поворачиваются за рукой, дальше порога меняется цвет
let drag = null;
stage.addEventListener('pointerdown', e => { if (p < 1.1 || e.button || e.target.closest('button, input, form')) return; drag = e.clientX; stage.setPointerCapture(e.pointerId); stage.classList.add('is-drag'); });
stage.addEventListener('pointermove', e => { if (drag !== null) spinT = clamp((e.clientX - drag) / W * 2.4, -1, 1); });
const drop = e => { if (drag === null) return; const dx = e.clientX - drag; drag = null; spinT = 0; stage.classList.remove('is-drag'); if (e.type === 'pointerup' && Math.abs(dx) > W * .08) choose(picked - Math.sign(dx), -Math.sign(dx)); };
stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);

async function start() {
  try {
    await init(); measure();
    // прогреваем все три сцены заранее, чтобы на прокрутке не было рывков
    for (const s of [line, room, studio]) { await pause(); shoot(s, rtA, picked, 0); }
    p = pT; render(0);
  } catch (err) { console.warn('3D недоступно', err); renderer = null; section.classList.add('no-gl'); measure(); }
  p = pT; describe(); requestAnimationFrame(frame);
}
addEventListener('scroll', read, { passive: true });
// панель браузера на телефоне прячется при прокрутке: высота меняется, пересчёт не нужен
let seenW = innerWidth;
addEventListener('resize', () => { if (matchMedia('(pointer: coarse)').matches && innerWidth === seenW) return; seenW = innerWidth; measure(); });
if (!reduce && matchMedia('(pointer: fine)').matches) addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
inTurn(() => Promise.all([document.fonts?.load('500 40px Onest', 'Аня'), document.fonts?.load('500 40px Onest', 'Vanta')]).catch(() => {}).then(start));
