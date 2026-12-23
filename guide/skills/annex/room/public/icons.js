'use strict';
// 선 아이콘(SVG)과 픽셀 이모지(외부 라이브러리·이미지 없음). 아바타처럼 네모 칸을 쌓아 그린다.
//   Icon.svg('phone', 24)  → 글자색(currentColor)을 따르는 선 아이콘 SVG 문자열
//   Icon.emoji('👍', 24)   → 여러 색인 반응용 이모지 SVG 문자열
(function () {
  const GE = 12; // 이모지(픽셀 그림)는 12칸
  // 선 아이콘(24칸 기준, 네모진 끝과 모서리). 가운데는 12,12
  const line = {
    at: '<path d="M16 8v5a2.5 2.5 0 0 0 5 0v-1a9 9 0 1 0-3.5 7.1"/><circle cx="12" cy="12" r="4"/>',
    image: '<rect x="3" y="4" width="18" height="16"/><path d="M3.5 16.5l4.5-4.5 4 4 3-3 5.5 5.5"/><path d="M8 8.5h.01"/>',
    up: '<path d="M12 20V5M5 12l7-7 7 7"/>',
    phone: '<rect x="7" y="2" width="10" height="20"/><path d="M11 18h2"/>',
    panel: '<rect x="3" y="4" width="18" height="16"/><path d="M9 4v16"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    smile: '<circle cx="12" cy="12" r="8"/><path d="M9.5 10.5h.01M14.5 10.5h.01M8.5 14.5c1 1.5 2.2 2 3.5 2s2.5-.5 3.5-2"/>',
    reply: '<path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    bookmark: '<path d="M6 3h12v18l-6-4.5L6 21z"/>',
    bookmarked: '<path d="M6 3h12v18l-6-4.5L6 21z" fill="currentColor"/>',
    close: '<path d="M5 5l14 14M19 5L5 19"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    copy: '<rect x="9" y="9" width="10" height="10" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/>',
    clip: '<path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 8"/>',
    chev: '<path d="M7 10l5 5 5-5"/>',
    userplus: '<circle cx="9" cy="8" r="3.5"/><path d="M3 19c0-3.6 2.7-6 6-6s6 2.4 6 6"/><path d="M18.5 8v6M15.5 11h6"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
    bolt: '<path d="M13 4 6 13h6l-1 7 7-10h-6z"/>',
    pen: '<path d="M5 19l1-4L16 5l3 3L9 18z"/><path d="M14 7l3 3"/>',
    more: '<circle cx="5" cy="12" r="1.25" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.25" fill="currentColor" stroke="none"/>',
  };
  // 맞춤표: 이름 → [배율, 가로 이동, 세로 이동]. 24칸 판 안에서 그림이 16×16 안쪽 영역(4~20)에 꽉 차고 한가운데(12,12)에 오도록 계산한 값
  const fit = {"clip":[0.914,1.49,1.26],"chev":[1,0,0],"at":[0.8056,2.333,2.349],"image":[0.8056,2.333,2.333],"up":[0.9667,0.4,-0.083],"phone":[0.725,3.3,3.3],"panel":[0.8056,2.333,2.333],"menu":[0.9062,1.125,1.125],"download":[0.9062,1.125,1.125],"smile":[0.9062,1.125,1.125],"reply":[0.9062,1.125,1.125],"bookmark":[0.8056,2.333,2.333],"bookmarked":[0.8056,2.333,2.333],"close":[1.0357,-0.429,-0.429],"plus":[1.0357,-0.429,-0.429],"more":[1,0,0],"bolt":[1,0,0],"pin":[1,0,0],"userplus":[1,-0.25,0],"copy":[1,0,0],"pen":[1,0,0]};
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
    svg: (name, size = 24) => { const f = fit[name] || fit.more; return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false"><g transform="translate(${f[1]} ${f[2]}) scale(${f[0]})" stroke-width="${(1.25 / f[0]).toFixed(3)}">${line[name] || line.more}</g></svg>`; },
    emoji: (key, size = 24) => svg(pix[key] || pix['👍'], size, (c) => pal[c] || '#888', GE),
    names: Object.keys(line),
    emojis: Object.keys(pix),
  };
  // HTML 속에 data-i="이름" 으로 적어 둔 자리를 아이콘으로 채운다
  document.querySelectorAll('[data-i]').forEach((el) => { el.innerHTML = window.Icon.svg(el.dataset.i, +el.dataset.s || 24); });
})();
