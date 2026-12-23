// 3D-модель наушников Vanta One. Строится кодом по фотографиям с шести ракурсов.
// Высота модели около 1, перед (где металлическая лента) смотрит на +Z.
import * as THREE from './vendor/three.module.min.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sgnPow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

// Поверхность по функции (u, v) -> точка. Нормали считаются аналитически, без швов.
// Очередь тяжёлой подготовки: блоки собираются по одному, между шагами браузер успевает показать кадр.
export const pause = () => new Promise(r => setTimeout(r, 24));
let queue = window.vantaShown ?? Promise.resolve();
export const inTurn = fn => (queue = queue.then(pause).then(fn));

let detail = 1;                                             // плотность сетки: для отражений и общего плана хватает меньшей
export function surface(fn, nu, nv, uvFn) {
  nu = Math.max(1, Math.round(nu * detail)); nv = Math.max(1, Math.round(nv * detail));
  const pos = [], nor = [], uv = [], idx = [];
  const p = V(), a = V(), b = V(), c = V(), d = V(), e = 1e-3;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = j / nv;
    fn(u, v, p); pos.push(p.x, p.y, p.z);
    const uu = Math.min(1 - 2 * e, Math.max(2 * e, u));
    fn(uu + e, v, a); fn(uu - e, v, b); fn(uu, v + e, c); fn(uu, v - e, d);
    a.sub(b); c.sub(d); a.cross(c).normalize(); nor.push(a.x, a.y, a.z);
    const t = uvFn ? uvFn(u, v, p) : [u, v]; uv.push(t[0], t[1]);
  }
  const w = nv + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const k = i * w + j; idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
  }
  let vol = 0;
  for (let i = 0; i < idx.length; i += 3) {
    a.fromArray(pos, idx[i] * 3); b.fromArray(pos, idx[i + 1] * 3); c.fromArray(pos, idx[i + 2] * 3);
    vol += a.dot(b.cross(c));
  }
  if (vol < 0) {
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
    for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Лента вдоль кривой: keys = [{p, n, w, t}] — точка, внешняя нормаль, ширина, толщина.
function ribbon(keys, nu, round, uvK) {
  const P = new THREE.CatmullRomCurve3(keys.map(k => k.p), false, 'catmullrom', .5);
  const N = new THREE.CatmullRomCurve3(keys.map(k => k.n), false, 'catmullrom', .5);
  const S = new THREE.CatmullRomCurve3(keys.map(k => V(k.w, k.t, 0)), false, 'catmullrom', .5);
  const T = V(), n = V(), s = V(), side = V(), q = V();
  return surface((u, v, out) => {
    u = Math.min(1, Math.max(0, u));
    P.getPoint(u, q); P.getTangent(u, T); N.getPoint(u, n); S.getPoint(u, s);
    side.crossVectors(T, n).normalize(); n.crossVectors(side, T).normalize();
    const a = v * Math.PI * 2;
    const x = sgnPow(Math.cos(a), round) * Math.max(s.x, .0005) / 2, y = sgnPow(Math.sin(a), round) * Math.max(s.y, .0005) / 2;
    out.copy(q).addScaledVector(side, x).addScaledVector(n, y);
  }, nu, 48, (u, v) => [v * uvK[0], u * uvK[1]]);
}

export function canvasTexture(w, h, draw, repeat, color = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 8;
  return t;
}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const brushed = () => canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    const L = 90 + rnd() * 400, x = rnd() * w, y = rnd() * h, c = rnd() > .5 ? 255 : 0;
    g.fillStyle = `rgba(${c},${c},${c},${.02 + rnd() * .06})`;
    g.fillRect(x, y, L, 1); g.fillRect(x - w, y, L, 1);
  }
}, [1, 1]);

const leather = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * w, y = rnd() * h, r = 1 + rnd() * 3.2, c = rnd() > .5 ? 190 : 60;
    g.fillStyle = `rgba(${c},${c},${c},.16)`;
    for (const dx of [0, -w, w]) for (const dy of [0, -h, h]) { g.beginPath(); g.ellipse(x + dx, y + dy, r * 1.6, r, rnd() * 3, 0, 7); g.fill(); }
  }
}, [1, 1]);

// Размеры и положение чаши; купол нужен и для разлёта деталей.
export const CUP = { RY: .262, RZ: .184, D: .15, TILT: -.34, X: .262, Y: -.245 };
export const dome = (from = 0, to = 1, k = 1) => surface((u, v, o) => {
  const a = lerp(from, to, u) * Math.PI / 2, t = v * Math.PI * 2, r = Math.pow(Math.sin(a), 2 / 2.5);
  o.set(CUP.D * k * Math.cos(a), CUP.RY * k * r * Math.sin(t), CUP.RZ * k * r * Math.cos(t) * (1 + .05 * r * Math.sin(t)));
}, 72, 128, (u, v, p) => [p.z * 1.7, p.y * 1.7]);
const lerp = (a, b, t) => a + (b - a) * t;

export const FINISHES = {
  steel:    { metal: '#bdbcb8', chrome: '#d9d8d5', soft: '#1b1b1d' },
  ice:      { metal: '#f3f3f0', chrome: '#f4f3f0', soft: '#d2d1cc', metalness: .12, roughness: .46 },
  obsidian: { metal: '#2b2b2e', chrome: '#4a4a4e', soft: '#111113' }
};

// Перекраска: материалы находим по имени, поэтому работает и для копий модели.
export function applyFinish(root, name) {
  const k = FINISHES[name]; if (!k) return;
  root.traverse(o => {
    const m = o.material; if (!m || !k[m.name]) return;
    m.color.set(k[m.name]);
    if (m.name === 'metal') { m.metalness = k.metalness ?? 1; m.roughness = k.roughness ?? .4; }
  });
}

export function createHeadphones(finish = 'steel', quality = 1) {
  detail = quality;
  const f = FINISHES[finish], br = brushed(), lt = leather();
  const metal = new THREE.MeshPhysicalMaterial({ color: f.metal, metalness: 1, roughness: .4, map: br, bumpMap: br, bumpScale: .16 });
  const chrome = new THREE.MeshStandardMaterial({ color: f.chrome, metalness: 1, roughness: .13 });
  const soft = new THREE.MeshPhysicalMaterial({ color: f.soft, metalness: 0, roughness: .58, bumpMap: lt, bumpScale: .5, sheen: .35, sheenRoughness: .5, sheenColor: new THREE.Color('#77777c') });
  const dark = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: .95 });
  metal.name = 'metal'; chrome.name = 'chrome'; soft.name = 'soft';

  const root = new THREE.Group();
  const add = (parent, g, m) => { const x = new THREE.Mesh(g, m); parent.add(x); return x; };

  /* ---- оголовье ---- */
  const A = .405, B = .412, CY = .088;
  const arc = (phi, off) => {
    const c = Math.cos(phi), s = Math.sin(phi), k = 2 / 2.12;
    const n = V(c / A, s / B, 0).normalize();
    return { p: V(A * sgnPow(c, k), CY + B * Math.pow(Math.max(s, 0), k), 0).addScaledVector(n, off), n };
  };
  const steps = (a, b, n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(a + (b - a) * i / n, i / n));
  add(root, ribbon(steps(.001, Math.PI - .001, 40, phi => ({ ...arc(phi, 0), w: .146, t: .015 })), 160, .28, [1.2, 5]), metal);
  add(root, ribbon(steps(.2, Math.PI - .2, 40, (phi, k) => {
    const end = Math.pow(Math.min(1, Math.min(k, 1 - k) / .12), .42);
    const t = (.05 + .022 * Math.sin(phi)) * Math.max(end, .02);
    return { ...arc(phi, -.006 - t / 2), w: .14 * (.9 + .1 * end), t };
  }), 160, .62, [3, 12]), soft);

  /* ---- одна сторона, вторая получается зеркально ---- */
  const side = new THREE.Group();
  const { RY, RZ, D, TILT } = CUP;
  const M = new THREE.Matrix4().makeRotationZ(TILT).setPosition(CUP.X, CUP.Y, 0);
  const cup = new THREE.Group(); cup.name = 'cup'; cup.applyMatrix4(M); side.add(cup);

  add(cup, dome(), metal).name = 'shell';
  add(cup, surface((u, v, o) => {                        // тёмный зазор между чашей и амбушюрой
    const t = v * Math.PI * 2; o.set(.002 - u * .02, (RY - .006) * Math.sin(t), (RZ - .006) * Math.cos(t));
  }, 1, 96), dark);
  add(cup, surface((u, v, o) => {
    const t = u * Math.PI * 2, a = v * Math.PI * 2, k = 2 / 2.35;
    const r = sgnPow(Math.cos(a), k) * .068, x = sgnPow(Math.sin(a), k) * .078;
    o.set(-.081 + x, (RY - .056 + r) * Math.sin(t), (RZ + .010 - .062 + r) * Math.cos(t));
  }, 128, 48, (u, v) => [u * 9, v * 3]), soft).name = 'cushion';
  add(cup, surface((u, v, o) => {                        // тканевая сетка внутри
    const t = v * Math.PI * 2; o.set(-.04 - .012 * (1 - u * u), .17 * u * Math.sin(t), .1 * u * Math.cos(t));
  }, 8, 64), dark.clone());
  const grid = cup.children[cup.children.length - 1]; grid.name = 'mesh'; grid.material.side = THREE.DoubleSide;

  /* держатель: муфта, стойка и полированная лента вокруг чаши */
  const up = (y, w, t) => ({ p: V(A + .001, y, 0), n: V(1, 0, 0), w, t });
  add(side, ribbon([up(.1, .13, .024), up(.07, .129, .024), up(.045, .127, .024)], 12, .3, [1, 1]), metal).name = 'sleeve';
  add(side, ribbon([up(.0725, .1312, .0252), up(.0715, .1312, .0252), up(.0705, .1312, .0252)], 3, .3, [1, 1]), dark).name = 'sleeve';
  const onCup = (z, y, w, t, lift) => {
    const r = Math.min(.999, Math.hypot(y / RY, z / RZ));
    const c = Math.sqrt(1 - Math.pow(r, 2.5));
    const n = V(.35 + c * .9, y / RY * .8 * r, z / RZ * .95 * r).normalize();
    const p = V(D * c, y, z).addScaledVector(n, lift);
    return { p: p.applyMatrix4(M), n: n.transformDirection(M), w, t };
  };
  add(side, ribbon([
    up(.052, .122, .02), { ...up(.02, .116, .02) }, { p: V(.409, -.012, .012), n: V(1, .12, .1), w: .098, t: .019 },
    onCup(.07, .212, .07, .018, .006), onCup(.122, .168, .05, .016, .004), onCup(.158, .108, .036, .014, .001),
    onCup(.177, .035, .026, .012, -.003), onCup(.183, -.05, .013, .008, -.006), onCup(.183, -.1, .001, .002, -.008)
  ], 90, .5, [1, 1]), chrome);
  add(side, ribbon([
    onCup(.112, .158, .002, .003, .006), onCup(.133, .134, .017, .012, .009), onCup(.157, .08, .031, .017, .009),
    onCup(.168, .005, .036, .018, .007), onCup(.161, -.075, .034, .017, .006), onCup(.133, -.155, .027, .014, .005),
    onCup(.084, -.216, .016, .009, .004), onCup(.01, -.252, .002, .003, .002)
  ], 110, .62, [1, 1]), chrome);

  root.add(side);
  const mirror = side.clone(); mirror.name = 'left'; mirror.scale.x = -1; root.add(mirror);

  applyFinish(root, finish); detail = 1;
  return root;
}

// Студийный свет: софтбоксы, которые красиво ложатся на металл.
export function studioEnvironment(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x2c2c2f);
  const box = (x, y, z, w, h, power, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(0, 7, 1, 10, 7, 4.2);
  box(-7, .5, 2.5, 5, 9, 4.2);
  box(7, .5, 1.5, 3.6, 9, 3.6, 0xf3f6ff);
  box(1, .5, 8, 6, 5, 1.1);
  box(-3, 1, -7, 3, 7, 4);
  box(5, 2, -6, 2, 7, 4);
  box(0, -6, 2, 9, 5, .5);
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, .025).texture; p.dispose();
  return t;
}
