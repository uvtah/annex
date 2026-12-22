'use strict';
// 선 아이콘(SVG)과 픽셀 이모지(외부 라이브러리·이미지 없음). 아바타처럼 네모 칸을 쌓아 그린다.
//   Icon.svg('phone', 24)  → 글자색(currentColor)을 따르는 선 아이콘 SVG 문자열
//   Icon.emoji('👍', 24)   → 여러 색인 반응용 이모지 SVG 문자열
(function () {
  const GE = 12; // 이모지(픽셀 그림)는 12칸
  // 선 아이콘(24칸 기준, 네모진 끝과 모서리). 가운데는 12,12
  const line = {
    at: '<path d="M16 8v5a2.5 2.5 0 0 0 5 0v-1a9 9 0 1 0-3.5 7.1"/><circle cx="12" cy="12" r="4"/>',
    image: '<rect x="3" y="4" width="18" height="16"/><path d="M3 17l5-5 4 4 3-3 6 6"/><path d="M8 8.5h.01"/>',
    up: '<path d="M12 20V5M5 12l7-7 7 7"/>',
    phone: '<rect x="7" y="2" width="10" height="20"/><path d="M11 18h2"/>',
    panel: '<rect x="3" y="4" width="18" height="16"/><path d="M9 4v16"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    react: '<circle cx="10" cy="14" r="7.5"/><path d="M7.5 12.5h.01M12.5 12.5h.01M6.8 16.2c.9 1.3 1.9 1.8 3.2 1.8s2.3-.5 3.2-1.8M19 2v6M16 5h6"/>',
    reply: '<path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    bookmark: '<path d="M6 3h12v18l-6-4.5L6 21z"/>',
    bookmarked: '<path d="M6 3h12v18l-6-4.5L6 21z" fill="currentColor"/>',
    close: '<path d="M5 5l14 14M19 5L5 19"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  };
  const pal = { y: '#d4e157', k: '#24242a', r: '#e5557a', o: '#f5a742', p: '#a24fd8', w: '#f4f4f7', c: '#4dd0e1', g: '#4cc38a', b: '#6f8cff' };
  const pix = {
    '👍': ['....yy......', '....yyy.....', '....yyy.....', '....yyyy....', '.yyyyyyyyyy.', '.yyyyyyyyyyy', '.yyyyyyyyyyy', '.yyyyyyyyyy.', '.yyyyyyyyyyy', '.yyyyyyyyyy.', '.yyyyyyyyy..', '............'],
    '❤️': ['............', '.rrrr..rrrr.', 'rrrrrrrrrrrr', 'rrwrrrrrrrrr', 'rwrrrrrrrrrr', 'rrrrrrrrrrrr', '.rrrrrrrrrr.', '..rrrrrrrr..', '...rrrrrr...', '....rrrr....', '.....rr.....', '............'],
    '😂': ['............', '..yyyyyyyy..', '.yyyyyyyyyy.', 'yyykyyykyyyy', 'yyykyyykyyyy', 'yyyyyyyyyyyy', 'yykkkkkkkkyy', 'yykwwwwwwkyy', '.yykwwwwkyy.', '..yykkkkyy..', '...yyyyyy...', '............'],
    '🎉': ['..........p.','.o.....c..p.','...o........','o.o.....g...','.ooo........','..ooo.......','...oooo..b..','....ooooo...','.....ooooo..','......ooooo.','............','............'],
    '🙏': ['.....yy.....','....yyyy....','...yyyyyy...','...yyyyyy...','..yyyykyyy..','..yyyykyyy..','..yyyykyyy..','.yyyyykyyyy.','..bbbbbbbb..','..bbbbbbbb..','............','............'],
    '👀': ['............', '............', '.wwwww.wwwww', 'wwwwwwwwwwww', 'wwwkwwwwwkww', 'wwwkwwwwwkww', 'wwwwwwwwwwww', '.wwwww.wwwww', '............', '............', '............', '............'],
  };
  const fix = (rows, g) => rows.map((r) => (r + '.............').slice(0, g));
  function svg(rows, size, colorOf, G) {
    // 같은 색 칸을 줄마다 이어 붙여 경로 하나로 만든다(파일·화면 요소를 줄이려고)
    const byColor = {};
    fix(rows, G).forEach((row, y) => {
      let x = 0;
      while (x < G) {
        const c = row[x];
        if (c === '.' || c === ' ') { x++; continue; }
        let e = x; while (e < G && row[e] === c) e++;
        (byColor[colorOf(c)] = byColor[colorOf(c)] || []).push(`M${x} ${y}h${e - x}v1h-${e - x}z`);
        x = e;
      }
    });
    const d = Object.entries(byColor).map(([col, p]) => `<path d="${p.join('')}" fill="${col}"/>`).join('');
    const px = G * Math.max(1, Math.round(size / 12)); // 칸 하나가 정수 픽셀이 되게
    return `<svg viewBox="0 0 ${G} ${G}" width="${px}" height="${px}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${d}</svg>`;
  }
  window.Icon = {
    svg: (name, size = 24) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">${line[name] || line.more}</svg>`,
    emoji: (key, size = 24) => svg(pix[key] || pix['👍'], size, (c) => pal[c] || '#888', GE),
    names: Object.keys(line),
    emojis: Object.keys(pix),
  };
  // HTML 속에 data-i="이름" 으로 적어 둔 자리를 아이콘으로 채운다
  document.querySelectorAll('[data-i]').forEach((el) => { el.innerHTML = window.Icon.svg(el.dataset.i, +el.dataset.s || 24); });
})();
