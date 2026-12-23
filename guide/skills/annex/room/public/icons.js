'use strict';
// 선 아이콘(SVG)과 픽셀 이모지(외부 라이브러리·이미지 없음). 아바타처럼 네모 칸을 쌓아 그린다.
//   Icon.svg('phone', 24)  → 글자색(currentColor)을 따르는 선 아이콘 SVG 문자열
//   Icon.emoji('👍', 24)   → 여러 색인 반응용 이모지 SVG 문자열
(function () {
  const GE = 12; // 이모지(픽셀 그림)는 12칸
  // 아이콘: IBM Carbon(Apache-2.0, 32칸)에서 가져오고, 상자 모양 몇 개(image, copy, bookmark)는 Annex 모서리(두 칸 계단)와 네모 점을 넣어 그렸다. 원은 원 그대로 둔다
  // 자세한 출처와 라이선스는 fonts 폴더 옆 ICONS-LICENSE.txt
  const line = {
    panelopen: "<path d=\"M28,4H4C2.9,4,2,4.9,2,6v20c0,1.1,0.9,2,2,2h24c1.1,0,2-0.9,2-2V6C30,4.9,29.1,4,28,4z M10,26H4V6h6V26z M28,26H12v-9h10.2	l-3.6,3.6L20,22l6-6l-6-6l-1.4,1.4l3.6,3.6H12V6h16V26z\"/>",
    check: "<path d=\"M13 24 4 15 5.414 13.586 13 21.171 26.586 7.586 28 9 13 24z\"/>",
    at: "<path d=\"M16,3A12.92,12.92,0,0,0,3,16v1A13,13,0,0,0,16,30h7V28H16A11,11,0,0,1,5,17V16A10.94,10.94,0,0,1,16,5,10.64,10.64,0,0,1,27,16c0,3.59-1.4,5-3.66,5C21.76,21,21,19.71,21,18V10H19v1.94A3.84,3.84,0,0,0,15.5,10,5.48,5.48,0,0,0,10,15.44v2.12A5.48,5.48,0,0,0,15.5,23a4.28,4.28,0,0,0,4-2.46A4.35,4.35,0,0,0,23.41,23C26.48,23,29,21,29,16A12.72,12.72,0,0,0,16,3Zm3,14.56a3.5,3.5,0,0,1-7,0V15.44a3.5,3.5,0,0,1,7,0Z\"/>",
    image: "<path d=\"M19,14a3,3,0,1,0-3-3A3,3,0,0,0,19,14Zm0-4a1,1,0,1,1-1,1A1,1,0,0,1,19,10Z\"/><path d=\"M26,4H6A2,2,0,0,0,4,6V26a2,2,0,0,0,2,2H26a2,2,0,0,0,2-2V6A2,2,0,0,0,26,4Zm0,22H6V20l5-5,5.59,5.59a2,2,0,0,0,2.82,0L21,19l5,5Zm0-4.83-3.59-3.59a2,2,0,0,0-2.82,0L18,19.17l-5.59-5.59a2,2,0,0,0-2.82,0L6,17.17V6H26Z\"/>",
    up: "<path d=\"M16 4 6 14 7.41 15.41 15 7.83 15 28 17 28 17 7.83 24.59 15.41 26 14 16 4z\"/>",
    phone: "<path d=\"M22,4H10A2.002,2.002,0,0,0,8,6V28a2.0023,2.0023,0,0,0,2,2H22a2.0027,2.0027,0,0,0,2-2V6A2.0023,2.0023,0,0,0,22,4Zm0,2,0,2H10V6ZM10,28V10H22l0,18Z\"/>",
    panel: "<path d=\"M28,4H4C2.9,4,2,4.9,2,6v20c0,1.1,0.9,2,2,2h24c1.1,0,2-0.9,2-2V6C30,4.9,29.1,4,28,4z M10,26H4V6h6V26z M28,15H17.8	l3.6-3.6L20,10l-6,6l6,6l1.4-1.4L17.8,17H28v9H12V6h16V15z\"/>",
    menu: "<path d=\"M4 6H28V8H4z\"/><path d=\"M4 24H28V26H4z\"/><path d=\"M4 12H28V14H4z\"/><path d=\"M4 18H28V20H4z\"/>",
    download: "<path d=\"M26,24v4H6V24H4v4H4a2,2,0,0,0,2,2H26a2,2,0,0,0,2-2h0V24Z\"/><path d=\"M26 14 24.59 12.59 17 20.17 17 2 15 2 15 20.17 7.41 12.59 6 14 16 24 26 14z\"/>",
    smile: "<path d=\"M16,2A14,14,0,1,0,30,16,14,14,0,0,0,16,2Zm0,26A12,12,0,1,1,28,16,12,12,0,0,1,16,28Z\"/><path d=\"M11.5,11A2.5,2.5,0,1,0,14,13.5,2.48,2.48,0,0,0,11.5,11Z\"/><path d=\"M20.5,11A2.5,2.5,0,1,0,23,13.5,2.48,2.48,0,0,0,20.5,11Z\"/><path d=\"M16,24a8,8,0,0,0,6.85-3.89l-1.71-1a6,6,0,0,1-10.28,0l-1.71,1A8,8,0,0,0,16,24Z\"/>",
    reply: "<path d=\"M28.88,30a1,1,0,0,1-.88-.5A15.19,15.19,0,0,0,15,22v6a1,1,0,0,1-.62.92,1,1,0,0,1-1.09-.21l-12-12a1,1,0,0,1,0-1.42l12-12a1,1,0,0,1,1.09-.21A1,1,0,0,1,15,4v6.11a17.19,17.19,0,0,1,15,17,16.34,16.34,0,0,1-.13,2,1,1,0,0,1-.79.86ZM14.5,20A17.62,17.62,0,0,1,28,26,15.31,15.31,0,0,0,13.91,12,1,1,0,0,1,13,11V6.41L3.41,16,13,25.59V21a1,1,0,0,1,1-1h.54Z\"/>",
    bookmark: "<path d=\"M24,4V26.75l-7.1-3.59-.9-.45-.9.45L8,26.75V4H24m0-2H8A2,2,0,0,0,6,4V30L16,25,26,30V4A2,2,0,0,0,24,2Z\"/>",
    bookmarked: "<path d=\"M24,2H8A2,2,0,0,0,6,4V30l10-5.0538L26,30V4A2,2,0,0,0,24,2Z\"/>",
    close: "<path d=\"M17.4141 16 24 9.4141 22.5859 8 16 14.5859 9.4143 8 8 9.4141 14.5859 16 8 22.5859 9.4143 24 16 17.4141 22.5859 24 24 22.5859 17.4141 16z\"/>",
    plus: "<path d=\"M17 15 17 8 15 8 15 15 8 15 8 17 15 17 15 24 17 24 17 17 24 17 24 15z\"/>",
    copy: "<path d=\"M28,10V28H10V10H28m0-2H10a2,2,0,0,0-2,2V28a2,2,0,0,0,2,2H28a2,2,0,0,0,2-2V10a2,2,0,0,0-2-2Z\"/><path d=\"M4,18H2V4A2,2,0,0,1,4,2H18V4H4Z\"/>",
    clip: "<path d=\"M28.1,18.9L13.1,3.9c-2.5-2.6-6.6-2.6-9.2-0.1S1.3,10.5,3.9,13c0,0,0.1,0.1,0.1,0.1L6.8,16l1.4-1.4l-2.9-2.9 C3.6,10,3.6,7.1,5.3,5.4s4.6-1.8,6.3-0.1c0,0,0,0,0.1,0.1l14.9,14.9c1.8,1.7,1.8,4.6,0.1,6.3c-1.7,1.8-4.6,1.8-6.3,0.1 c0,0,0,0-0.1-0.1l-7.4-7.4c-1-1-0.9-2.6,0-3.5c1-0.9,2.5-0.9,3.5,0l4.1,4.1l1.4-1.4c0,0-4.2-4.2-4.2-4.2c-1.8-1.7-4.6-1.6-6.3,0.2 c-1.6,1.7-1.6,4.4,0,6.2l7.5,7.5c2.5,2.6,6.6,2.6,9.2,0.1S30.7,21.5,28.1,18.9C28.1,19,28.1,18.9,28.1,18.9L28.1,18.9z\"/>",
    chev: "<path d=\"M16 22 6 12 7.4 10.6 16 19.2 24.6 10.6 26 12z\"/>",
    userplus: "<path d=\"M32 14 28 14 28 10 26 10 26 14 22 14 22 16 26 16 26 20 28 20 28 16 32 16 32 14z\"/><path d=\"M12,4A5,5,0,1,1,7,9a5,5,0,0,1,5-5m0-2a7,7,0,1,0,7,7A7,7,0,0,0,12,2Z\"/><path d=\"M22,30H20V25a5,5,0,0,0-5-5H9a5,5,0,0,0-5,5v5H2V25a7,7,0,0,1,7-7h6a7,7,0,0,1,7,7Z\"/>",
    pin: "<path d=\"M28.59,13.31,30,11.9,20,2,18.69,3.42,19.87,4.6,8.38,14.32,6.66,12.61,5.25,14l5.66,5.68L2,28.58,3.41,30l8.91-8.91L18,26.75l1.39-1.42-1.71-1.71L27.4,12.13ZM16.26,22.2,9.8,15.74,21.29,6,26,10.71Z\"/>",
    bolt: "<path d=\"M11.61,29.92a1,1,0,0,1-.6-1.07L12.83,17H8a1,1,0,0,1-1-1.23l3-13A1,1,0,0,1,11,2H21a1,1,0,0,1,.78.37,1,1,0,0,1,.2.85L20.25,11H25a1,1,0,0,1,.9.56,1,1,0,0,1-.11,1l-13,17A1,1,0,0,1,12,30,1.09,1.09,0,0,1,11.61,29.92ZM17.75,13l2-9H11.8L9.26,15h5.91L13.58,25.28,23,13Z\"/>",
    pen: "<path d=\"M2 26H30V28H2z\"/><path d=\"M25.4,9c0.8-0.8,0.8-2,0-2.8c0,0,0,0,0,0l-3.6-3.6c-0.8-0.8-2-0.8-2.8,0c0,0,0,0,0,0l-15,15V24h6.4L25.4,9z M20.4,4L24,7.6 l-3,3L17.4,7L20.4,4z M6,22v-3.6l10-10l3.6,3.6l-10,10H6z\"/>",
    more: "<circle cx=\"8\" cy=\"16\" r=\"2\"/><circle cx=\"16\" cy=\"16\" r=\"2\"/><circle cx=\"24\" cy=\"16\" r=\"2\"/>",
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
    svg: (name, size = 24) => `<svg viewBox="0 0 32 32" width="${size}" height="${size}" fill="currentColor" aria-hidden="true" focusable="false">${line[name] || line.more}</svg>`,
    emoji: (key, size = 24) => svg(pix[key] || pix['👍'], size, (c) => pal[c] || '#888', GE),
    names: Object.keys(line),
    emojis: Object.keys(pix),
  };
  // HTML 속에 data-i="이름" 으로 적어 둔 자리를 아이콘으로 채운다
  document.querySelectorAll('[data-i]').forEach((el) => { el.innerHTML = window.Icon.svg(el.dataset.i, +el.dataset.s || 24); });
})();
