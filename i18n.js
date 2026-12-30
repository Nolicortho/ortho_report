/* 中英文切換。每段文字都是一對：['English', '中文']。
   文字寫在元素的 data-en／data-zh 上，切換時整頁重新套一次，所以開著的病人、縮放、畫的線都不會動。
   瀏覽器只記住選了哪個語言（reportLang），沒有病人資料。 */
(function () {
  const KEY = 'reportLang', ATTRS = ['title', 'aria-label', 'alt', 'placeholder'], subs = [];
  let lang = 'en';
  try { if (localStorage.getItem(KEY) === 'zh') lang = 'zh'; } catch (e) { /* 瀏覽器不給存就用英文 */ }

  const t = p => (Array.isArray(p) ? p[lang === 'en' ? 0 : 1] : p == null ? '' : String(p));
  // 把一對文字放進元素；attr 不填＝元素的文字，也可以是 title、aria-label、alt
  function set(el, pair, attr) {
    const end = attr ? '-' + attr : '';
    if (Array.isArray(pair)) { el.setAttribute('data-en' + end, pair[0]); el.setAttribute('data-zh' + end, pair[1]); }
    else { el.removeAttribute('data-en' + end); el.removeAttribute('data-zh' + end); }
    if (attr) el.setAttribute(attr, t(pair)); else el.textContent = t(pair);
    return el;
  }
  function apply() {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
    document.querySelectorAll('[data-en]').forEach(e => { e.textContent = e.getAttribute('data-' + lang); });
    ATTRS.forEach(a => document.querySelectorAll(`[data-en-${a}]`).forEach(e => e.setAttribute(a, e.getAttribute(`data-${lang}-${a}`))));
  }
  function toggle() {
    lang = lang === 'en' ? 'zh' : 'en';
    try { localStorage.setItem(KEY, lang); } catch (e) { /* 下次再選一次 */ }
    apply(); subs.forEach(f => f(lang));
  }
  window.I18N = { t, set, toggle, onChange: f => subs.push(f), get lang() { return lang; } };
  apply();
})();
