// 08–10. Вопросы, заказ и футер. Экран заказа показывает пару, выбранную в блоке цветов.
(function () {
  'use strict';
  /* ---------- Вопросы ---------- */
  document.querySelectorAll('[data-ask]').forEach(function (btn) {
    var row = btn.closest('.ask'), body = row.querySelector('.ask__body');
    var set = function (on) { row.classList.toggle('is-open', on); btn.setAttribute('aria-expanded', on); body.inert = !on; };
    set(row.classList.contains('is-open'));
    btn.addEventListener('click', function () { set(!row.classList.contains('is-open')); });
  });

  /* ---------- Заказ ---------- */
  var order = document.querySelector('[data-order]'), pics = [].slice.call(order.querySelectorAll('[data-order-pic]'));
  var dialog = document.querySelector('[data-order-dialog]');
  var fill = function (name, text) { document.querySelectorAll('[data-order-' + name + ']').forEach(function (el) { el.textContent = text; }); };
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
    fill('dealcolor', own ? pick.color : 'Пока не выбран');
    fill('dealname', own && pick.engraving ? '«' + pick.engraving + '»' : 'Без гравировки');
    fill('change', own ? 'Сменить цвет' : 'Выбрать цвет');
  }
  document.addEventListener('vanta:pick', function (e) { apply(e.detail); });
  apply(window.vantaPick);
  new IntersectionObserver(function (list, seen) {
    if (list[0].isIntersecting) { near = true; show(current); seen.disconnect(); }
  }, { rootMargin: '900px 0px' }).observe(order);

  order.querySelector('[data-order-open]').addEventListener('click', function () { dialog.showModal(); });
  dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
})();
