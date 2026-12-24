// 02. Скролл-сцена: чёрный блок наплывает на первый экран, внутри вращается 3D-модель.
import * as THREE from './vendor/three.module.min.js';
import { createHeadphones, studioEnvironment, inTurn } from './headphones.js?v=12';

const section = document.querySelector('[data-scene]');
const canvas = section.querySelector('[data-scene-gl]');
const word = section.querySelector('[data-scene-word]');
const beats = [...section.querySelectorAll('[data-beat]')];
const logo = document.querySelector('.header__logo');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PI = Math.PI;

/* ---------- Позы: по одной на экран ----------
   sx, sy — где на экране центр модели (доли ширины и высоты), h — её высота в долях окна,
   rx, ry, rz — поворот, fy, fz — точка модели, к которой подъезжает камера, dim — приглушение. */
const WIDE = [
  { sx: .5,  sy: .44, h: .64, rx: .08,  ry: .62,            rz: 0,    fy: 0,    fz: 0,   dim: 0 },
  { sx: .7,  sy: .52, h: .84, rx: .1,   ry: -.72,           rz: -.08, fy: 0,    fz: 0,   dim: 0 },
  { sx: .28, sy: .57, h: .94, rx: .06,  ry: -2 * PI + .86,  rz: .16,  fy: 0,  fz: 0,   dim: 0 },
  { sx: .5,  sy: .46, h: .63, rx: .12,  ry: -2 * PI - .66,  rz: -.2,  fy: 0,    fz: 0,   dim: 0 },
  { sx: .5,  sy: .46, h: .63, rx: .04,  ry: -2 * PI - .3,   rz: -.1,  fy: 0,    fz: 0,   dim: 0 },
  { sx: .5,  sy: .56, h: 2.5, rx: 0,    ry: -2 * PI,        rz: 0,    fy: -.25, fz: .1,  dim: 1 }
];
const TALL = [
  { sx: .5, sy: .44, h: .36 }, { sx: .5, sy: .36, h: .42 }, { sx: .42, sy: .36, h: .48 },
  { sx: .5, sy: .55, h: .36 }, { sx: .5, sy: .55, h: .36 }, { sx: .5, sy: .56, h: 1.6 }
].map((p, i) => ({ ...WIDE[i], ...p }));
let fit = TALL;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * t * (t * (6 * t - 15) + 10);
const HOLD = .2;                                   // доля отрезка, когда поза стоит и текст читается

/* ---------- Прокрутка ---------- */
let W = 1, H = 1, top = 0, seg = 1, tall = false;
let enterT = 0, stageT = 0, enter = 0, stage = 0, wordFrom = null, wordTo = null;

function readScroll() {
  const y = window.scrollY;
  enterT = clamp((y - top + H) / H);               // 0 — блок ещё под экраном, 1 — накрыл целиком
  stageT = clamp((y - top) / seg, 0, beats.length - 1);
}
// на телефоне модель занимает место между шапкой (или карточками) и подписью, чтобы не лежать на тексте
function fitBeat(p, i) {
  const label = beats[i].querySelector('.beat__label'); if (i < 1 || i > 4 || !label) return p;
  const cards = [...beats[i].querySelectorAll('.card')].map(c => c.offsetTop + c.offsetHeight);
  const from = Math.max(cards.length ? 0 : logo.offsetTop + logo.offsetHeight * 2.6, ...cards) + 8, room = label.offsetTop - 8 - from;
  if (room >= p.h * H) return p;
  return { ...p, h: Math.max(.2, room / H), sy: (from + room / 2) / H };
}
function measure() {
  W = section.clientWidth; H = section.querySelector('.scene__stage').clientHeight; tall = W < 900 || H > W;
  top = section.getBoundingClientRect().top + window.scrollY;
  seg = (section.offsetHeight - H * 2.3) / (beats.length - 1);
  word.style.transform = 'none';
  if (tall) fit = TALL.map(fitBeat);
  const w = word.offsetWidth, h = word.offsetHeight, k = parseFloat(getComputedStyle(logo).fontSize) / parseFloat(getComputedStyle(word).fontSize);
  const ox = word.offsetLeft, oy = word.offsetTop;
  wordFrom = { x: W / 2 - w / 2 - ox, y: H * .43 - h / 2 - oy, s: 1 };
  wordTo = { x: logo.offsetLeft - ox, y: logo.offsetTop + (logo.offsetHeight - h * k) / 2 - oy, s: k };
  if (renderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  readScroll();
}

/* ---------- Тексты и слово ---------- */
let shown = -1;
function updateBeats() {
  const n = Math.round(stage), near = Math.abs(stage - n) < .3 && enter > .72;
  const active = near ? n : -1, key = active + ':' + Math.floor(stage);
  if (key === shown) return;
  shown = key;
  beats.forEach((b, i) => {
    b.classList.toggle('is-in', i === active);
    b.classList.toggle('is-past', i !== active && i < stage);
  });
}
function updateWord() {
  const t = smooth(clamp((stage - .1) / .55));
  word.style.transform = `translate3d(${lerp(wordFrom.x, wordTo.x, t)}px,${lerp(wordFrom.y, wordTo.y, t)}px,0) scale(${lerp(1, wordTo.s, t)})`;
  word.style.visibility = t >= 1 ? 'hidden' : 'visible';
}

/* ---------- 3D ---------- */
let renderer = null, scene, camera, model, holder;
const mouse = { x: 0, y: 0, cx: 0, cy: 0 };

function init3D() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  camera = new THREE.PerspectiveCamera(24, 1, .05, 40);
  camera.position.z = 5;
  model = createHeadphones('steel');
  holder = new THREE.Group(); holder.rotation.order = 'YXZ';
  holder.add(model); scene.add(holder);
}
function pose(f) {
  const set = tall ? fit : WIDE, i = Math.min(set.length - 2, Math.floor(f));
  const t = smooth(clamp((f - i - HOLD) / (1 - 2 * HOLD))), a = set[i], b = set[i + 1], o = {};
  for (const k in a) o[k] = lerp(a[k], b[k], t);
  return o;
}
function render3D(time) {
  const p = pose(stage), vh = 2 * camera.position.z * Math.tan(camera.fov * PI / 360), vw = vh * camera.aspect;
  const calm = 1 - p.dim, e = 1 - enter;
  holder.position.set((p.sx - .5) * vw, (.5 - p.sy) * vh + Math.sin(time * .9) * .012 * calm - e * .25 * vh, 0);
  holder.rotation.set(p.rx + mouse.cy * .05 * calm, p.ry + mouse.cx * .09 * calm - e * 1.5, p.rz);
  holder.scale.setScalar(p.h * vh);
  model.position.set(0, -p.fy, -p.fz);
  renderer.toneMappingExposure = lerp(.92, .34, p.dim);
  renderer.render(scene, camera);
}
// Карточка «Пена с памятью формы»: крупный кадр амбушюры с той же модели.
function renderFoam() {
  const el = section.querySelector('[data-foam]'), w = 604, h = 340, keep = renderer.getPixelRatio();
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  const cam = new THREE.PerspectiveCamera(24, w / h, .05, 40); cam.position.z = 5;
  const vh = 2 * 5 * Math.tan(12 * PI / 180);
  holder.position.set(.12 * vh, .04 * vh, 0); holder.rotation.set(.1, -.75, 0); holder.scale.setScalar(3.4 * vh);
  model.position.set(.24, .24, -.05); renderer.toneMappingExposure = 1.5;
  renderer.render(scene, cam);
  el.width = w; el.height = h; el.getContext('2d').drawImage(canvas, 0, 0, w, h);
  renderer.setPixelRatio(keep);
}

/* ---------- Волна в карточке ---------- */
{
  let d = '';
  for (let i = 0; i <= 260; i += 2) {
    const t = i / 260, env = Math.exp(-Math.pow((t - .45) / .2, 2)) * .9 + .07;
    d += (i ? 'L' : 'M') + i + ' ' + (33 + Math.sin(i * .55) * Math.sin(i * .13 + 1) * 30 * env).toFixed(1);
  }
  section.querySelector('[data-wave]').setAttribute('d', d);
}

/* ---------- Цикл ---------- */
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  const inView = window.scrollY > top - H - 50 && window.scrollY < top + section.offsetHeight;
  if (!inView) { enter = enterT; stage = stageT; return; }
  const k = reduce ? 1 : 1 - Math.exp(-dt * 8);
  enter += (enterT - enter) * k; stage += (stageT - stage) * k;
  if (Math.abs(stageT - stage) < .0003) stage = stageT;
  mouse.cx += (mouse.x - mouse.cx) * (1 - Math.exp(-dt * 4));
  mouse.cy += (mouse.y - mouse.cy) * (1 - Math.exp(-dt * 4));
  updateBeats(); updateWord();
  if (renderer) render3D(reduce ? 0 : now / 1000);
}

inTurn(() => {
  try { init3D(); renderFoam(); }
  catch (err) { console.warn('3D недоступно', err); renderer = null; section.classList.add('no-gl'); }
  measure();
});
measure();
enter = enterT; stage = stageT;
addEventListener('scroll', readScroll, { passive: true });
// панель браузера на телефоне прячется при прокрутке: высота меняется, пересчёт не нужен
let seenW = innerWidth;
addEventListener('resize', () => { if (matchMedia('(pointer: coarse)').matches && innerWidth === seenW) return; seenW = innerWidth; measure(); });
document.fonts?.ready.then(measure);
if (!reduce && matchMedia('(pointer: fine)').matches) addEventListener('pointermove', e => {
  mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1;
}, { passive: true });
requestAnimationFrame(frame);
