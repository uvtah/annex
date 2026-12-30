'use strict';
// 선 아이콘(SVG)과 픽셀 이모지(외부 라이브러리·이미지 없음). 아바타처럼 네모 칸을 쌓아 그린다.
//   Icon.svg('phone', 24)  → 글자색(currentColor)을 따르는 선 아이콘 SVG 문자열
//   Icon.emoji('👍', 24)   → 여러 색인 반응용 이모지 SVG 문자열
(function () {
  const GE = 12; // 이모지(픽셀 그림)는 12칸
  // 아이콘: IBM Carbon(Apache-2.0, 32칸)에서 가져오고, 상자 모양 몇 개(image, copy, bookmark)는 Annex 모서리(두 칸 계단)와 네모 점을 넣어 그렸다. 원은 원 그대로 둔다
  // 자세한 출처와 라이선스는 fonts 폴더 옆 ICONS-LICENSE.txt
  const line = {
    panelopen: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"4\" width=\"24\" height=\"24\" rx=\"6\"/><path d=\"M13 4v24\"/><path d=\"M18 12l4 4-4 4\"/></g>",
    play: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 7.5v17a1.5 1.5 0 0 0 2.3 1.3l13.4-8.5a1.5 1.5 0 0 0 0-2.6L11.3 6.2A1.5 1.5 0 0 0 9 7.5z\"/></g>",
    copycmd: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"5\" y=\"5\" width=\"15\" height=\"15\" rx=\"3\"/><path d=\"M25 12a3 3 0 0 1 2 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-2\"/></g>",
    check: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M7 17l6 6 12-13\"/></g>",
    at: "<g stroke=\"currentColor\" stroke-width=\"0.5\" stroke-linejoin=\"round\"><path d=\"M16,3A12.92,12.92,0,0,0,3,16v1A13,13,0,0,0,16,30h7V28H16A11,11,0,0,1,5,17V16A10.94,10.94,0,0,1,16,5,10.64,10.64,0,0,1,27,16c0,3.59-1.4,5-3.66,5C21.76,21,21,19.71,21,18V10H19v1.94A3.84,3.84,0,0,0,15.5,10,5.48,5.48,0,0,0,10,15.44v2.12A5.48,5.48,0,0,0,15.5,23a4.28,4.28,0,0,0,4-2.46A4.35,4.35,0,0,0,23.41,23C26.48,23,29,21,29,16A12.72,12.72,0,0,0,16,3Zm3,14.56a3.5,3.5,0,0,1-7,0V15.44a3.5,3.5,0,0,1,7,0Z\"/></g>",
    image: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"4\" width=\"24\" height=\"24\" rx=\"6\"/><path d=\"M9 22l4-4 5 5 3-3 4 4\"/><circle cx=\"21\" cy=\"11\" r=\"1.5\"/></g>",
    up: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M16 26V7\"/><path d=\"M8 15l8-8 8 8\"/></g>",
    phone: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"7\" y=\"4\" width=\"18\" height=\"24\" rx=\"5\"/><path d=\"M14 23h4\"/></g>",
    panel: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"4\" width=\"24\" height=\"24\" rx=\"6\"/><path d=\"M13 4v24\"/><path d=\"M22 12l-4 4 4 4\"/></g>",
    menu: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 9h20M6 16h20M6 23h20\"/></g>",
    download: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M16 5v15\"/><path d=\"M9 14l7 7 7-7\"/><path d=\"M6 27h20\"/></g>",
    smile: "<g stroke=\"currentColor\" stroke-width=\"0.5\" stroke-linejoin=\"round\"><path d=\"M16,2A14,14,0,1,0,30,16,14,14,0,0,0,16,2Zm0,26A12,12,0,1,1,28,16,12,12,0,0,1,16,28Z\"/><path d=\"M11.5,11A2.5,2.5,0,1,0,14,13.5,2.48,2.48,0,0,0,11.5,11Z\"/><path d=\"M20.5,11A2.5,2.5,0,1,0,23,13.5,2.48,2.48,0,0,0,20.5,11Z\"/><path d=\"M16,24a8,8,0,0,0,6.85-3.89l-1.71-1a6,6,0,0,1-10.28,0l-1.71,1A8,8,0,0,0,16,24Z\"/></g>",
    reply: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M13 7 5 14l8 7\"/><path d=\"M5 14h12a9 9 0 0 1 9 9v2\"/></g>",
    bookmark: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v21l-8-5-8 5z\"/></g>",
    bookmarked: "<g fill=\"currentColor\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v21l-8-5-8 5z\"/></g>",
    close: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 9l14 14M23 9 9 23\"/></g>",
    plus: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M16 7v18M7 16h18\"/></g>",
    copy: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"13\" y=\"13\" width=\"15\" height=\"15\" rx=\"4\"/><path d=\"M22 8a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4\"/></g>",
    clip: "<g stroke=\"currentColor\" stroke-width=\"0.5\" stroke-linejoin=\"round\"><path d=\"M28.1,18.9L13.1,3.9c-2.5-2.6-6.6-2.6-9.2-0.1S1.3,10.5,3.9,13c0,0,0.1,0.1,0.1,0.1L6.8,16l1.4-1.4l-2.9-2.9 C3.6,10,3.6,7.1,5.3,5.4s4.6-1.8,6.3-0.1c0,0,0,0,0.1,0.1l14.9,14.9c1.8,1.7,1.8,4.6,0.1,6.3c-1.7,1.8-4.6,1.8-6.3,0.1 c0,0,0,0-0.1-0.1l-7.4-7.4c-1-1-0.9-2.6,0-3.5c1-0.9,2.5-0.9,3.5,0l4.1,4.1l1.4-1.4c0,0-4.2-4.2-4.2-4.2c-1.8-1.7-4.6-1.6-6.3,0.2 c-1.6,1.7-1.6,4.4,0,6.2l7.5,7.5c2.5,2.6,6.6,2.6,9.2,0.1S30.7,21.5,28.1,18.9C28.1,19,28.1,18.9,28.1,18.9L28.1,18.9z\"/></g>",
    chev: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 11l8 8 8-8\"/></g>",
    userplus: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"11\" r=\"4.5\"/><path d=\"M3 27a9 9 0 0 1 18 0\"/><path d=\"M26 6v8M22 10h8\"/></g>",
    pin: "<g stroke=\"currentColor\" stroke-width=\"0.5\" stroke-linejoin=\"round\"><path d=\"M28.59,13.31,30,11.9,20,2,18.69,3.42,19.87,4.6,8.38,14.32,6.66,12.61,5.25,14l5.66,5.68L2,28.58,3.41,30l8.91-8.91L18,26.75l1.39-1.42-1.71-1.71L27.4,12.13ZM16.26,22.2,9.8,15.74,21.29,6,26,10.71Z\"/></g>",
    bolt: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M19 4 7 17h8l-2 11 12-14h-8z\"/></g>",
    pen: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 26l1.2-6L21 6.2a3 3 0 0 1 4.2 0l.6.6a3 3 0 0 1 0 4.2L12 24.8z\"/></g>",
    refresh: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M26 16a10 10 0 1 1-3-7.1\"/><path d=\"M25 4v6h-6\"/></g>",
    eye: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 16s5-9 13-9 13 9 13 9-5 9-13 9-13-9-13-9z\"/><circle cx=\"16\" cy=\"16\" r=\"4\"/></g>",
    shuffle: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 9h5c7 0 7 14 14 14h5\"/><path d=\"M4 23h5c3 0 4.5-2.5 6-5.5M17 14.5c1.5-3 3-5.5 6-5.5h5\"/><path d=\"M24 5l4 4-4 4M24 19l4 4-4 4\"/></g>",
    trash: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 8h22\"/><path d=\"M12 8V5h8v3\"/><path d=\"M8 8l1.3 19h13.4L24 8\"/></g>",
    search: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"14\" cy=\"14\" r=\"8.5\"/><path d=\"M20 20l7 7\"/></g>",
    terminal: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4,6H28V26H4Z\"/><path d=\"M9,12l4,4-4,4M16,21h7\"/></g>",
    more: "<g fill=\"currentColor\"><circle cx=\"7\" cy=\"16\" r=\"1.9\"/><circle cx=\"16\" cy=\"16\" r=\"1.9\"/><circle cx=\"25\" cy=\"16\" r=\"1.9\"/></g>",
  };

  const pal = { y: '#d4e157', k: '#24242a', r: '#e5557a', o: '#f5a742', p: '#a24fd8', w: '#f4f4f7', c: '#4dd0e1', g: '#4cc38a', b: '#6f8cff' };
  const pix = {
    '✅': ['............','.gggggggggg.','.gggggggggg.','.gggggggggg.','.ggggggggwg.','.gggggggwgg.','.ggwgggwggg.','.gggwgwgggg.','.ggggwggggg.','.gggggggggg.','.gggggggggg.','............'],
    '❌': ['............','.rrrrrrrrrr.','.rrrrrrrrrr.','.rrwrrrrwrr.','.rrrwrrwrrr.','.rrrrwwrrrr.','.rrrrwwrrrr.','.rrrwrrwrrr.','.rrwrrrrwrr.','.rrrrrrrrrr.','.rrrrrrrrrr.','............'],
    '🔥': ['.....o......','....oo......','....ooo..o..','...oooo.oo..','..ooooooooo.','..oooyyyooo.','.oooyyyyyoo.','.ooyyyyyyoo.','.ooyyyyyyoo.','..ooyyyyoo..','...oooooo...','............'],
    '⚠️': ['............','.....yy.....','.....yy.....','....yyyy....','....ykky....','...yykkyy...','...yykkyy...','..yyyyyyyy..','..yyykkyyy..','.yyyyyyyyyy.','.yyyyyyyyyy.','............'],
    '😊': ['............','..yyyyyyyy..','.yyyyyyyyyy.','yyyykyykyyyy','yyyykyykyyyy','yyyyyyyyyyyy','ykyyyyyyyyky','yykyyyyyykyy','.yykkkkkkyy.','..yyyyyyyy..','............','............'],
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
    const px = size;
    return `<svg viewBox="0 0 ${G} ${G}" width="${px}" height="${px}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${d}</svg>`;
  }
  const NAME = { '👍': 'Thumbs up', '❤️': 'Heart', '😂': 'Laugh', '🎉': 'Party', '🙏': 'Thanks', '👀': 'Eyes', '✅': 'Done', '❌': 'No', '🔥': 'Fire', '⚠️': 'Warning', '😊': 'Smile' };
  const ALIAS = { '❤': '❤️', '⚠': '⚠️' };
  const keys = [...Object.keys(NAME), ...Object.keys(ALIAS)].sort((a, b) => b.length - a.length);
  const EMO_RE = new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  window.Icon = {
    // 글 속의 이모지 글자를 픽셀 그림으로 바꾼다(저장되는 글은 그대로 글자라 AI도 읽는다). 이미 HTML로 바꾼 글에 쓴다
    emojify: (html, size = 20) => html.replace(EMO_RE, (m) => { const k = ALIAS[m] || m; return `<span class="emo" role="img" aria-label="${NAME[k]}">${window.Icon.emoji(k, size)}</span>`; }),
    emojiName: (k) => NAME[k] || k,
    EMOJIS: Object.keys(NAME),
    svg: (name, size = 24) => { const px = size >= 24 ? size - 4 : size - 2; return `<svg viewBox="0 0 32 32" width="${px}" height="${px}" fill="currentColor" aria-hidden="true" focusable="false">${line[name] || line.more}</svg>`; },
    emoji: (key, size = 24) => svg(pix[key] || pix['👍'], size, (c) => pal[c] || '#888', GE),
    names: Object.keys(line),
    emojis: Object.keys(pix),
  };
  // HTML 속에 data-i="이름" 으로 적어 둔 자리를 아이콘으로 채운다
  document.querySelectorAll('[data-i]').forEach((el) => { el.innerHTML = window.Icon.svg(el.dataset.i, +el.dataset.s || 24); });
})();
