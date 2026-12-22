'use strict';
// 임시 아바타 모듈: 이 파일 하나만 고치면 화면 전체의 아바타가 바뀐다.
// Avatar.html(이름, { human, size, status }) → 문자열(SVG 또는 원)
//   human  : true면 꽃 같은 뚱뚱한 X 모양 픽셀에 눈(사람은 X, AI는 캐릭터로 구별). 눈이 배경과 닿으면 안 된다
//   size   : px (기본 36). 18, 20, 22, 42에서 읽히는지 avatar-lab.html로 확인한다.
//   status : 'on' | 'off' | 'warn' | undefined(표시 안 함). 색만 쓰지 않고 title로 글도 같이 넣는다.
(function () {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 이름 → 안정적인 숫자(같은 이름이면 늘 같은 모양과 색)
  function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function rng(seed) { let x = seed || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
  const N = 8; // 8x8 칸, 좌우 대칭
  function cells(name) {
    const r = rng(hash(name));
    const g = Array.from({ length: N }, () => Array(N).fill(0));
    for (let y = 1; y < N - 1; y++) for (let x = 0; x < N / 2; x++) g[y][x] = r() < 0.62 ? 1 : 0;
    // 얼굴 자리는 항상 채운다. 눈(가로 1칸 x 세로 2칸, 사람 아바타와 같은 모양)의 둘레 8방향이 모두 몸이어야 하므로 눈 위아래 줄까지 채운다
    for (let y = 1; y <= 4; y++) for (let x = 1; x <= 3; x++) g[y][x] = 1;
    g[0][2] = r() < 0.5 ? 1 : 0; g[0][3] = 1; // 머리 위 돌기
    for (let y = 0; y < N; y++) for (let x = 0; x < N / 2; x++) g[y][N - 1 - x] = g[y][x];
    return g;
  }
  // 색: 밝기와 채도는 거의 고정, 색상만 이름마다 다르게(서로 튀지 않게)
  const hue = (name) => hash(name + '#') % 360;
  const color = (name) => `hsl(${hue(name)} 68% 58%)`;
  const STATUS = { on: ['#2bac76', '접속 중'], off: ['#9aa0aa', '접속 안 함'], warn: ['#e8912d', '못 받은 글 있음'] };
  function html(name, o = {}) {
    const size = o.size || 36, label = esc(name);
    // 사람과 AI 모두 칸 전체보다 12% 작게 그려서 가운데에 둔다
    const w = Math.round(size * 0.88), m = Math.round((size - w) / 2);
    let inner;
    if (o.human) {
      // 사람은 꽃 같은 뚱뚱한 X 모양 픽셀(7x7, 가운데가 두툼하고 네 모서리가 꽃잎). 색은 이름마다 다르다.
      // 눈(세로 2칸 x 가로 1칸) 둘레 8방향은 모두 몸이어야 한다. 배경과 닿는 눈은 만들지 않는다.
      const rows = ['0110110', '1111111', '1111111', '0111110', '1111111', '1111111', '0110110'];
      let rects = '';
      rows.forEach((row, y) => { [...row].forEach((c, x) => { if (c === '1') rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`; }); });
      inner = `<svg class="avatar-c" style="margin:${m}px" width="${w}" height="${w}" viewBox="0 0 7 7" shape-rendering="crispEdges" role="img" aria-label="${label}"><g fill="${color(name)}">${rects}</g><g fill="#24242a"><rect x="2" y="2" width="1" height="2"/><rect x="4" y="2" width="1" height="2"/></g></svg>`;
    } else {
      const g = cells(name), c = color(name);
      let rects = '';
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (g[y][x]) rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
      inner = `<svg class="avatar-c" style="margin:${m}px" width="${w}" height="${w}" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" role="img" aria-label="${label}"><g fill="${c}">${rects}</g><g fill="#24242a"><rect x="2" y="2" width="1" height="2"/><rect x="5" y="2" width="1" height="2"/></g></svg>`;
    }
    const st = o.status && STATUS[o.status];
    const dot = st ? `<i class="avatar-s" title="${st[1]}" style="background:${st[0]};width:${Math.max(7, Math.round(size * 0.3))}px;height:${Math.max(7, Math.round(size * 0.3))}px"></i>` : '';
    return `<span class="avatar" style="width:${size}px;height:${size}px">${inner}${dot}</span>`;
  }
  window.Avatar = { html, color };
})();
