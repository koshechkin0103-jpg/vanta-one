(function () {
  'use strict';
  var root = document.documentElement;
  var body = document.body;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var ease = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  /* ---------- Высота экрана ----------
     На телефоне панель браузера прячется и появляется при прокрутке. Если блоки меряются от живой высоты окна,
     вся страница над читателем сжимается и картинка прыгает. Поэтому высоту запоминаем и меняем только при повороте. */
  var touch = window.matchMedia('(pointer: coarse)').matches;
  var big = 0, small = 0, seenW = 0;
  function probe(unit) {
    var el = document.createElement('div'); el.style.cssText = 'position:fixed;top:0;visibility:hidden;height:100vh;height:100' + unit;
    body.appendChild(el); var h = el.offsetHeight; el.remove(); return h;
  }
  // возвращает true, если размеры блоков изменились
  function fitScreen() {
    var turned = window.innerWidth !== seenW, now = probe('lvh');
    if (touch && !turned && now <= big + 1) return false;
    // в некоторых браузерах полная высота видна только после первой прокрутки: тогда один раз увеличиваем
    if (turned || !touch) small = probe('svh');
    seenW = window.innerWidth; big = now;
    root.classList.toggle('is-short', seenW < 900 && small <= 720);
    if (touch) {
      root.style.setProperty('--vh', big / 100 + 'px'); root.style.setProperty('--svh', small + 'px'); root.style.setProperty('--bar', big - small + 'px');
    }
    return true;
  }
  fitScreen();

  /* ---------- 01. Первый экран ---------- */
  var hero = document.querySelector('[data-hero]');
  var video = hero.querySelector('[data-hero-video]');
  var title = hero.querySelector('[data-hero-title]');
  var logo = document.querySelector('.header__logo');
  var phone = window.matchMedia('(max-aspect-ratio: 7/10)').matches;
  var stage = hero.querySelector('.hero__stage');

  var DOCK_AT = .5;        // к этой доле прокрутки название становится логотипом
  var VIDEO_END = .94;     // дальше кадр замирает, чтобы его успели рассмотреть
  var SMOOTH = 7;          // чем меньше, тем плавнее догоняет скролл

  var target = 0, current = 0, range = 1, dock = { x: 0, y: 0, s: 1 };

  function measure() {
    // последние 100vh герой стоит на месте: на него наплывает следующий блок
    range = Math.max(1, hero.offsetHeight - 2 * stage.offsetHeight);
    title.style.transform = 'none';
    // offset-координаты: на них не влияют transform и прокрутка
    var s = parseFloat(getComputedStyle(logo).fontSize) / parseFloat(getComputedStyle(title).fontSize);
    dock.s = s;
    dock.x = logo.offsetLeft - title.offsetLeft;
    dock.y = logo.offsetTop + (logo.offsetHeight - title.offsetHeight * s) / 2 - title.offsetTop;
    readScroll();
    render();
  }

  // пока человек ничего не трогал, прокрутку двигает только браузер (вернул на прежнее место): встаём сразу, без проигрывания
  var acted = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (n) { window.addEventListener(n, function () { acted = true; }, { passive: true, once: true }); });
  function readScroll() {
    target = reduce ? 0 : clamp((window.scrollY - hero.offsetTop) / range, 0, 1);
    if (!acted) current = target;
  }

  function render() {
    if (window.scrollY > hero.offsetTop + hero.offsetHeight && current === target && body.classList.contains('is-docked')) return;
    var k = ease(clamp(current / DOCK_AT, 0, 1));
    title.style.transform = 'translate3d(' + dock.x * k + 'px,' + dock.y * k + 'px,0) scale(' + (1 + (dock.s - 1) * k) + ')';
    body.classList.toggle('is-docked', k >= 1);
    if (primed && video.readyState >= 2 && !video.seeking) {
      var t = clamp(current / VIDEO_END, 0, 1) * (video.duration - .06);
      if (Math.abs(video.currentTime - t) > .008) video.currentTime = t;
    }
  }

  var last = performance.now();
  function frame(now) {
    var dt = Math.min(.1, (now - last) / 1000);
    last = now;
    current += (target - current) * (1 - Math.exp(-dt * SMOOTH));
    if (Math.abs(target - current) < .0004) current = target;
    render();
    requestAnimationFrame(frame);
  }

  // Айфон не показывает кадры при перемотке, пока ролик ни разу не запускали. Запускаем на миг под заставкой и сразу
  // останавливаем; дальше ролик двигает только прокрутка, любой самостоятельный запуск гасим.
  var primed = !touch;
  function prime() {
    var over = false;
    var done = function () {
      if (over) return; over = true;
      video.pause(); primed = true; render();
      setTimeout(function () { video.classList.remove('is-wait'); }, 250);
    };
    video.addEventListener('playing', done, { once: true });
    var run = video.play();
    if (run) run.then(done, function () {
      done();   // режим экономии заряда запрещает запуск без касания: повторяем при первом касании
      window.addEventListener('touchend', function () { var again = video.play(); if (again) again.then(function () { video.pause(); }, function () {}); }, { once: true, passive: true });
    });
    setTimeout(done, 800);
  }
  if (touch) {
    video.classList.add('is-wait');
    video.addEventListener('loadeddata', prime, { once: true });
    video.addEventListener('playing', function () { if (primed) video.pause(); });
  }

  // Ролик загружаем целиком: тогда перемотка мгновенна на любом хостинге.
  function loadVideo() {
    var src = phone ? video.dataset.srcPhone : video.dataset.src;
    var use = function (url) { video.preload = 'auto'; video.src = url; video.load(); };
    if (!/^https?:$/.test(location.protocol)) { use(src); return; }
    fetch(src)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then(function (b) { use(URL.createObjectURL(b)); })
      .catch(function () { use(src); });
  }

  /* ---------- 03. Манифест ---------- */
  var manifest = document.querySelector('[data-manifest]');
  var anatomy = document.querySelector('[data-anatomy]');
  var footer = document.querySelector('.footer');
  var lastY = 0;
  function readNav() {
    // блок стоит, пока на него наплывает следующий: прижимаем его нижним краем к окну
    manifest.style.top = Math.min(0, stage.offsetHeight - manifest.offsetHeight) + 'px';
    var r = manifest.getBoundingClientRect(), h = parseFloat(getComputedStyle(root).fontSize) * 12;
    manifest.style.visibility = anatomy.getBoundingClientRect().top <= 0 ? 'hidden' : '';
    // у футера свои такие же ссылки, меню над ними лишнее
    var end = footer.getBoundingClientRect().top < stage.offsetHeight * .45;
    var over = r.top < h && anatomy.getBoundingClientRect().top > h, narrow = window.innerWidth < 900;
    body.classList.toggle('is-nav-off', end || over && !narrow);
    // на телефоне под шапкой темнеет фон: текст уходит под неё и не спорит с меню
    body.classList.toggle('is-head-solid', narrow && (over || specs.getBoundingClientRect().top < 0));
    // на телефоне шапка прячется при прокрутке вниз и возвращается при прокрутке вверх
    var y = clamp(window.scrollY, 0, root.scrollHeight - window.innerHeight);
    if (!narrow || y < hero.offsetHeight - stage.offsetHeight) { body.classList.remove('is-head-off'); lastY = y; }
    else if (Math.abs(y - lastY) > 10) { body.classList.toggle('is-head-off', y > lastY); lastY = y; }
  }
  var seen = new IntersectionObserver(function (list) {
    list.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('is-in'); seen.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -22% 0px' });
  // цена и кнопки стоят у самого низа экрана: им ждать прокрутки нельзя
  var low = document.querySelector('.order__info');
  document.querySelectorAll('[data-reveal]').forEach(function (el) { if (el !== low) seen.observe(el); });
  new IntersectionObserver(function (list, me) { if (list[0].isIntersecting) { low.classList.add('is-in'); me.disconnect(); } }, { threshold: .3 }).observe(low);
  /* ---------- 06. Характеристики: картинка слева следует за разделом справа ---------- */
  var specs = document.querySelector('[data-specs]');
  var groups = [].slice.call(specs.querySelectorAll('[data-spec]')), pics = specs.querySelectorAll('[data-spec-pic]'), shownSpec = 0;
  function readSpecs() {
    var H = stage.offsetHeight, top = specs.getBoundingClientRect().top, now = 0;
    // верх блока растворяет витрину цветов так же, как она растворяла «Что внутри»
    if (top > -H) specs.style.setProperty('--veil', Math.max(0, Math.min(1, (H - top) / (H * .4))).toFixed(3));
    if (top > H) return;
    groups.forEach(function (g, i) { if (g.getBoundingClientRect().top < H * .55) now = i; });
    if (now === shownSpec) return;
    shownSpec = now;
    pics.forEach(function (el, i) { el.classList.toggle('is-on', i === now); el.classList.toggle('is-past', i < now); });
  }
  window.addEventListener('scroll', readSpecs, { passive: true });
  readSpecs();

  window.addEventListener('scroll', readNav, { passive: true });
  readNav();

  window.addEventListener('scroll', readScroll, { passive: true });
  window.addEventListener('resize', function () {
    var at = null;
    document.querySelectorAll('main > section, .manifest-pin, .tail > section').forEach(function (el) { var r = el.getBoundingClientRect(); if (r.top <= 0 && r.bottom > 0) at = { el: el, part: -r.top / r.height }; });
    if (!fitScreen()) return;
    // остаёмся на том же месте страницы
    if (touch && at && window.scrollY > big) { var r = at.el.getBoundingClientRect(); window.scrollTo(0, window.scrollY + r.top + at.part * r.height); }
    measure(); readNav(); readSpecs();
    window.dispatchEvent(new Event('vanta:size'));
  });

  /* ---------- Меню на телефоне ---------- */
  var menu = document.querySelector('[data-menu]');
  document.querySelector('[data-menu-open]').addEventListener('click', function () { menu.showModal(); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a, [data-menu-close]')) menu.close(); });
  menu.addEventListener('touchmove', function (e) { if (menu.scrollHeight <= menu.clientHeight) e.preventDefault(); }, { passive: false });
  document.querySelector('.header').addEventListener('focusin', function (e) { if (e.target.matches(':focus-visible')) body.classList.remove('is-head-off'); });

  /* ---------- Плавный переход по ссылкам внутри страницы ---------- */
  var glide = 0;
  var stopGlide = function () { glide++; };
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (n) { window.addEventListener(n, stopGlide, { passive: true }); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var id = a.getAttribute('href').slice(1), el = document.getElementById(id); if (!el) return;
    e.preventDefault();
    var goal = function () { return id === 'top' ? 0 : Math.min(el.getBoundingClientRect().top + window.scrollY, root.scrollHeight - window.innerHeight); };
    var finish = function () {
      if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    };
    var from = window.scrollY, dist = goal() - from, me = ++glide, start = performance.now();
    if (reduce || Math.abs(dist) < 2) { window.scrollTo(0, goal()); finish(); return; }
    var time = clamp(700 + Math.abs(dist) * .12, 900, 2400);
    requestAnimationFrame(function step(now) {
      if (me !== glide) return;
      var t = clamp((now - start) / time, 0, 1);
      window.scrollTo(0, from + (goal() - from) * ease(t));
      if (t < 1) requestAnimationFrame(step); else finish();
    });
  });

  measure();
  current = target;
  if (!reduce) loadVideo();
  requestAnimationFrame(frame);

  // 3D-блоки начинают собираться только после того, как первый экран показался
  var shown;
  window.vantaShown = new Promise(function (r) { shown = r; });
  var ready = function () {
    measure(); root.classList.add('is-ready');
    requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(shown, touch ? 1500 : 60); }); });
    setTimeout(shown, touch ? 2600 : 1200);
  };
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 1500); })]).then(ready);
  } else ready();
})();
