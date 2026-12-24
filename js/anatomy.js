// 04. «Что внутри»: наушники поворачиваются, оголовье уезжает, чаша раскладывается в ряд.
import * as THREE from './vendor/three.module.min.js';
import { createHeadphones, studioEnvironment, surface, dome, canvasTexture, CUP, inTurn } from './headphones.js?v=13';

const section = document.querySelector('[data-anatomy]');
const canvas = section.querySelector('[data-anatomy-gl]');
const labels = [...section.querySelectorAll('[data-part]')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PI = Math.PI, { RY, RZ, TILT } = CUP;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * t * (t * (6 * t - 15) + 10);
const span = (p, a, b) => smooth(clamp((p - a) / (b - a)));

/* ---------- Детали ----------
   Ось чаши — X: наружу плюс, к уху минус. */
const std = o => new THREE.MeshStandardMaterial(o);
const mat = {
  plastic: std({ color: '#26262a', roughness: .55, metalness: .15 }),
  black: std({ color: '#121214', roughness: .45, metalness: .3 }),
  steel: std({ color: '#c9c8c4', roughness: .25, metalness: 1 }),
  dark: std({ color: '#55555a', roughness: .35, metalness: 1 }),
  gold: std({ color: '#d9a94a', roughness: .3, metalness: 1 }),
  copper: std({ color: '#c77643', roughness: .35, metalness: 1 }),
  foil: std({ color: '#b9babd', roughness: .38, metalness: .95 }),
  cone: std({ color: '#2c2c31', roughness: .5, metalness: .25 }),
  dome: std({ color: '#a9a8a6', roughness: .28, metalness: 1 })
};
const mesh = (parent, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };
const box = (p, m, x, y, z, sx, sy, sz) => mesh(p, new THREE.BoxGeometry(sx, sy, sz), m, x, y, z);
// тело вращения вокруг оси X: точки [x, радиус]
const lathe = (pts, seg = 96) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(p[1], .0001), p[0])), seg).rotateZ(-PI / 2);
const turned = (p, m, pts) => { const o = mesh(p, lathe(pts), m); o.material = m.clone(); o.material.side = THREE.DoubleSide; return o; };
function rounded(w, h, r, depth, bevel = .004) {             // пластина в плоскости YZ
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 16 }).translate(0, 0, -depth / 2).rotateY(PI / 2);
}
const LID = .42;                                             // какая доля купола снимается крышкой
const lidR = Math.pow(Math.sin(LID * PI / 2), .8);

function buildLid(shellMat) {
  const g = new THREE.Group();
  mesh(g, dome(0, LID), shellMat);
  const inner = mesh(g, dome(0, LID, .955), mat.plastic.clone()); inner.material.side = THREE.DoubleSide;
  const edge = CUP.D * Math.cos(LID * PI / 2);
  mesh(g, surface((u, v, o) => { const t = v * PI * 2, k = lidR * (1 - u * .07); o.set(edge - .001 - Math.sin(u * PI) * .004, RY * k * Math.sin(t), RZ * k * Math.cos(t) * (1 + .05 * k * Math.sin(t))); }, 6, 96), mat.steel);
  for (let i = 0; i < 6; i++) {                              // магниты
    const t = i / 6 * PI * 2 + .5, m = mesh(g, lathe([[-.006, 0], [-.006, .013], [.006, .013]], 32), mat.steel, edge + .002, RY * lidR * .78 * Math.sin(t), RZ * lidR * .78 * Math.cos(t));
    m.material = m.material.clone(); m.material.side = THREE.DoubleSide;
  }
  return g;
}
function buildLiner() {                                      // внутренность корпуса
  const g = new THREE.Group();
  mesh(g, dome(LID, .985, .94), mat.plastic.clone()).material.side = THREE.DoubleSide;
  mesh(g, surface((u, v, o) => { const t = v * PI * 2, k = 1 - u * .09; o.set(.003 - Math.sin(u * PI) * .006, RY * k * Math.sin(t), RZ * k * Math.cos(t) * (1 + .05 * k * Math.sin(t))); }, 8, 128), mat.dark);
  for (let i = 0; i < 8; i++) {
    const t = i / 8 * PI * 2 + .39, y = RY * .8 * Math.sin(t), z = RZ * .78 * Math.cos(t);
    turned(g, mat.black, [[.07, .015], [.012, .013], [.012, .006]]).position.set(0, y, z);
    turned(g, mat.steel, [[.014, 0], [.014, .0065]]).position.set(0, y, z);
  }
  return g;
}
function buildBattery() {
  const g = new THREE.Group();
  mesh(g, rounded(.13, .3, .014, .036, .007), mat.foil);
  const label = canvasTexture(260, 600, (c, w, h) => {
    c.fillStyle = '#17181a'; c.fillRect(0, 0, w, h); c.translate(w, 0); c.scale(-1, 1);   // левая чаша зеркальная
    c.fillStyle = '#f2f1ee'; c.font = '500 44px Onest, Arial'; c.fillText('Vanta®', 26, 70);
    c.font = '500 72px Onest, Arial'; c.fillText('900', 24, 330); c.font = '500 34px Onest, Arial'; c.fillText('мА·ч', 26, 378);
    c.fillStyle = '#6ef2d0'; c.fillRect(26, 430, 60, 5);
    c.fillStyle = '#9a9a9e'; c.font = '500 24px Onest, Arial'; c.fillText('Li-ion  3,7 В', 26, 480); c.fillText('60 часов', 26, 514);
  }, [1, 1], true);
  const plane = new THREE.PlaneGeometry(.106, .245).rotateY(-PI / 2);
  const l = mesh(g, plane, std({ map: label, roughness: .5, metalness: .1, side: THREE.DoubleSide }), -.0262, -.012, 0);
  l.name = 'label';
  box(g, mat.gold, 0, .158, 0, .03, .014, .1);
  for (const z of [-.028, 0, .028]) box(g, mat.steel, 0, .168, z, .012, .012, .012);
  return g;
}
function buildBoard() {
  const g = new THREE.Group(); let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const W = .2, H = .36;
  mesh(g, rounded(W, H, .06, .006, .001), std({ color: '#0c2b24', roughness: .5, metalness: .2 }));
  const tex = canvasTexture(512, 920, (c, w, h) => {
    c.fillStyle = '#0f3a30'; c.fillRect(0, 0, w, h); c.lineWidth = 3;
    for (let i = 0; i < 150; i++) {
      c.strokeStyle = rnd() > .3 ? '#1d5c4c' : '#2a7a65'; let x = rnd() * w, y = rnd() * h; c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 3; k++) { const d = 20 + rnd() * 90, a = Math.round(rnd() * 8) * PI / 4; x += Math.cos(a) * d; y += Math.sin(a) * d; c.lineTo(x, y); }
      c.stroke(); c.fillStyle = '#d6ab55'; c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill();
    }
  }, [1, 1], true);
  const face = new THREE.ShapeGeometry((() => { const s = new THREE.Shape(), r = .058, x = -W / 2, y = -H / 2; s.moveTo(x + r, y); s.lineTo(-x - r, y); s.quadraticCurveTo(-x, y, -x, y + r); s.lineTo(-x, -y - r); s.quadraticCurveTo(-x, -y, -x - r, -y); s.lineTo(x + r, -y); s.quadraticCurveTo(x, -y, x, -y - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; })(), 12);
  const uv = face.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / W + .5, uv.getY(i) / H + .5);
  mesh(g, face.rotateY(-PI / 2), std({ map: tex, roughness: .42, metalness: .25, side: THREE.DoubleSide }), -.0048, 0, 0);
  const X = -.009, chip = (y, z, h, w, d = .012) => { box(g, mat.black, X, y, z, d, h, w); const n = Math.round(h / .009); for (let i = 0; i < n; i++) for (const s of [-1, 1]) box(g, mat.steel, -.0065, y - h / 2 + (i + .5) * h / n, z + s * (w / 2 + .003), .003, .0035, .007); };
  chip(.045, .012, .078, .078); chip(-.065, -.03, .05, .05); chip(.125, -.02, .034, .05, .009); chip(-.125, .022, .03, .042, .009);
  box(g, mat.steel, -.014, -.066, .048, .02, .038, .034);                             // экран радиомодуля
  box(g, mat.steel, -.012, -.178, 0, .018, .026, .046);                               // разъём
  box(g, mat.gold, -.007, .163, 0, .004, .01, .06);
  const parts = [[mat.gold, 34], [mat.dark, 34], [std({ color: '#8c6a4c', roughness: .6 }), 40]], d = new THREE.Object3D();
  for (const [m, n] of parts) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(.006, .0085, .0048), m, n);
    for (let i = 0; i < n; i++) { const a = rnd() * PI * 2, q = .72 + rnd() * .18; d.position.set(-.008, Math.sin(a) * H / 2 * q, Math.cos(a) * W / 2 * q * .96); d.rotation.x = rnd() > .5 ? PI / 2 : 0; d.updateMatrix(); im.setMatrixAt(i, d.matrix); }
    g.add(im);
  }
  return g;
}
function buildDriver(R, big) {                               // мембрана смотрит к уху, в минус X
  const g = new THREE.Group(), k = R / .135;
  turned(g, mat.black, [[.05 * k, R * .62], [.012 * k, R * .97], [-.012 * k, R], [-.02 * k, R * .985], [-.02 * k, R * .9], [-.006 * k, R * .88]]);
  turned(g, mat.dark, [[-.0205 * k, R * .975], [-.0225 * k, R * .955], [-.0205 * k, R * .935]]);
  turned(g, mat.steel, [[.05 * k, 0], [.05 * k, R * .6], [.082 * k, R * .6], [.086 * k, R * .57], [.086 * k, 0]]);
  turned(g, mat.copper, [[.044 * k, R * .5], [.03 * k, R * .5], [.03 * k, R * .42]]);
  const ribs = big ? 44 : 30, cone = mesh(g, surface((u, v, o) => {                   // мембрана с рёбрами
    const t = v * PI * 2, r = R * lerp(.33, .9, u), w = Math.sin(u * PI);
    o.set((.014 - u * .024 - Math.sin(u * PI) * .012 + Math.sin(t * ribs + u * 5) * .0028 * w) * k, r * Math.sin(t), r * Math.cos(t));
  }, 28, 528), big ? mat.cone.clone() : mat.dome.clone()); cone.material.side = THREE.DoubleSide;
  turned(g, big ? mat.dome : mat.copper, [[.013 * k, R * .36], [.004 * k, R * .345], [-.006 * k, R * .29], [-.014 * k, R * .19], [-.018 * k, R * .08], [-.0185 * k, 0]]);
  for (let i = 0, n = big ? 6 : 3; i < n; i++) {
    const t = i / n * PI * 2 + .5, q = R * (big ? .94 : 1.06), y = q * Math.sin(t), z = q * Math.cos(t);
    if (!big) turned(g, mat.black, [[.012, 0], [.012, .016], [-.01, .016], [-.01, 0]]).position.set(0, y, z);
    turned(g, mat.steel, [[-.012, 0], [-.012, .006], [0, .006]]).position.set(big ? -.012 : 0, y, z);
  }
  return g;
}
function buildGrille() {
  const g = new THREE.Group(), a = .215, b = .145;
  const holes = canvasTexture(64, 64, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#000'; for (const [x, y] of [[16, 16], [48, 48]]) { c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill(); } }, [1, 1]);
  mesh(g, surface((u, v, o) => { const t = v * PI * 2; o.set(-.016 * (1 - u * u), a * u * Math.sin(t), b * u * Math.cos(t)); }, 20, 96, (u, v, p) => [p.z * 62, p.y * 62]),
    std({ color: '#77777c', roughness: .4, metalness: .9, alphaMap: holes, alphaTest: .5, side: THREE.DoubleSide }));
  mesh(g, surface((u, v, o) => { const t = u * PI * 2, q = v * PI * 2; o.set(Math.sin(q) * .009, (a + Math.cos(q) * .008) * Math.sin(t), (b + Math.cos(q) * .008) * Math.cos(t)); }, 128, 16), mat.dark);
  return g;
}

/* ---------- Сборка ----------
   from — где деталь лежит в собранной чаше, to — куда уезжает по оси (плюс — к уху), at — окно анимации */
const PLAN = {
  lid:     { to: -.36, at: [.42, .74], y: RY * lidR, x: .12 },
  shell:   { to: 0,    at: [0, 1],     y: RY },
  battery: { from: .075, to: .33, at: [.5, .86],  y: .165 },
  board:   { from: .05,  to: .58, at: [.46, .83],  y: .18 },
  d50:     { from: .02,  to: .87, at: [.42, .8], y: .135 },
  d30:     { from: .02,  to: 1.1, at: [.38, .78], y: .083 },
  grille:  { from: -.03, to: 1.27, at: [.35, .76], y: .215, yaw: .2 },
  cushion: { to: 1.48, at: [.32, .74], y: RY, x: -.08, yaw: .5 }
};
const MID = .71;                                             // середина ряда
let renderer, scene, camera, holder, model, rest, parts = {}, anchors = {};

function init() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene(); scene.environment = studioEnvironment(renderer);
  const rim = new THREE.DirectionalLight('#dfeaff', 1.6); rim.position.set(3, 2, 1.5); scene.add(rim);
  camera = new THREE.PerspectiveCamera(24, 1, .05, 40); camera.position.z = 5;
  model = createHeadphones('steel');
  holder = new THREE.Group(); holder.rotation.order = 'YXZ'; holder.add(model); scene.add(holder);

  const side = model.getObjectByName('left'), cup = side.getObjectByName('cup');
  rest = new THREE.Group(); model.add(rest);
  for (const o of [...model.children]) if (o !== side && o !== rest) rest.add(o);
  const sleeves = new THREE.Group(); sleeves.scale.x = -1; rest.add(sleeves);
  for (const o of [...side.children]) if (o.name === 'sleeve') sleeves.add(o);

  const shell = cup.getObjectByName('shell');
  shell.geometry = dome(LID, 1);
  cup.getObjectByName('mesh').visible = false;
  cup.add(buildLiner());
  const put = (name, obj) => { const g = new THREE.Group(); g.add(obj); cup.add(g); parts[name] = g; };
  put('lid', buildLid(shell.material)); put('cushion', cup.getObjectByName('cushion'));
  put('battery', buildBattery()); put('board', buildBoard()); put('d50', buildDriver(.135, true)); put('d30', buildDriver(.083, false)); put('grille', buildGrille());
  parts.shell = cup;
  labels.forEach(el => {
    const a = new THREE.Object3D(), p = PLAN[el.dataset.part];
    a.position.x = p.x ?? 0; a.position.y = p.y * (el.dataset.side === 'top' ? .97 : -.97); parts[el.dataset.part].add(a); anchors[el.dataset.part] = a;
  });
}

/* ---------- Прокрутка ---------- */
let W = 1, H = 1, top = 0, range = 1, enterT = 0, pT = 0, p = 0, enter = 0, tall = false, rem = 10;
function read() { enterT = clamp((scrollY - top + H) / H); pT = clamp((scrollY - top) / range); }
function measure() {
  W = section.clientWidth; H = canvas.parentElement.clientHeight; tall = W < 900 || H > W; rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  top = section.getBoundingClientRect().top + scrollY; range = section.offsetHeight - 2 * H;   // последний экран стоит под наплывом цветов
  if (tall) measureRoom();
  if (renderer) { renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }
  read();
}
// на телефоне детали встают между вводной строкой и списком
const lead = section.querySelector('.anatomy__lead'), list = section.querySelector('.anatomy__parts');
let room = { y: .5, h: .5 };
function measureRoom() { const a = lead.offsetTop + lead.offsetHeight, b = list.offsetTop; room = { y: (a + b) / 2 / H, h: (b - a) / H }; }
const mouse = { x: 0, y: 0, cx: 0, cy: 0 }, v = new THREE.Vector3();
const centre = new THREE.Vector3(-CUP.X, CUP.Y, 0), axis = new THREE.Vector3(Math.cos(TILT), -Math.sin(TILT), 0);

function render() {
  const vh = 2 * camera.position.z * Math.tan(camera.fov * PI / 360), vw = vh * camera.aspect;
  const turn = span(p, .04, .66), open = span(p, .32, .74), e = 1 - enter;
  holder.rotation.set(lerp(.06, .1, turn) + mouse.cy * .04, lerp(1.05, -.6, turn) + mouse.cx * .07 + e * .7, lerp(0, TILT, span(p, .06, .45)) - (tall ? .86 * open : 0));   // на телефоне ряд ложится по диагонали: так детали крупнее
  holder.position.set(0, (.5 - (tall ? lerp(room.y, room.y + .015, turn) : lerp(.57, .6, turn))) * vh - e * .2 * vh, 0);
  holder.scale.setScalar(lerp((tall ? Math.min(.4, room.h * .92) : .62) * vh, tall ? Math.min(room.h * vh / 1.98, .6 * vw) : Math.min(.655 * vh, .41 * vw), turn));
  v.copy(centre).multiplyScalar(span(p, .06, .45)).addScaledVector(axis, MID * open);
  model.position.copy(v).negate();
  const lift = span(p, .1, .5); rest.position.y = lift * 2.4; rest.visible = lift < .999;
  for (const k in PLAN) {
    if (k === 'shell') continue;
    const d = PLAN[k], t = span(p, d.at[0], d.at[1]);
    parts[k].position.x = lerp(d.from ?? 0, -d.to, t);
    if (d.yaw) parts[k].rotation.y = d.yaw * t;
    if (d.from !== undefined) parts[k].visible = t > .0005;
  }
  renderer.toneMappingExposure = lerp(.95, 1.1, turn);
  renderer.render(scene, camera);
  if (tall) { labels.forEach(el => { el.style.transform = ''; }); return; }
  const up = 27.5 * rem, down = H - 13.5 * rem;
  labels.forEach(el => {
    anchors[el.dataset.part].getWorldPosition(v).project(camera);
    const x = (v.x * .5 + .5) * W, y = (.5 - v.y * .5) * H, isTop = el.dataset.side === 'top', row = isTop ? up : down;
    el.style.transform = `translate3d(${x.toFixed(1)}px,${row.toFixed(1)}px,0)`;
    el.style.setProperty('--len', Math.max(0, isTop ? y - row : row + 4.4 * rem - y).toFixed(1) + 'px');
  });
}
const showAt = k => k === 'shell' ? .5 : lerp(PLAN[k].at[0], PLAN[k].at[1], .8);
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  const covered = scrollY >= top + range + H; section.style.visibility = covered ? 'hidden' : '';
  if (scrollY < top - H - 50 || covered) { p = pT; enter = enterT; return; }
  const k = reduce ? 1 : 1 - Math.exp(-dt * 8);
  p += (pT - p) * k; enter += (enterT - enter) * k;
  mouse.cx += (mouse.x - mouse.cx) * (1 - Math.exp(-dt * 4)); mouse.cy += (mouse.y - mouse.cy) * (1 - Math.exp(-dt * 4));
  section.classList.toggle('is-in', enter > .6);
  labels.forEach(el => el.classList.toggle('is-on', p > showAt(el.dataset.part)));
  if (renderer) render();
}
function start() {
  try { init(); measure(); render(); }
  catch (err) { console.warn('3D недоступно', err); renderer = null; section.classList.add('no-gl'); measure(); }
  p = pT; enter = enterT;
  requestAnimationFrame(frame);
}
addEventListener('scroll', read, { passive: true });
// панель браузера на телефоне прячется при прокрутке: высота меняется, пересчёт не нужен
let seenW = innerWidth;
addEventListener('resize', () => { if (matchMedia('(pointer: coarse)').matches && innerWidth === seenW) return; seenW = innerWidth; measure(); });
if (!reduce && matchMedia('(pointer: fine)').matches) addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
// тяжёлую подготовку делаем, когда страница уже загрузилась
inTurn(start);
