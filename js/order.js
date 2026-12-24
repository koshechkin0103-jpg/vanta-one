// 08–10. Вопросы, заказ, корзина. Экран заказа показывает пару, выбранную в блоке цветов.
(function () {
  'use strict';
  var all = function (q, el) { return [].slice.call((el || document).querySelectorAll(q)); };

  /* ---------- Вопросы ---------- */
  all('[data-ask]').forEach(function (btn) {
    var row = btn.closest('.ask'), body = row.querySelector('.ask__body');
    var set = function (on) { row.classList.toggle('is-open', on); btn.setAttribute('aria-expanded', on); body.inert = !on; };
    set(row.classList.contains('is-open'));
    btn.addEventListener('click', function () { set(!row.classList.contains('is-open')); });
  });

  /* ---------- Заказ ---------- */
  var order = document.querySelector('[data-order]'), pics = all('[data-order-pic]', order);
  var fill = function (name, text) { all('[data-order-' + name + ']').forEach(function (el) { el.textContent = text; }); };
  var near = false, current = 'trio';
  function show(key) {
    current = key;
    pics.forEach(function (el) {
      var on = el.dataset.orderPic === key; el.classList.toggle('is-on', on);
      if (on && near && !el.src) el.src = el.dataset.src;
    });
  }
  function apply(pick) {
    var own = pick && pick.chosen;
    show(own ? pick.key : 'trio');
    fill('color', own ? pick.color : 'Обсидиан, Сталь или Лёд');
    fill('engraving', own && pick.engraving ? 'С гравировкой «' + pick.engraving + '»' : own ? 'Без гравировки' : 'Цвет можно выбрать сейчас');
    fill('change', own ? 'Сменить цвет' : 'Выбрать цвет');
  }
  document.addEventListener('vanta:pick', function (e) { apply(e.detail); });
  apply(window.vantaPick);
  new IntersectionObserver(function (list, seen) {
    if (list[0].isIntersecting) { near = true; show(current); seen.disconnect(); }
  }, { rootMargin: '900px 0px' }).observe(order);

  /* ---------- Корзина ----------
     Лежит в localStorage этого браузера, никуда не отправляется. */
  var KEY = 'vanta-cart', PRICE = 14990, MAX = 9;
  var COLORS = { obsidian: ['Обсидиан', '#2b2b2e'], steel: ['Сталь', '#a9a9a6'], ice: ['Лёд', '#f3f3f0'] };
  var cart = document.querySelector('[data-cart]'), list = cart.querySelector('[data-cart-list]'), done = cart.querySelector('[data-cart-done]');
  var openers = all('[data-cart-open]');
  var money = function (n) { return String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + '\u00a0₽'; };
  var items = [];
  function load() {
    try {
      items = JSON.parse(localStorage.getItem(KEY) || '[]').filter(function (i) { return i && Object.prototype.hasOwnProperty.call(COLORS, i.key); }).map(function (i) {
        return { key: i.key, name: String(i.name || '').slice(0, 16), qty: Math.min(MAX, Math.max(1, Math.round(i.qty) || 1)) };
      });
    } catch (err) { items = []; }
  }
  var find = function (key, name) { return items.filter(function (i) { return i.key === key && i.name === name; })[0]; };
  function make(tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el; }
  function button(cls, text, label, act, i) {
    var b = make('button', cls, text); b.type = 'button'; b.dataset.act = act; b.dataset.i = i; if (label) b.setAttribute('aria-label', label); return b;
  }
  function row(item, i) {
    var li = make('li', 'cart__item'), img = make('img'), info = make('div', 'cart__info'), dots = make('div', 'cart__colors'), foot = make('div', 'cart__foot'), qty = make('div', 'cart__qty');
    img.src = 'assets/img/order-' + item.key + '.webp'; img.alt = ''; img.width = img.height = 1200;
    info.append(make('h3', '', 'Vanta One, ' + COLORS[item.key][0]), make('p', 'cart__name', item.name ? 'Гравировка «' + item.name + '»' : 'Без гравировки'));
    dots.setAttribute('role', 'group'); dots.setAttribute('aria-label', 'Цвет');
    Object.keys(COLORS).forEach(function (key) {
      var b = button('', '', COLORS[key][0], 'color-' + key, i), dot = make('i'); dot.style.background = COLORS[key][1];
      b.setAttribute('aria-pressed', key === item.key); b.append(dot); dots.append(b);
    });
    var less = button('', '−', 'Уменьшить количество', 'less', i), more = button('', '+', 'Увеличить количество', 'more', i);
    less.disabled = item.qty < 2; more.disabled = item.qty >= MAX;
    qty.append(less, make('span', '', String(item.qty)), more);
    foot.append(qty, make('p', 'cart__sum', money(PRICE * item.qty)));
    info.append(dots, foot, button('cart__remove', 'Удалить', 'Удалить: ' + COLORS[item.key][0], 'remove', i));
    li.append(img, info); return li;
  }
  function render() {
    var count = items.reduce(function (n, i) { return n + i.qty; }, 0);
    list.replaceChildren.apply(list, items.map(row));
    cart.classList.toggle('is-empty', !count); done.hidden = true;
    cart.querySelector('[data-cart-total]').textContent = money(PRICE * count);
    openers.forEach(function (b) { b.textContent = count ? 'Корзина (' + count + ')' : 'Корзина'; });
    document.dispatchEvent(new CustomEvent('vanta:cart', { detail: items }));
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (err) { /* приватный режим: корзина живёт до закрытия страницы */ } render(); }
  function put(pick) {
    var key = pick && pick.chosen ? pick.key : 'steel', name = pick && pick.chosen ? pick.engraving || '' : '';
    if (!find(key, name)) { items.push({ key: key, name: name, qty: 1 }); save(); }
  }
  function open() { if (!cart.open) { done.hidden = true; cart.showModal(); } }

  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act, i = +b.dataset.i, item = items[i];
    if (act === 'less') item.qty = Math.max(1, item.qty - 1);
    if (act === 'more') item.qty = Math.min(MAX, item.qty + 1);
    if (act === 'remove') items.splice(i, 1);
    if (act.indexOf('color-') === 0) {
      var key = act.slice(6), twin = find(key, item.name);
      if (twin && twin !== item) { twin.qty = Math.min(MAX, twin.qty + item.qty); items.splice(i, 1); i = items.indexOf(twin); } else item.key = key;
    }
    save();
    var next = list.querySelector('[data-act="' + act + '"][data-i="' + i + '"]:not(:disabled)') || list.querySelector('button:not(:disabled)') || cart.querySelector('[data-cart-close]');
    next.focus({ preventScroll: true });
  });
  openers.forEach(function (b) { b.addEventListener('click', open); });
  all('[data-cart-close]').forEach(function (b) { b.addEventListener('click', function () { cart.close(); }); });
  cart.addEventListener('click', function (e) { if (e.target === cart) cart.close(); });
  ['wheel', 'touchmove'].forEach(function (n) { cart.addEventListener(n, function (e) { if (e.target === cart) e.preventDefault(); }, { passive: false }); });
  cart.querySelector('[data-cart-checkout]').addEventListener('click', function () { done.hidden = false; done.scrollIntoView({ block: 'nearest' }); });
  order.querySelector('[data-order-open]').addEventListener('click', function () { put(window.vantaPick); open(); });
  document.addEventListener('vanta:add', function (e) { put(e.detail); open(); });
  window.addEventListener('storage', function (e) { if (e.key === KEY) { load(); render(); } });
  load(); render();
  window.vantaCart = function () { return items; };
})();
