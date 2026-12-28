'use strict';
// 임시 아바타 모듈: 이 파일 하나만 고치면 화면 전체의 아바타가 바뀐다.
// Avatar.html(이름, { human, size, status }) → 문자열(SVG 또는 원)
//   human  : true면 꽃 같은 뚱뚱한 X 모양 픽셀에 눈(사람은 X, AI는 캐릭터로 구별). 눈이 배경과 닿으면 안 된다
//   size   : px (기본 36). 18, 20, 22, 42에서 읽히는지 avatar-lab.html로 확인한다.
//   status : 'on' | 'off' | 'warn' | undefined(표시 안 함). 색만 쓰지 않고 title로 글도 같이 넣는다.
(function () {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 이름 → 안정적인 숫자(같은 이름이면 늘 같은 모양과 색)
  function hash(s) { let h = 2166136261; for (const ch of String(s).toLowerCase()) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function rng(seed) { let x = seed || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
  // 줄마다 이어진 칸을 한 덩어리로 묶어 경로(path) 하나로 만든다. 칸마다 <rect>를 쓰는 것보다 글자 수와 화면 요소가 훨씬 적다
  function runs(rows) {
    let d = '';
    rows.forEach((row, y) => { for (const m of String(row).matchAll(/1+/g)) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`; });
    return d;
  }
  const N = 8; // 8x8 칸, 좌우 대칭
  // 이름별로 새로 뽑은 번호(서버가 저장). 있으면 모양과 색이 바뀐다
  let seeds = {};
  const key = (name) => (seeds[name] ? name + '~' + seeds[name] : name);
  function cells(name) {
    const r = rng(hash(key(name)));
    const g = Array.from({ length: N }, () => Array(N).fill(0));
    for (let y = 1; y < N - 1; y++) for (let x = 0; x < N / 2; x++) g[y][x] = r() < 0.62 ? 1 : 0;
    // 얼굴 자리는 항상 채운다. 눈(가로 1칸 x 세로 2칸, 사람 아바타와 같은 모양)의 둘레 8방향이 모두 몸이어야 하므로 눈 위아래 줄까지 채운다
    for (let y = 1; y <= 4; y++) for (let x = 1; x <= 3; x++) g[y][x] = 1;
    g[0][2] = r() < 0.5 ? 1 : 0; g[0][3] = 1; // 머리 위 돌기
    for (let y = 0; y < N; y++) for (let x = 0; x < N / 2; x++) g[y][N - 1 - x] = g[y][x];
    return g;
  }
  // 색: 밝기와 채도는 고정(진하고 선명하게), 색상만 이름마다 다르게
  const hue = (name) => hash(key(name) + '#') % 360;
  const color = (name) => `hsl(${hue(name)} 94% 52%)`;
  // 유리(리퀴드 글래스) 느낌: 모양은 그대로 픽셀이고, 색 위에 빛·그림자 덮개만 겹친다. 덮개는 문서에 한 번만 두고 모든 아바타가 같이 쓴다
  function defs() {
    if (document.getElementById('av-defs')) return;
    const d = document.createElement('div');
    d.id = 'av-defs'; d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = '<svg width="0" height="0"><defs>'
      + '<linearGradient id="av-hl" x1="0" y1="0" x2=".7" y2=".9"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".35" stop-color="#fff" stop-opacity=".3"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/></linearGradient>'
      + '<linearGradient id="av-sh" x1=".15" y1=".25" x2=".9" y2="1"><stop offset="0" stop-color="#2a1170" stop-opacity="0"/><stop offset="1" stop-color="#2a1170" stop-opacity=".34"/></linearGradient>'
      + '<linearGradient id="av-ir" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7ff5e6" stop-opacity=".3"/><stop offset=".5" stop-color="#7ff5e6" stop-opacity="0"/><stop offset="1" stop-color="#7a5cff" stop-opacity=".28"/></linearGradient>'
      + '<radialGradient id="av-bl" cx=".5" cy="1.05" r=".55"><stop offset="0" stop-color="#fff" stop-opacity=".4"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
      + '</defs></svg>';
    (document.body || document.documentElement).appendChild(d);
  }
  defs();
  const GLASS = () => ""; // 유리 덮개는 쓰지 않는다(납작하고 선명한 색)
  // 테두리: 몸 색을 밝게 푼 얇은 선을 몸 아래에 깔아 가장자리만 은은히 비치게 한다(색이 스며든 유리 테두리)
  const RIM = (name, body) => `<path fill="none" stroke="hsl(${hue(name)} 95% 86% / .95)" stroke-width=".24" stroke-linejoin="miter" d="${body}"/>`;
  const STATUS = { on: ['#2bac76', '온라인'], off: ['#9aa0aa', '오프라인'], wait: ['#e8912d', '오프라인'], warn: ['#e8912d', '못 받은 글 있음'] };
  function html(name, o = {}) {
    const size = o.size || 36, label = esc(name);
    // 사람과 AI 모두 칸 전체보다 12% 작게 그려서 가운데에 둔다
    const w = Math.round(size * 0.88), m = Math.round((size - w) / 2);
    let inner;
    if (o.human) {
      // 사람은 꽃 같은 뚱뚱한 X 모양 픽셀(7x7, 가운데가 두툼하고 네 모서리가 꽃잎). 색은 이름마다 다르다.
      // 눈(세로 2칸 x 가로 1칸) 둘레 8방향은 모두 몸이어야 한다. 배경과 닿는 눈은 만들지 않는다.
      const rows = ['0110110', '1111111', '1111111', '0111110', '1111111', '1111111', '0110110'];
      const body = runs(rows);
      inner = `<svg class="avatar-c" overflow="visible" style="margin:${m}px" width="${w}" height="${w}" viewBox="0 0 7 7" shape-rendering="crispEdges" role="img" aria-label="${label}">${RIM(name, body)}<path fill="${color(name)}" d="${body}"/>${GLASS(body)}<path class="eye" fill="#1c1c26" d="M2 2h1v2H2z"/><path class="eye" fill="#1c1c26" d="M4 2h1v2H4z"/></svg>`;
    } else {
      const g = cells(name), c = color(name);
      const body = runs(g.map((r) => r.join('')));
      inner = `<svg class="avatar-c" overflow="visible" style="margin:${m}px" width="${w}" height="${w}" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" role="img" aria-label="${label}">${RIM(name, body)}<path fill="${c}" d="${body}"/>${GLASS(body)}<path class="eye" fill="#1c1c26" d="M2 2h1v2H2z"/><path class="eye" fill="#1c1c26" d="M5 2h1v2H5z"/></svg>`;
    }
    // AI 가 방에 있는데 터미널에서 출근하지 않았으면 주황 점(사람의 오프라인은 회색)
    const st = o.status && STATUS[o.status === 'off' && !o.human ? 'wait' : o.status];
    const dot = st ? `<i class="avatar-s" title="${st[1]}" style="background:${st[0]};width:${Math.max(6, Math.round(size * 0.22))}px;height:${Math.max(6, Math.round(size * 0.22))}px"></i>` : '';
    return `<span class="avatar" style="width:${size}px;height:${size}px">${inner}${dot}</span>`;
  }
  window.Avatar = { html, color, setSeeds: (s) => { seeds = s || {}; }, get seeds() { return seeds; } };
})();
