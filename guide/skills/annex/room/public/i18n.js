'use strict';
// 언어와 화면 색(밝게/어둡게/자동). 글자 단위 번역은 말풍선(툴팁)과 접근성 이름에만 쓴다.
//   I18n.tr('Close')  → 언어가 한국어면 '닫기', 영어면 그대로(한국어 이름이 들어오면 영어로)
//   I18n.set('lang', 'en'|'ko'), I18n.set('theme', 'auto'|'light'|'dark')
(function () {
  const PAIRS = [
    ['Close', '닫기'], ['Attach photo', '사진 첨부'], ['Unpin', '고정 해제'], ['Send', '보내기'], ['Saved messages', '저장한 문구'],
    ['Reply', '답글'], ['Pin', '고정'], ['Pinned', '고정됨'], ['Open on phone', '휴대폰으로 열기'], ['Menu', '메뉴'], ['Invite AI', 'AI 초대'],
    ['Expand sidebar', '사이드바 펼치기'], ['Collapse sidebar', '사이드바 접기'], ['Edit', '수정'], ['Copy', '복사'],
    ['Choose recipient', '받는 사람 고르기'], ['Cancel invite', '초대 취소'], ['Bookmark', '북마크'], ['Add to Home Screen', '홈 화면에 추가'],
    ['Search', '검색'], ['Search AI', 'AI 검색'], ['My account', '내 계정'], ['Link', '링크'], ['Create channel', '채널 만들기'],
    ['Close thread', '스레드 닫기'], ['Activity filter', '활동 필터'], ['Channel menu', '채널 메뉴'], ['Pin channel', '채널 고정'], ['Unpin channel', '채널 고정 해제'], ['Add channel', '채널 추가'], ['Message', '메시지'],
    ['Recipient', '받는 사람'], ['QR code', 'QR 코드'], ['Remove photo', '사진 빼기'], ['View photo', '사진 보기'], ['View attached photo', '첨부한 사진 크게 보기'],
  ];
  const EN2KO = new Map(PAIRS), KO2EN = new Map(PAIRS.map(([e, k]) => [k, e]));
  const read = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
  let lang = read('lang', /^ko/i.test(navigator.language || '') ? 'ko' : 'en');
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
  // "Remove claudeX" 같은 이름이 붙은 문구
  function tr(s) {
    if (!s) return s;
    if (lang === 'ko') { if (EN2KO.has(s)) return EN2KO.get(s); const m = /^Remove (.+)$/.exec(s); return m ? m[1] + ' 빼기' : s; }
    if (KO2EN.has(s)) return KO2EN.get(s); const m = /^(.+) 빼기$/.exec(s); return m ? 'Remove ' + m[1] : s;
  }
  function set(k, v) { if (k === 'lang') lang = v === 'en' ? 'en' : 'ko'; else theme = ['light', 'dark'].includes(v) ? v : 'auto'; try { localStorage.setItem(k, k === 'lang' ? lang : theme); } catch {} apply(); }
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', apply);
  apply();
  window.I18n = { tr, set, get lang() { return lang; }, get theme() { return theme; } };
})();
