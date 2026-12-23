'use strict';
// 언어와 화면 색(밝게/어둡게/자동). 기본 언어는 영어. 한국어로 바꾸면 화면의 모든 글자(말풍선, 접근성 이름, 서버 안내 포함)를 사전(i18n-dict.js)으로 바꾼다.
//   I18n.tr('Close')  → 언어가 한국어면 '닫기', 영어면 그대로(한국어 이름이 들어오면 영어로)
//   I18n.set('lang', 'en'|'ko'), I18n.set('theme', 'auto'|'light'|'dark')
(function () {
  // 사전: 바뀌는 자리({0}, {1})가 없으면 글자 그대로, 있으면 모양(정규식)으로 맞춘다. 뒤에 적은 쌍이 한국어→영어에서 우선한다
  const DICT = window.I18N_DICT || [];
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const compile = (t) => { const keys = []; const re = new RegExp('^' + esc(t).replace(/\\\{(\d)\\\}/g, (m, n) => { keys.push(+n); return '(.+?)'; }) + '$'); return { re, keys }; };
  const exact = { en: new Map(), ko: new Map() }, pats = { en: [], ko: [] };
  for (const [en, ko] of DICT) {
    if (/\{\d\}/.test(en)) { pats.ko.push({ ...compile(en), out: ko }); pats.en.push({ ...compile(ko), out: en }); }
    else { exact.ko.set(en, ko); exact.en.set(ko, en); }
  }
  const lit = (p) => p.re.source.replace(/\(\.\+\?\)/g, '').length;
  pats.en.sort((x, y) => lit(y) - lit(x)); pats.ko.sort((x, y) => lit(y) - lit(x));
  const fill = (out, keys, m) => out.replace(/\{(\d)\}/g, (x, n) => { const at = keys.indexOf(+n); return at >= 0 ? m[at + 1] : x; });
  // to: 보여 줄 언어. 예) tr('Close') → 한국어면 '닫기'
  function trTo(s, to) {
    if (!s) return s;
    const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0], core = s.trim();
    if (!core) return s;
    if (exact[to].has(core)) return lead + exact[to].get(core) + tail;
    for (const p of pats[to]) { const m = p.re.exec(core); if (m) return lead + fill(p.out, p.keys, m) + tail; }
    return s;
  }
  const read = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
  let lang = read('lang', 'en');
  let theme = read('theme', 'auto');
  const root = document.documentElement;
  function apply() {
    root.lang = lang;
    if (theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);
    const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelectorAll('meta[name=theme-color]:not([data-dyn])').forEach((m) => m.remove());
    let m = document.querySelector('meta[name=theme-color][data-dyn]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; m.setAttribute('data-dyn', ''); document.head.appendChild(m); }
    m.content = dark ? '#0e0e10' : '#ffffff';
  }
  const tr = (s) => trTo(s, lang);
  function set(k, v) { if (k === 'lang') lang = v === 'en' ? 'en' : 'ko'; else theme = ['light', 'dark'].includes(v) ? v : 'auto'; try { localStorage.setItem(k, k === 'lang' ? lang : theme); } catch {} apply(); if (k === 'lang') all(); }
  // 화면 전체 번역: 글자 마디와 속성(placeholder, aria-label, title, data-tip, alt)을 바꾼다. 사람이 쓴 글(본문, 이름 등)은 건드리지 않는다
  const SKIP = 'script, style, textarea, input, .body, .quote, .ch:not(#actnav):not(#bmnav), .mem > span, .dm-n, .inv-n, .pf-id h2, #topic-b, .act-item .text, .pin-row, .sn-t, .sn-b, .bm-item .body, code, pre, .meta b, .kind, .rx span';
  const ATTRS = ['placeholder', 'aria-label', 'title', 'data-tip', 'alt'];
  let busy = false;
  const USER = '.body, .quote, #topic-b';
  function node(n) {
    if (n.nodeType === 3) { const p = n.parentElement; if (p && !p.closest(SKIP)) { const v = trTo(n.nodeValue, lang); if (v !== n.nodeValue) n.nodeValue = v; } return; }
    if (n.nodeType !== 1 || n.matches('script, style')) return;
    const field = n.matches('textarea, input');
    if (!n.closest(USER)) for (const a of ATTRS) {
      if (!n.hasAttribute(a) || (field && a !== 'placeholder' && a !== 'aria-label')) continue;
      const v = trTo(n.getAttribute(a), lang); if (v !== n.getAttribute(a)) n.setAttribute(a, v);
    }
    for (const c of n.childNodes) node(c);
  }
  function all() { if (!document.body) return; busy = true; try { node(document.body); document.title = document.title; } finally { busy = false; } }
  const obs = new MutationObserver((list) => {
    if (busy) return; busy = true;
    try {
      for (const m of list) {
        if (m.type === 'characterData') node(m.target);
        else if (m.type === 'attributes') node(m.target);
        else m.addedNodes.forEach(node);
      }
    } finally { busy = false; }
  });
  function start() { all(); obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS }); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', apply);
  apply();
  window.I18n = { tr, set, get lang() { return lang; }, get theme() { return theme; } };
})();
