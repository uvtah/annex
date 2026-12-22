'use strict';
// 굴절(리퀴드 글래스) 시험: 40px 둥근 버튼의 가장자리에서 뒤쪽 화면이 휘어 보이게 한다.
// 방식(SVG feDisplacementMap + backdrop-filter:url())과 변위 지도는 MIT 라이선스 공개 스킬(liquid-glass)의 기법을 따랐고,
// 크롬 계열 데스크톱에서만 켠다(사파리·아이폰은 흐림 유리 그대로). 끄려면 localStorage lg = off.
(function () {
  const ua = navigator.userAgent;
  const ok = /Chrome\//.test(ua) && !/iPhone|iPad|CriOS|EdgiOS|FxiOS|Android/.test(ua) && localStorage.getItem('lg') !== 'off';
  if (!ok) return;
  const MAP = 'data:image/png;base64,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';
  const d = document.createElement('div');
  d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  d.innerHTML = '<svg width="0" height="0"><defs><filter id="lg-40" color-interpolation-filters="sRGB" x="0" y="0" width="40" height="40" filterUnits="userSpaceOnUse">'
    + '<feImage href="' + MAP + '" x="0" y="0" width="40" height="40" preserveAspectRatio="none" result="m"/>'
    + '<feDisplacementMap in="SourceGraphic" in2="m" scale="-34" xChannelSelector="R" yChannelSelector="G"/></filter></defs></svg>';
  document.body.appendChild(d);

  // 알약(입력창, 검색, 연결 상태)은 크기가 제각각이라, 크기를 잴 때마다 그 크기에 맞는 변위 지도를 캔버스로 그려 필터를 만든다
  const svg = d.firstChild.querySelector('defs'), made = new Map();
  function mapUri(w, h, r) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), im = x.createImageData(w, h), bezel = Math.min(r, 18);
    const hx = w / 2, hy = h / 2, ix = hx - r, iy = hy - r;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = i + 0.5 - hx, py = j + 0.5 - hy, qx = Math.abs(px) - ix, qy = Math.abs(py) - iy;
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; // 안쪽이면 음수
      let nx = 0, ny = 0;
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = Math.sign(px) * qx / l; ny = Math.sign(py) * qy / l; }
      else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const t = Math.max(0, 1 + out / bezel), k = t * t; // 가장자리에서 1, 안쪽으로 갈수록 0
      const o = (j * w + i) * 4; im.data[o] = 128 + nx * k * 127; im.data[o + 1] = 128 + ny * k * 127; im.data[o + 2] = 128; im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }
  function fit(el) {
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (w < 8 || h < 8) return;
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || h / 2, h / 2), id = 'lg-' + w + 'x' + h;
    if (!made.has(id)) {
      if (made.size > 40) { const k = made.keys().next().value; document.getElementById(k)?.remove(); made.delete(k); }
      const f = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
      f.id = id; f.setAttribute('filterUnits', 'userSpaceOnUse'); f.setAttribute('x', 0); f.setAttribute('y', 0); f.setAttribute('width', w); f.setAttribute('height', h); f.setAttribute('color-interpolation-filters', 'sRGB');
      f.innerHTML = '<feImage href="' + mapUri(w, h, r) + '" x="0" y="0" width="' + w + '" height="' + h + '" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="-30" xChannelSelector="R" yChannelSelector="G"/>';
      svg.appendChild(f); made.set(id, 1);
    }
    const v = 'blur(2px) url(#' + id + ') saturate(190%)';
    el.style.webkitBackdropFilter = v; el.style.backdropFilter = v;
  }
  const ro = new ResizeObserver((list) => list.forEach((e) => fit(e.target)));
  document.querySelectorAll('#t, #rt, .search input, #live').forEach((el) => ro.observe(el));
  // 글 아래 버튼(Reply, Bookmark)은 목록이 다시 그려질 때마다 새로 생기므로, 새로 생긴 것만 찾아서 지켜본다
  const seen = () => document.querySelectorAll('.tools button:not([data-lg])').forEach((b) => { b.dataset.lg = '1'; ro.observe(b); });
  new MutationObserver(seen).observe(document.body, { childList: true, subtree: true });
  seen();
  document.documentElement.classList.add('lg');
})();
