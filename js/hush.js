// 07. «Послушайте разницу»: музыка в вагоне метро, шумоподавление убирает метро.
// Мелодия и звук поездки (двери, разгон, стук колёс, разговоры) синтезированы для этого сайта (без чужих записей). Файлы загружаются после нажатия.
const section = document.querySelector('[data-hush]');
const $ = s => section.querySelector(s);
const canvas = $('[data-hush-canvas]'), g = canvas.getContext('2d'), slot = $('[data-hush-phones]');
const playBtn = $('[data-hush-play]'), ancBtn = $('[data-hush-anc]'), stopBtn = $('[data-hush-stop]'), status = $('[data-hush-status]'), db = $('[data-hush-db]');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const FILES = { music: ['assets/audio/music.mp3', 48], metro: ['assets/audio/metro.mp3?v=17', 36] };   // длина петли, с
const LEAD = .6;                                            // сначала музыка, затем метро: сигнал, двери, разгон
const PAD = .25;                                            // запас по краям файла: петля крутится внутри него
// скорость поезда в записи: та же формула, что в tools/sound.py, чтобы огни туннеля ехали вместе со звуком
const ride = t => smooth(2, 9.5, t) * (1 - smooth(26.5, 33.4, t));
const QUIET = Math.pow(10, -35 / 20);                       // −35 дБ
const TEXT = {
  idle: touch ? 'Лучше в наушниках. Проверьте, что звук включён' : 'Лучше слушать в наушниках',
  load: 'Загружаем звук', noise: 'Вы в вагоне метро', hint: 'Теперь включите шумоподавление',
  on: 'Метро почти исчезло, музыка осталась', back: 'Метро вернулось', fail: 'Звук не загрузился. Попробуйте ещё раз'
};

/* ---------- Звук ---------- */
let ctx, buffers, nodes, state = 'idle', anc = false, hintTimer = 0, run = 0;
const say = k => { status.textContent = TEXT[k]; };
function setState(s) {
  state = s; section.dataset.state = s;
  playBtn.disabled = s === 'load'; playBtn.closest('.hush__start').inert = s === 'noise' || s === 'ready';
  ancBtn.closest('.hush__live').inert = !(s === 'noise' || s === 'ready'); ancBtn.disabled = s !== 'ready';
}
function load() {
  return buffers ??= Promise.all(Object.values(FILES).map(([url]) => fetch(url)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))))).catch(e => { buffers = undefined; throw e; });
}
function build([music, metro]) {
  const now = ctx.currentTime + .05, out = ctx.createGain(), gain = v => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const eye = () => { const a = ctx.createAnalyser(); a.fftSize = 2048; a.smoothingTimeConstant = .82; return a; };
  const loop = (buffer, sec, wait = 0) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + sec; s.start(now + wait, PAD); return s; };
  out.connect(ctx.destination); out.gain.value = .92;
  const m = loop(music, FILES.music[1]), mg = gain(0), me = eye();
  m.connect(mg).connect(out); m.connect(me); mg.gain.setValueAtTime(0, now); mg.gain.linearRampToValueAtTime(.62, now + .8);
  // гул делим на низ и остальное: шумоподавление сначала снимает низ
  const n = loop(metro, FILES.metro[1], LEAD), rise = gain(0), ne = eye(), low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(), lg = gain(1), hg = gain(1);
  low.type = 'lowpass'; high.type = 'highpass'; low.frequency.value = high.frequency.value = 420; low.Q.value = high.Q.value = -3;
  n.connect(rise); n.connect(ne); rise.connect(low).connect(lg).connect(out); rise.connect(high).connect(hg).connect(out);
  rise.gain.setValueAtTime(0, now + LEAD); rise.gain.linearRampToValueAtTime(.68, now + LEAD + .1);
  return { t0: now + LEAD, out, m, n, lg, hg, me, ne };
}
async function start() {
  if (state !== 'idle') return;
  const id = ++run; setState('load'); say('load');
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';           // айфон: играть и в беззвучном режиме
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    const awake = ctx.resume(), sounds = await load(); await awake;
    if (id !== run) return;
    nodes = build(sounds); setAnc(false, true); setState('noise'); say('noise'); stopBtn.focus({ preventScroll: true });
    hintTimer = setTimeout(() => { setState('ready'); say('hint'); }, 2000);
  } catch (e) { if (id === run) { setState('idle'); say('fail'); } }
}
function stop() {
  run++; clearTimeout(hintTimer); if (state === 'idle') return;
  const had = section.contains(document.activeElement); setState('idle'); say('idle'); anc = false; ancBtn.setAttribute('aria-checked', 'false'); section.classList.remove('is-anc');
  if (had) playBtn.focus({ preventScroll: true });
  if (!nodes) return;
  const old = nodes, t = ctx.currentTime; nodes = null;
  old.out.gain.cancelScheduledValues(t); old.out.gain.setTargetAtTime(0, t, .12);
  setTimeout(() => { old.m.stop(); old.n.stop(); old.out.disconnect(); if (!nodes) ctx.suspend(); }, 700);
}
function setAnc(on, silent) {
  anc = on; ancBtn.setAttribute('aria-checked', on); section.classList.toggle('is-anc', on);
  const t = ctx.currentTime, v = on ? QUIET : 1;
  nodes.lg.gain.setTargetAtTime(v, t, on ? .08 : .14); nodes.hg.gain.setTargetAtTime(v, t + (on ? .12 : 0), on ? .16 : .14);
  if (!silent) say(on ? 'on' : 'back');
}
playBtn.addEventListener('click', start);
stopBtn.addEventListener('click', stop);
ancBtn.addEventListener('click', () => { if (nodes) setAnc(!anc); });
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });

/* ---------- Картинка ---------- */
const img = new Image(); let ready = false, W = 1, H = 1, box = { x: 0, y: 0, w: 1, h: 1 }, visible = false, raf = 0;
function measure() {
  const r = Math.min(devicePixelRatio, 1.5), s = canvas.getBoundingClientRect(), b = slot.getBoundingClientRect();
  W = s.width; H = s.height; canvas.width = W * r; canvas.height = H * r; g.setTransform(r, 0, 0, r, 0, 0);
  box = { x: b.left - s.left, y: b.top - s.top, w: b.width, h: b.height }; if (visible && !raf) draw(performance.now());
}
const N = 2048, wave = new Float32Array(N), raw = new Float32Array(N), freq = new Uint8Array(1024), bands = new Float32Array(6);
let time = 0, last = 0, loud = 0, q = 0, live = 0, far = 0, shownDb = 0;
const lamps = []; for (let i = 0; i < 9; i++) lamps.push([-1, -.42, i], [1, -.42, i], [-.36, -.86, i + .5], [.36, -.86, i + .5]);
function tunnel(cx, cy) {
  const f = Math.max(W, H * 1.1) * .52, gap = 1.5, depth = 9 * gap, light = lerp(.16, .62, live) * lerp(1, .3, q);
  g.lineCap = 'round';
  for (const [X, Y, i] of lamps) {
    const z = ((i * gap - far) % depth + depth) % depth + .28, z2 = z + .62 + .5 * live * (1 - q), a = light * smooth(depth, depth * .45, z) * smooth(.28, .8, z);
    if (a < .01) continue;
    const x1 = cx + X * f / z, y1 = cy + Y * f / z, x2 = cx + X * f / z2, y2 = cy + Y * f / z2;
    if ((x1 < -60 && x2 < -60) || (x1 > W + 60 && x2 > W + 60) || (y1 < -60 && y2 < -60)) continue;
    for (const [w, k] of [[.2, .045], [.15, .06], [.105, .08], [.07, .12], [.04, .2], [.016, 1]]) { g.lineWidth = Math.min(70, w * f / z * .55); g.strokeStyle = `rgba(196,208,226,${(a * k).toFixed(3)})`; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
  }
}
function noiseLines(cx, cy) {
  const half = box.w * .31, height = Math.min(H * .2, W * .42), step = W < 700 ? 3 : 4;
  for (let l = 0; l < 7; l++) {
    const shift = l * 311 + 97, amp = height * (1 - l * .09);
    g.beginPath();
    for (let x = 0; x <= W; x += step) {
      const d = Math.abs(x - cx) / half, i = (x / step | 0) * 3 + shift;
      const calm = Math.sin(x * .011 + time * 1.1 + l * .9) * .10 + Math.sin(x * .027 - time * .8 + l * 1.7) * .05;       // до включения звука
      const v = lerp(calm, clamp(wave[i % N] * 3.3, -1.2, 1.2), live);
      const shield = lerp(1, smooth(1, 2.7, d) * .42, q), y = cy + v * amp * shield * smooth(0, .07, x / W) * smooth(1, .93, x / W);
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.lineWidth = l ? 1 : 1.6; g.strokeStyle = `rgba(214,214,218,${(lerp(l < 5 ? .3 : 0, l ? .42 : .95, live) * lerp(1, .42, q)).toFixed(3)})`; g.lineJoin = 'round'; g.stroke();
  }
}
function musicLine(cx, cy) {
  const half = box.w * .27, amp = box.h * .085, a = lerp(lerp(.28, .42, live), 1, q);
  g.beginPath();
  for (let i = 0; i <= 120; i++) {
    const u = i / 60 - 1; let v = 0;
    for (let k = 0; k < 6; k++) v += Math.sin(u * (2.2 + k * 2.3) * Math.PI + time * (1.4 + k * .7) * (k % 2 ? -1 : 1)) * lerp(.16 / (k + 1), bands[k] * (1.05 - k * .1), live);
    const y = cy + v * amp * (1 - u * u) ** 1.4, x = cx + u * half; i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  const c = o => `rgba(110,242,208,${o.toFixed(3)})`;
  for (const [w, k] of [[16, .07], [7, .16], [2.4, 1]]) { const e = g.createLinearGradient(cx - half, 0, cx + half, 0); e.addColorStop(0, c(0)); e.addColorStop(.2, c(a * k)); e.addColorStop(.8, c(a * k)); e.addColorStop(1, c(0)); g.strokeStyle = e; g.lineWidth = w; g.stroke(); }
}
function draw(now) {
  raf = visible ? requestAnimationFrame(draw) : 0;
  const dt = Math.min(.1, (now - last) / 1000) || 0; last = now; const k = r => 1 - Math.exp(-dt * r);
  if (nodes) {
    nodes.ne.getFloatTimeDomainData(raw); let e = 0; for (let i = 0; i < N; i++) { wave[i] += (raw[i] - wave[i]) * k(26); e += raw[i] * raw[i]; }
    loud += (Math.sqrt(e / N) - loud) * k(10); nodes.me.getByteFrequencyData(freq);
    [[2, 5], [5, 10], [10, 18], [18, 32], [32, 60], [60, 120]].forEach(([a, b], i) => { let s = 0; for (let j = a; j < b; j++) s += freq[j]; bands[i] += (Math.pow(s / (b - a) / 255, 1.8) - bands[i]) * k(9); });
  }
  const playing = nodes ? 1 : 0; live += (playing - live) * k(playing ? 1.6 : 4); q += ((anc ? 1 : 0) - q) * k(4.2);
  if (!reduce) { time += dt * lerp(.6, 1, live); const speed = nodes ? ride(Math.max(0, ctx.currentTime - nodes.t0) % FILES.metro[1]) : 0; far += dt * lerp(.35, 7.5 * speed * (1 - q * .9), live); }
  const d = Math.round(-35 * q * 1.012); if (d !== shownDb) { shownDb = d; db.textContent = (d < 0 ? '−' : '') + Math.min(35, Math.abs(d)) + ' дБ'; }
  const cx = box.x + box.w / 2, cy = box.y + box.h * .66, shake = reduce ? 0 : live * (1 - q) * loud * 9;
  g.clearRect(0, 0, W, H); g.save();
  g.translate(Math.sin(now * .051) * shake * .5, (Math.sin(now * .083) + Math.sin(now * .037)) * shake * .5);
  tunnel(cx, cy - box.h * .1);
  if (q > .01) { const r = box.w * .62, gl = g.createRadialGradient(cx, cy, 0, cx, cy, r); gl.addColorStop(0, `rgba(110,242,208,${(.13 * q).toFixed(3)})`); gl.addColorStop(1, 'rgba(110,242,208,0)'); g.fillStyle = gl; g.fillRect(cx - r, cy - r, r * 2, r * 2); }
  noiseLines(cx, cy);
  if (ready) g.drawImage(img, box.x, box.y, box.w, box.h);
  musicLine(cx, cy); g.restore();
}
img.onload = () => { ready = true; };
new IntersectionObserver(([e]) => { if (e.isIntersecting && !img.src) img.src = 'assets/img/hush.webp'; }, { rootMargin: '900px 0px' }).observe(section);
new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) { measure(); if (!raf) raf = requestAnimationFrame(draw); } }).observe(section);
new IntersectionObserver(([e]) => { if (!e.isIntersecting) stop(); }, { threshold: .3 }).observe(section);     // пролистали — звук затих
new ResizeObserver(measure).observe(section); document.fonts?.ready.then(measure);
setState('idle'); say('idle');
