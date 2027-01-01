'use strict';
const $ = (id) => document.getElementById(id);
let me = null, team = null, members = [], lastSig = '', query = '';
let statusOf = {}, topics = {}, topicEdit = false; // AI 작업 상태(이름 → {text, at})
let dm = null; // 개인 채팅 보기: { name, tab }. 지금 채널에서 그 사람과 주고받은 글만 모아 본다
const KIND = { 'claude-code': 'claude', codex: 'codex', gemini: 'gemini', antigravity: 'agy', copilot: 'copilot', opencode: 'opencode' };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const colors = ['#e5484d','#f76b15','#d6a100','#30a46c','#12a594','#3e63dd','#8e4ec6','#d6409f'];
const colorOf = (n) => colors[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % colors.length];
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (p, o) => {
  const r = await fetch(p, o);
  if (r.status === 401) { location.reload(); throw new Error('401'); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
};

// 답글은 본문 첫 줄이 "↩ #<원글 gid> <보낸 사람>: <앞부분>" 이다
// 화면에 보이는 이름(한글 닉네임). data-* 값, 주소, 비교에는 항상 내부 이름을 쓴다
let LABELS = {};
const disp = (n) => LABELS[n] || n;
const toL = (t) => AnnexLabels.toLabels(t, LABELS);
const toI = (t) => AnnexLabels.toIds(t, LABELS);
const idOf = (n) => Object.keys(LABELS).find((k) => LABELS[k] === String(n).normalize('NFC')) || n;
const REPLY_LINE = /^↩ #([0-9a-f]{12}) [^\n]*(\n|$)/;
const MENTION = /@([A-Za-z0-9][A-Za-z0-9_-]*)/g;
const loc = () => (I18n.lang === 'ko' ? 'ko-KR' : 'en-US');
const hm = (at) => new Date(at).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });

// 서버가 붙인 사진 줄은 글에서 떼고 사진으로 그린다
const IMG_LINE = /^\[이미지 ([0-9a-f]{32}\.(?:png|jpg|webp|gif)) · [^\]\n]*\]$/;
function splitImages(body) {
  const images = [], rest = [];
  for (const line of String(body).split('\n')) {
    const m = IMG_LINE.exec(line);
    if (m) images.push(m[1]); else rest.push(line);
  }
  return { text: images.length ? rest.join('\n') : String(body), images };
}
function photosHtml(t, images, gid) {
  if (!images.length) return '';
  return `<div class="photos">${images.map((n, i) => `<button type="button" class="photo" data-act="photo" data-gid="${esc(gid)}-${i}" data-src="/api/files/${esc(encodeURIComponent(t))}/${n}" aria-label="첨부한 사진 크게 보기"><img src="/api/files/${esc(encodeURIComponent(t))}/${n}" alt="첨부한 사진" loading="lazy"></button>`).join('')}</div>`;
}

// 서버가 붙인 gid로 사본을 합치고, 답글은 스레드 맨 위 글 아래에 모은다
function threadsOf(msgs) {
  const byId = new Map();
  for (const m of msgs) {
    let g = byId.get(m.gid);
    if (g) { g.to.push(m.to); continue; }
    const line = REPLY_LINE.exec(m.body);
    const { text, images } = splitImages(line ? m.body.slice(line[0].length) : m.body);
    g = { gid: m.gid, from: m.from, at: m.at, to: [m.to], body: text, images, parent: line ? line[1] : null, quote: line ? line[0].trim().replace(/\[이미지 [0-9a-f]{8,}.*$/, '(사진)') : '', replies: [] };
    byId.set(m.gid, g);
  }
  const rootOf = (g) => {
    const seen = new Set([g.gid]);
    while (g.parent && byId.has(g.parent) && !seen.has(g.parent)) { g = byId.get(g.parent); seen.add(g.gid); }
    return g;
  };
  const roots = [];
  for (const g of byId.values()) {
    const root = rootOf(g);
    if (root === g) roots.push(g); else root.replies.push(g);
  }
  for (const r of roots) r.replies.sort((x, y) => new Date(x.at) - new Date(y.at));
  return roots;
}

// 긴 글 접기: 목록, 스레드, 북마크가 같은 부품을 쓴다. 검색은 접힘과 상관없이 전체 본문을 본다
const unfolded = new Set();
const isLong = (text) => text.length > 800 || text.split('\n').length > 12;
const codeLines = (text) => [...text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].reduce((n, m) => n + m[1].replace(/\n$/, '').split('\n').length, 0);
function foldHtml(key, text, html) {
  if (!isLong(text)) return `<div class="body">${html}</div>`;
  const open = unfolded.has(key), code = codeLines(text);
  return `<div class="body ${open ? '' : 'fold'}">${html}</div><div class="fold-row">${code ? `<span class="code-n">코드 ${code}줄</span>` : ''}<button type="button" class="more" data-act="fold" data-gid="${esc(key)}" aria-expanded="${open}">${open ? '접기' : '더 보기'}</button></div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act="fold"]');
  if (!b) return;
  const key = b.dataset.gid, open = !unfolded.has(key);
  if (open) unfolded.add(key); else unfolded.delete(key);
  // 다시 그리지 않고 그 자리만 바꿔 초점을 지킨다
  b.parentElement.previousElementSibling.classList.toggle('fold', !open);
  b.textContent = open ? '접기' : '더 보기';
  b.setAttribute('aria-expanded', String(open));
});

// ---------- 고정한 글 ----------
let pins = [];
const isPinned = (gid) => pins.some((p) => p.gid === gid);
function drawPins() {
  const box = $('pins'); const sig = JSON.stringify(pins);
  if (box.dataset.sig === sig) return; box.dataset.sig = sig;
  box.hidden = !pins.length;
  box.innerHTML = pins.map((p) => `<div class="pin-row"><button type="button" class="pin-go" data-gid="${esc(p.gid)}"><span class="pin-ic">${Icon.svg('pin', 20)}</span><b>${esc(disp(p.from))}</b><span class="pin-t">${esc(toL(p.body).replace(REPLY_LINE, '').replace(/\s+/g, ' ').slice(0, 120))}</span></button><button type="button" class="pin-x" data-gid="${esc(p.gid)}" aria-label="Unpin" data-tip="Unpin">${Icon.svg('close', 20)}</button></div>`).join('');
}
async function togglePin(gid) {
  try { pins = await api('/api/pins', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team, gid }) }); } catch (e) { $('err').textContent = e.message; return; }
  $('err').textContent = ''; drawPins(); lastSig = ''; render();
}
$('pins').addEventListener('click', (e) => {
  const x = e.target.closest('.pin-x'), go = e.target.closest('.pin-go');
  if (x) togglePin(x.dataset.gid);
  else if (go) { const el = document.querySelector(`.msg[data-mid="${CSS.escape(go.dataset.gid)}"]`); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400); } }
});

// 글 꾸미기: 링크([글자](주소), 주소만 써도), **굵게**, `한 줄 코드`, ``` 코드 블록 ```(복사 버튼). 저장되는 글은 그대로 일반 글자다
const RICH = /\[([^\]\n]+)\]\((https?:\/\/(?:(?!&(?:lt|gt|quot);)[^\s<)])+)\)|(https?:\/\/(?:(?!&(?:lt|gt|quot);)[^\s<])+)|\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[(진행 중|막힘|질문|확인 필요)\]|@([A-Za-z0-9][A-Za-z0-9_-]*)/g;
const TAGS = { '진행 중': 'doing', 막힘: 'block', 질문: 'ask', '확인 필요': 'check' };
const aTag = (href, label) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
// 글 속에 그냥 적힌 내부 이름(claude-1)도 닉네임으로 보인다. 코드, 링크, 폴더 경로 안의 이름은 그대로 둔다
const nick = (t) => t.replace(/(?<![A-Za-z0-9_@\/.~-])[A-Za-z0-9][A-Za-z0-9_-]*(?![A-Za-z0-9_\/-])/g, (id) => (Object.hasOwn(LABELS, id) ? esc(LABELS[id]) : id));
const plain = (t) => Icon.emojify(nick(t));
function inlineRich(raw, names) {
  const t = esc(raw); let out = '', last = 0, m;
  RICH.lastIndex = 0;
  while ((m = RICH.exec(t))) {
    out += plain(t.slice(last, m.index)); last = RICH.lastIndex;
    if (m[2]) out += aTag(m[2], Icon.emojify(m[1]));
    else if (m[3]) { const u = m[3].replace(/[.,:;!?)\]]+$/, ''); out += aTag(u, u) + m[3].slice(u.length); }
    else if (m[4]) out += `<b>${Icon.emojify(m[4])}</b>`;
    else if (m[5]) out += `<code>${m[5]}</code>`;
    else if (m[6]) out += `<span class="st t-${TAGS[m[6]]}">${m[6]}</span>`;
    else out += (names.has(m[7]) || m[7] === 'all') ? `<span class="chip">@${esc(disp(m[7]))}</span>` : '@' + esc(disp(m[7]));
  }
  return out + plain(t.slice(last));
}
// "'올려'라고 적어 주세요" 처럼 AI 창에 칠 말을 알려 주면 그 말을 누를 수 있게 한다. 누르면 터미널이 열리고 글자만 채워진다(보내기는 사람이)
function sayTarget(text, from) {
  let best = from, at = -1;
  for (const m of members) {
    if (m.types.includes('human')) continue;
    for (const n of [m.name, disp(m.name)]) {
      const hit = new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z0-9_-])[^\\n.]{0,24}?(?:창|터미널)').exec(text);
      if (hit && hit.index > at) { at = hit.index; best = m.name; }
    }
  }
  return best;
}
// 사람에게 쳐 달라고 한 말: 따옴표나 `코드`로 감싼 말 뒤에 요청하는 말이 오거나, "입력: " 처럼 앞에 올 때. 코드 블록은 첫 갈래에서 건너뛴다
const SAY = /```[^\n]*\n[\s\S]*?```|(?:(?<=(?:입력|적어|쳐|보내)[^\n'‘’"“”`]{0,14}[:：]\s*)['‘"“`]([^'‘’"“”`\n]{1,60})['’"”`]|['‘"“`]([^'‘’"“”`\n]{1,60})['’"”`](?=(?:\s*(?:이?라고|이?라|으로|로|을|를|만|한\s?마디|한\s?줄)){0,3}\s*(?:직접\s*)?(?:적|입력|쳐|치[시면]|보내|말씀|말해|답해|답장|남겨|타이핑)|\s*이?라고\s*(?:만\s*)?(?:해\s*주|하시?면|하세요)))/g;
function rich(text, names, from) {
  const can = from && me.role === 'owner' && /창|터미널|입력/.test(text) &&members.some((m) => m.name === from && !m.types.includes('human'));
  if (!can) return richText(text, names);
  const ai = sayTarget(text, from), spots = [];
  const kept = text.replace(SAY, (all, after, before) => { const word = after ?? before; return word === undefined ? all : `\u0001${spots.push(word) - 1}\u0001`; });
  return richText(kept, names).replace(/\u0001(\d+)\u0001/g, (m, i) => `<button type="button" class="say" data-say="${esc(spots[i])}" data-ai="${esc(ai)}" data-tip="Type into ${esc(disp(ai))} terminal">${esc(spots[i])}${Icon.svg('terminal', 16)}</button>`);
}
function richText(text, names) {
  let out = '', last = 0, m; const F = /```[^\n]*\n([\s\S]*?)```/g;
  while ((m = F.exec(text))) {
    out += inlineRich(text.slice(last, m.index).replace(/\n$/, ''), names) + `<div class="codebox"><button type="button" class="copy" data-act="copy" aria-label="Copy" data-tip="Copy">${Icon.svg('copy', 20)}</button><pre><code>${esc(m[1].replace(/\n$/, ''))}</code></pre></div>`;
    last = F.lastIndex; if (text[last] === '\n') last++;
  }
  return out + inlineRich(text.slice(last), names);
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act="copy"]'); if (!b) return;
  const text = b.parentElement.querySelector('code').textContent;
  try { await navigator.clipboard.writeText(text); } catch { const x = document.createElement('textarea'); x.value = text; document.body.appendChild(x); x.select(); document.execCommand('copy'); x.remove(); }
  b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 1200);
});

function msgHtml(g, { human, names, inList }) {
  const kindOf = (n) => { const m = members.find((x) => x.name === n); if (!m) return ''; if (m.types.includes('human')) return ''; const t = m.types[0] || ''; return KIND[t] || t; };
  const to = /(^|\s)@all(\s|$)/.test(g.body) ? '@all' : g.to.every((x) => x === g.from) ? '메모' : g.to.map((x) => '@' + disp(x)).join(' ');
  const body = rich(g.body, names, g.from);
  // 원글을 못 찾은 답글은 인용 줄을 남겨 무엇에 대한 답인지 보인다
  const quote = inList && g.quote ? `<button type="button" class="quote" data-act="quote" data-gid="${g.parent}">${nick(esc(toL(g.quote.replace(/^(↩ #[0-9a-f]{12} )([^\s:]+)/, (m, head, n) => head + disp(n)))))}</button>` : '';
  const n = g.replies.length;
  const who = [...new Set(g.replies.map((r) => r.from))].slice(0, 3);
  const bundle = inList && n ? `<button type="button" class="bundle" data-act="bundle" data-gid="${g.gid}" aria-haspopup="true"><span class="avs">${who.map((w) => Avatar.html(w, { size: 22, human: human.has(w) })).join('')}</span><b>${n} ${n === 1 ? 'reply' : 'replies'}</b><span>· ${hm(g.replies[n - 1].at)}</span>${unread(g) ? '<span class="new">New</span>' : ''}</button>` : '';
  const on = marked(g.gid);
  const draft = inList && g.gid !== openGid && draftAll()[team + '#' + g.gid] ? `<button type="button" class="bundle draft" data-act="reply" data-gid="${g.gid}" aria-haspopup="true">${Icon.svg('pen', 16)}<span>Draft</span></button>` : '';
  const tools = `<div class="tools">${inList ? `<button type="button" data-act="reply" data-gid="${g.gid}" aria-label="Reply" data-tip="Reply">${Icon.svg('reply', 20)}<span class="lbl">Reply</span></button>` : ''}<button type="button" data-act="mark" data-gid="${g.gid}" aria-pressed="${on}" aria-label="Bookmark" data-tip="Bookmark">${Icon.svg(on ? 'bookmarked' : 'bookmark', 20)}<span class="lbl">Bookmark</span></button>${inList ? `<button type="button" data-act="pin" data-gid="${g.gid}" aria-pressed="${isPinned(g.gid)}" aria-label="Pin" data-tip="Pin">${Icon.svg('pin', 20)}<span class="lbl">Pin</span></button>` : ''}${inList && me.role === 'owner' ? `<button type="button" data-act="del" data-gid="${g.gid}" aria-label="Delete thread" data-tip="Delete thread">${Icon.svg('trash', 20)}<span class="lbl">Delete</span></button>` : ''}</div>`;
  return `<div class="msg ${g.from === me.name ? 'me' : ''} ${on ? 'marked' : ''} ${isPinned(g.gid) ? 'pinned' : ''}" data-mid="${g.gid}" tabindex="-1"><button type="button" class="av" data-prof="${esc(g.from)}" aria-label="Profile">${Avatar.html(g.from, { size: 28, human: human.has(g.from), status: stateOf[g.from] === true ? 'on' : stateOf[g.from] === false ? 'off' : undefined })}</button>
      <div class="main"><div class="meta"><b data-prof="${esc(g.from)}">${esc(disp(g.from))}</b>${roleTag(roleOfName(g.from))}${kindOf(g.from) ? `<span class="kind">(${esc(kindOf(g.from))})</span>` : ''} → ${esc(to)} · ${hm(g.at)}</div>${quote}${foldHtml(g.gid, g.body, body)}${photosHtml(team, g.images, g.gid)}${bundle}${draft}</div>${tools}</div>`;
}
const people = () => ({ names: new Set(members.map((x) => x.name)), human: new Set(members.filter((x) => x.types.includes('human')).map((x) => x.name)) });

// 읽음: 이 기기에 방마다 처음 연 시각(base)과 스레드별로 본 마지막 답글 시각을 둔다
let seen = null;
function loadSeen(latest) {
  try { seen = JSON.parse(localStorage.getItem('seen:' + team)); } catch { seen = null; }
  if (!seen || !seen.t) { seen = { base: latest, t: {} }; saveSeen(); }
}
function saveSeen() { try { localStorage.setItem('seen:' + team, JSON.stringify(seen)); } catch { /* 저장 공간이 없으면 넘어간다 */ } }
const lastOther = (root) => Math.max(0, ...root.replies.filter((r) => r.from !== me.name).map((r) => +new Date(r.at)));
const unread = (root) => !!seen && lastOther(root) > Math.max(seen.base, seen.t[root.gid] || 0);
function markSeen(root) {
  const at = lastOther(root);
  if (!seen || at <= (seen.t[root.gid] || 0)) return;
  seen.t[root.gid] = at; saveSeen();
}

let roots = [];
// 위를 읽는 중에 새 글이 오면 "새 메시지" 단추를 띄운다. 누르면 새 글 자리로 간다
const toNew = document.createElement('button'); toNew.type = 'button'; toNew.id = 'to-new'; toNew.hidden = true;
let newSeen = { key: '', at: '' };
function noteNew(shown, stick) {
  const key = team + '/' + (dm ? dm.name : '');
  const at = shown.flatMap((r) => [r, ...r.replies]).filter((g) => g.from !== me?.name).reduce((m, g) => (String(g.at) > m ? String(g.at) : m), '');
  if (key !== newSeen.key || !newSeen.at || query) { newSeen = { key, at }; toNew.hidden = true; return; }
  if (at > newSeen.at) { if (!stick) { toNew.dataset.since = newSeen.at; toNew.innerHTML = '<span>New messages</span><b aria-hidden="true">↓</b>'; toNew.hidden = false; } newSeen.at = at; }
  if (stick) toNew.hidden = true;
}
$('working').before(toNew);
toNew.addEventListener('click', () => {
  const list = $('list');
  list.scrollTo({ top: list.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  toNew.hidden = true;
});
$('list').addEventListener('scroll', () => { const l = $('list'); if (l.scrollHeight - l.scrollTop - l.clientHeight < 80) toNew.hidden = true; }, { passive: true });
// 스레드 오른쪽 아래에 떠 있는 이동 단추: 아래에 더 있으면 맨 아래로, 맨 아래면 맨 위로. 넘치지 않으면 숨긴다
const thJump = document.createElement('button'); thJump.type = 'button'; thJump.id = 'th-jump'; thJump.hidden = true;
$('th-body').after(thJump);
const thAtEnd = () => { const b = $('th-body'); return b.scrollHeight - b.scrollTop - b.clientHeight < 80; };
// 새 답글이 왔는데 아직 안 본 동안(또는 '새 메시지' 안내가 떠 있는 동안)에는 '맨 아래로'를 숨긴다
let thNew = false, thCount = 0;
function drawJump() {
  const b = $('th-body'), up = thAtEnd();
  if (up) thNew = false;
  const hide = b.scrollHeight - b.clientHeight < 160 || (!up && (thNew || !toNew.hidden));
  // 초점이 있던 채로 숨으면 초점이 사라지므로 스레드 본문으로 옮긴다
  if (hide && document.activeElement === thJump) { b.tabIndex = -1; b.focus({ preventScroll: true }); }
  thJump.hidden = hide;
  if (thJump.dataset.to !== (up ? 'top' : 'bottom')) { thJump.dataset.to = up ? 'top' : 'bottom'; thJump.innerHTML = `<b aria-hidden="true">${up ? '↑' : '↓'}</b>`; thJump.title = up ? 'Go to top' : 'Go to bottom'; thJump.setAttribute('aria-label', thJump.title); }
}
thJump.addEventListener('click', () => {
  const b = $('th-body');
  b.scrollTo({ top: thJump.dataset.to === 'top' ? 0 : b.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
$('th-body').addEventListener('scroll', drawJump, { passive: true });
new ResizeObserver(drawJump).observe($('th-body'));
new MutationObserver(drawJump).observe(toNew, { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(drawJump).observe($('th-body'), { childList: true, subtree: true });
// 허락 카드는 글 위에 떠 있다. 가려지는 만큼 목록 아래를 띄우고 단추를 그 위에 둔다
function liftFloat() {
  for (const [boxId, listId] of [['working', 'list'], ['rworking', 'th-body']]) {
    const box = $(boxId), list = $(listId), card = box.querySelector('.wk-card');
    const h = card && !box.hidden ? box.lastElementChild.getBoundingClientRect().bottom - box.firstElementChild.getBoundingClientRect().top : 0;
    const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    list.style.paddingBottom = h ? `${Math.ceil(h) + 8}px` : '';
    (boxId === 'working' ? toNew : thJump).style.setProperty('--lift', `${Math.ceil(h)}px`);
    if (stick) list.scrollTop = list.scrollHeight;
  }
}
// 개인 채팅: 나와 그 사람 둘이서만 주고받은 글. 보낸 글은 받는 사람이 그 사람 하나뿐인 글, 받은 글은 그 사람이 나에게 보낸 글
const dmSent = (g, n) => g.from === me.name && g.to.length === 1 && g.to[0] === n;
const dmGot = (g, n) => g.from === n && g.to.includes(me.name);
function dmTab(g) {
  const s = dmSent(g, dm.name), r = dmGot(g, dm.name);
  return dm.tab === 'sent' ? s : dm.tab === 'received' ? r : s || r;
}
function render() {
  const { names, human } = people();
  const base = dm ? roots.filter((r) => [r, ...r.replies].some((g) => dmTab(g))) : roots;
  const shown = query ? base.filter((r) => [r, ...r.replies].some((g) => (disp(g.from) + ' ' + g.from + ' ' + toL(g.body) + ' ' + g.body).toLowerCase().includes(query))) : base;
  const sig = JSON.stringify(shown) + JSON.stringify(dm) + shown.map((r) => unread(r)) + [...human] + query + JSON.stringify(stateOf) + shown.map((r) => marked(r.gid)) + shown.map((r) => isPinned(r.gid));
  if (sig + lookSig() === lastSig) return;
  lastSig = sig + lookSig();
  const list = $('list');
  const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  const top = list.scrollTop;
  const had = list.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  const firstNew = shown.findIndex((r) => unread(r));
  list.innerHTML = shown.map((g, i) => (i === firstNew ? '<div class="new-line" role="separator" aria-label="New messages"><span>New</span></div>' : '') + msgHtml(g, { names, human, inList: true })).join('') || (!query && !dm && me && me.role === 'owner' && !members.some((m) => !m.types.includes('human')) ? `<div class="empty cta"><p>No members yet. Add an AI to start working.</p><button type="button" id="empty-inv">Add members</button></div>` : `<div class="empty">${query ? 'No results' : dm ? 'No messages with ' + esc(dm.name) + ' yet' : 'No messages yet'}</div>`);
  list.scrollTop = stick ? list.scrollHeight : top;
  noteNew(shown, stick);
  if (had?.act) focusInList(had.gid, had.act);
  else if (had?.mid) list.querySelector(`[data-mid="${had.mid}"]`)?.focus({ preventScroll: true });
  paintUnread();
}
function focusInList(gid, act) {
  const find = (a) => $('list').querySelector(`[data-gid="${gid}"][data-act="${a}"]`);
  const el = find(act) || find('reply');
  if (el) el.focus({ preventScroll: true }); else ta.focus();
}

// 화면 읽기 도구에 새 글을 알린다
let known = null;
function announce(msgs) {
  const fresh = known ? [...new Map(msgs.filter((m) => !known.has(m.gid) && m.from !== me.name).map((m) => [m.gid, m])).values()] : [];
  known = new Set(msgs.map((m) => m.gid));
  if (!fresh.length) return;
  const replies = fresh.filter((m) => REPLY_LINE.test(m.body)).length;
  const text = [fresh.length - replies ? `새 글 ${fresh.length - replies}개` : '', replies ? `새 답글 ${replies}개` : ''].filter(Boolean).join(', ');
  say(text);
}
let said = [], sayTimer = null;
function say(text) {
  if (!said.length) $('announce').textContent = '';
  said.push(text);
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { $('announce').textContent = said.join(', '); said = []; }, 150);
}

let stateOf = {};
function memberList(ms) {
  stateOf = Object.fromEntries(ms.map((x) => [x.name, x.online]));
  const st = (x) => (x.online === true ? 'on' : x.online === false ? 'off' : undefined);
  const row = (x) => `<div class="mem ${x.online === false ? 'off' : ''}" data-prof="${esc(x.name)}" role="button" tabindex="0" aria-haspopup="dialog">${Avatar.html(x.name, { size: 24, human: x.types.includes('human'), status: st(x) })}<span>${esc(disp(x.name))}</span>${roleTag(x.role)}${statusOf[x.name] ? `<small class="stt work" title="${esc(statusOf[x.name].text)}">${esc(statusOf[x.name].text)}</small>` : x.online === false ? '<small class="stt">Offline</small>' : ''}${x.types.includes('human') ? '' : `<button type="button" class="mem-more" data-more="${esc(x.name)}" aria-haspopup="menu" aria-label="More" data-tip="More">${Icon.svg('more', 20)}</button>`}</div>`;
  // 내 이름은 보이지 않는다(왼쪽 아래 내 메뉴에서 본다). 다른 사람이 있으면 People 아래에 둔다
  const humans = ms.filter((x) => x.types.includes('human') && x.name.toLowerCase() !== (me.name || '').toLowerCase());
  const by = {};
  for (const x of ms.filter((y) => !y.types.includes('human'))) { const k = KIND[x.types[0]] || x.types[0] || 'Other'; (by[k] = by[k] || []).push(x); }
  const folded = (() => { try { return JSON.parse(localStorage.getItem('grp-off') || '[]'); } catch { return []; } })();
  const grp = (key, label, n, body) => { const off = folded.includes(key); return `<div class="grp"><button type="button" class="grp-t" data-grp="${esc(key)}" aria-expanded="${!off}"><span>${esc(label)}</span><span class="n">(${n})</span><span class="chev">${Icon.svg('chev', 20)}</span></button></div><div class="grp-b" ${off ? 'hidden' : ''}>${body}</div>`; };
  let h = humans.length ? grp('People', 'People', humans.length, humans.map(row).join('')) : '';
  for (const k of Object.keys(by)) h += grp(k, cap(k), by[k].length, by[k].map(row).join(''));
  if (invites.length) h += grp('Invited', 'Invited', invites.length, invites.map((x) => `<div class="mem pend">${Avatar.html(x.name, { size: 24, status: 'off' })}<span>${esc(disp(x.name))}</span><small class="stt">${esc(KIND_LABEL[x.type] || x.type)}</small>${me.role === 'owner' ? `<button type="button" class="unin acc" data-accept="${esc(x.name)}" aria-label="Accept" data-tip="Accept">${Icon.svg('check', 20)}</button>` : ''}<button type="button" class="unin" data-uninvite="${esc(x.name)}" aria-label="Cancel invite" data-tip="Cancel invite">${Icon.svg('close', 20)}</button></div>`).join(''));
  return h || '<div class="empty">No members</div>';
}
function drawWho() {
  $('who').innerHTML = `${Avatar.html(me.name, { size: 24, human: true })}<span>${esc(disp(me.name))}</span>`;
  $('who').setAttribute('aria-label', `${disp(me.name)}, my account`);
}
function setLabels(next) {
  if (JSON.stringify(next) === JSON.stringify(LABELS)) return;
  LABELS = next;
  lastSig = rootSig = repSig = chipSig = pickSig = '';
  delete $('pins').dataset.sig;
  drawWho();
}
// 일하는 중인 AI 를 입력칸 위(글타래를 열면 거기에도)에 보여 준다. 내용이 바뀔 때만 다시 그려 움직임이 끊기지 않게 한다
// AI 노드(아바타)의 말풍선: 일하는 중 …, 쉬는 중 zZ. 상태를 모르거나 허락 대기면 아무것도 안 붙인다. 목록·글타래는 그 AI 의 마지막 글에만
let stateNow = null;   // 이름 → working | permission | unknown (첫 확인 전에는 null)
// 서버가 알려 준 글타래(thread = 그 AI 를 마지막으로 부른 원글)가 열려 있으면, 원글에서 그 AI 노드까지의 선을 켠다
function lightThread() {
  const box = $('th-body');
  box.querySelectorAll('.on-path,.on-node').forEach((e) => e.classList.remove('on-path', 'on-node'));
  const root = openGid && openRoot();
  if (!root || !stateNow) return;
  const msgs = [...box.querySelectorAll('#th-replies .msg[data-mid]')];
  for (const [name, x] of stateNow) {
    if (x.state !== 'working' || x.thread !== openGid || !msgs.length) continue;
    const asked = root.replies.findLastIndex((g) => g.from !== name && g.to.includes(name));
    const at = Math.max(root.replies.findLastIndex((g) => g.from === name), asked, 0);   // 아직 답이 없으면 부른 글까지
    box.querySelector('#th-root .msg')?.classList.add('on-path');
    msgs.slice(0, at).forEach((m) => m.classList.add('on-path'));
    msgs[at]?.classList.add('on-node');
  }
}
// 일하는 AI 에 올리면 보여 줄 한 줄: #채널 · 하는 일. 볼 수 없는 채널이면 '다른 채널에서 일하는 중'
const workTip = (x) => (x?.ch ? `#${x.ch}${x.task ? ` · ${x.task.length > 60 ? x.task.slice(0, 59) + '…' : x.task}` : ''}` : x?.away ? 'Working in another channel' : '');
function lightNodes() {
  document.querySelectorAll('.is-work,.is-idle').forEach((e) => { if (e.classList.contains('is-work')) delete e.dataset.tip; e.classList.remove('is-work', 'is-idle'); });
  if (!stateNow) return;
  for (const { name, types } of members) {
    if (types.includes('human')) continue;
    const state = stateNow.get(name)?.state, cls = state === 'working' ? 'is-work' : !state && stateOf[name] !== false ? 'is-idle' : '';   // 오프라인은 점으로만
    if (!cls) continue;
    const q = `[data-prof="${CSS.escape(name)}"]`;
    const nodes = ['list', 'th-body'].map((id) => [...$(id).querySelectorAll(`.msg > .av${q}`)].at(-1)).filter(Boolean);
    const text = cls === 'is-work' ? workTip(stateNow.get(name)) : '';
    for (const e of [...nodes, ...document.querySelectorAll(`.mem${q}:not(.pend)`)]) { e.classList.add(cls); if (text) e.dataset.tip = text; }
  }
  lightThread();
}
for (const id of ['list', 'th-root', 'th-replies', 'mems']) new MutationObserver(lightNodes).observe($(id), { childList: true });
// 글타래 패널 폭: 왼쪽 가장자리를 끌거나 화살표 키로. 좁은 화면(760px 이하)은 CSS 가 전체 폭으로 둔다
{
  const panel = $('thread'), grip = Object.assign(document.createElement('div'), { id: 'th-resize', tabIndex: 0 });
  grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'vertical'); grip.setAttribute('aria-label', 'Resize thread panel');
  panel.append(grip);
  const max = () => Math.max(320, Math.min(760, innerWidth - 560));
  const set = (w) => { const v = Math.round(Math.min(max(), Math.max(320, w))); panel.style.setProperty('--thw', v + 'px'); return v; };
  const keep = (v) => { try { localStorage.setItem('annex-thread-w', v); } catch { /* 저장 못 해도 이번에는 적용 */ } };
  try { const v = +localStorage.getItem('annex-thread-w'); if (v) set(v); } catch { /* 저장소 없음 */ }
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add('drag');
    const right = panel.getBoundingClientRect().right;
    let w = 0;
    const move = (m) => { w = set(right - m.clientX); };
    const up = () => { grip.classList.remove('drag'); grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); if (w) keep(w); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
  });
  grip.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowLeft' ? 24 : e.key === 'ArrowRight' ? -24 : 0;
    if (d) { e.preventDefault(); keep(set(panel.getBoundingClientRect().width + d)); }
  });
}
function drawWorking(list) {
  stateNow = new Map(list.map((x) => [x.name, x]));
  lightNodes();
  const mine = dm ? list.filter((x) => x.name === dm.name) : list;
  const row = (x) => {
    const who = `${Avatar.html(x.name, { size: 20 })}<span class="dm-n">${esc(disp(x.name))}</span>`;
    if (x.state === 'unknown') return `<div class="wk off">${who}<span>Status unknown</span></div>`;
    const doing = x.state === 'working' ? workTip(x) : '';
    if (x.state !== 'permission') return `<div class="wk"${doing ? ` tabindex="0" data-tip="${esc(doing)}"` : ''}>${who}<span class="busy"><span>Working${x.away ? ` in ${x.from ? '#' + esc(x.from) : 'another channel'}` : ''}</span><i>.</i><i>.</i><i>.</i></span></div>`;
    const wait = `${who}<i class="wk-dot"></i><span>Waiting for permission</span>`;
    const where = x.from ? `<small class="wk-ch">Asked from #${esc(x.from)}</small>` : '';
    if (me.role !== 'owner') return `<div class="wk-card"><div class="wk">${wait}</div>${where}</div>`;
    const answer = x.ask ? `<pre class="wk-ask">${esc(x.ask.text)}</pre><div class="wk-btns" data-ai="${esc(x.name)}" data-id="${x.ask.id}"><button type="button" class="wk-yes" data-choice="1">Allow once</button><button type="button" class="wk-no" data-choice="${x.ask.no}">Deny</button>${x.ask.always ? `<button type="button" class="wk-always" data-choice="${x.ask.always}">Always allow</button></div><p class="wk-scope">${esc(x.ask.alwaysLabel)}</p>` : '</div>'}` : '';
    return `<div class="wk-card"><button type="button" class="wk" data-view="${esc(x.name)}">${wait}</button>${where}${answer}</div>`;
  };
  const key = mine.length ? mine.map((x) => x.name + x.state + (x.ch || '') + (x.task || '') + (x.ask?.id || '') + (x.from || '')).join() + JSON.stringify(Avatar.seeds) : '';
  for (const id of ['working', 'rworking']) {
    const box = $(id);
    if (box.dataset.key === key) continue;
    box.dataset.key = key; box.hidden = !key; box.innerHTML = mine.map(row).join('');
    liftFloat();
  }
}
for (const id of ['working', 'rworking']) $(id).addEventListener('click', async (e) => {
  const view = e.target.closest('[data-view]'), ans = e.target.closest('[data-choice]');
  if (view) { e.stopPropagation(); return openTerm(view.dataset.view); }
  if (!ans) return;
  e.stopPropagation();
  const row = ans.parentElement, btns = [...row.querySelectorAll('button')];
  btns.forEach((b) => { b.disabled = true; });
  try { await answer(row.dataset.ai, row.dataset.id, +ans.dataset.choice); $('err').textContent = ''; await refresh(); }
  catch (er) { $('err').textContent = er.message; btns.forEach((b) => { b.disabled = false; }); }
});
const answer = (name, id, choice) => api('/api/permission', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, id, choice }) });
// ---------- AI 터미널 보기(읽기만) ----------
const term = document.createElement('div'); term.id = 'term'; term.hidden = true; term.setAttribute('role', 'dialog'); term.setAttribute('aria-modal', 'true'); term.setAttribute('aria-label', 'Terminal'); document.body.appendChild(term);
let termName = '', termTimer = 0;
function closeTerm() { term.hidden = true; termName = ''; clearTimeout(termTimer); }
function openTerm(name) {
  termName = name; clearTimeout(termTimer);
  term.innerHTML = `<div class="term-box"><div class="term-head"><b class="dm-n">${esc(disp(name))}</b><button type="button" class="term-mode" data-tip="Switch permission mode (Shift+Tab)">Mode</button><button type="button" class="term-x" aria-label="Close" data-tip="Close">${Icon.svg('close', 24)}</button></div><p class="term-err" role="alert"></p><pre tabindex="0"></pre><div class="term-ask" hidden></div><form class="term-in"><input type="text" maxlength="500" placeholder="Type a message" aria-label="Type a message" autocomplete="off" enterkeyhint="send"><button type="submit">Send</button></form></div>`;
  term.hidden = false; term.querySelector('.term-x').focus(); pollTerm(name);
}
async function pollTerm(name) {
  const pre = term.querySelector('pre'), err = term.querySelector('.term-err');
  try {
    const { text, ask } = await api('/api/terminal?name=' + encodeURIComponent(name));
    if (termName !== name) return;
    err.textContent = '';
    drawTermAsk(ask);
    if (pre.textContent !== text) { const bottom = !pre.textContent || pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40; pre.textContent = text; if (bottom) pre.scrollTop = pre.scrollHeight; }
  } catch (e) { if (termName !== name) return; err.textContent = e.message; }
  clearTimeout(termTimer); termTimer = setTimeout(() => pollTerm(name), 1500);
}
// 승인 창이 떠 있으면 선택지를 버튼으로 보여 준다. 한 번만 허용하는 것과 거절이 아닌 선택은 두 번 눌러야 한다
function drawTermAsk(ask) {
  const box = term.querySelector('.term-ask'), key = ask ? ask.id : '';
  if (box.dataset.key === key) return;
  box.dataset.key = key; box.hidden = !ask;
  box.innerHTML = ask ? ask.options.map((o) => `<button type="button" data-n="${o.n}"${o.n === 1 || /^No\b/.test(o.label) ? '' : ' data-twice'}><b>${o.n}</b><span>${esc(o.label)}</span></button>`).join('') : '';
}
term.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (e.target === term || e.target.closest('.term-x')) return closeTerm();
  const m = e.target.closest('.term-mode');
  if (m) {
    m.disabled = true;
    try { const { mode } = await api('/api/terminal-mode', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: termName }) }); m.textContent = 'Mode: ' + (mode || '?'); term.querySelector('.term-err').textContent = ''; }
    catch (er) { term.querySelector('.term-err').textContent = er.message; }
    m.disabled = false; return;
  }
  const b =e.target.closest('.term-ask button'); if (!b) return;
  if (b.hasAttribute('data-twice') && !b.dataset.sure) { b.dataset.sure = '1'; b.insertAdjacentHTML('beforeend', '<em>Click again to choose</em>'); return; }
  const box = b.parentElement, btns = [...box.children];
  btns.forEach((x) => { x.disabled = true; });
  try { await answer(termName, box.dataset.key, +b.dataset.n); box.hidden = true; }
  catch (er) { term.querySelector('.term-err').textContent = er.message; box.dataset.key = '-'; }
});
term.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = term.querySelector('.term-in input'), btn = term.querySelector('.term-in button'), text = input.value.trim(), name = termName;
  if (!text || btn.disabled) return;
  btn.disabled = true;
  try { await api('/api/terminal-input', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, text }) }); input.value = ''; term.querySelector('.term-err').textContent = ''; }
  catch (er) { term.querySelector('.term-err').textContent = er.message; }
  btn.disabled = false;
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('.say'); if (!b) return;
  e.stopPropagation(); openTerm(b.dataset.ai);
  const input = term.querySelector('.term-in input'); input.value = b.dataset.say; input.focus();
});
term.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeTerm(); } });

async function refresh() {
  if (!team) return;
  const t = team;
  try {
    // 서버가 답글의 원글을 찾는 범위(300개)와 맞춘다
    const [ms, msgs, pn, iv, stt, tp] = await Promise.all([api(`/api/teams/${t}/members`), api(`/api/teams/${t}/messages?limit=300`), api(`/api/pins?team=${t}`).catch(() => pins), api(`/api/invites?team=${t}`).catch(() => invites), api('/api/status').catch(() => statusOf), api('/api/topics').catch(() => topics)]);
    applySeeds(await api('/api/avatars').catch(() => Avatar.seeds));
    const busyNow = await api(`/api/working?team=${t}`).catch(() => []);
    if (t !== team) return;
    drawWorking(busyNow);
    const who = await api('/api/me').catch(() => null);
    if (t !== team) return;
    if (who) setLabels(who.labels || {});
    members = ms; $('t').placeholder = dm ? 'Message @' + disp(dm.name) : 'Message #' + t; pins = pn; invites = iv; statusOf = stt; topics = tp; drawPins(); drawTopic();
    $('mems').innerHTML = memberList(ms);
    drawDms(); drawDmBar(); drawUpd(); if (!inv.hidden && invView === 'done') drawInv();
    if (!seen) loadSeen(Math.max(0, ...msgs.map((m) => +new Date(m.at))));
    announce(msgs);
    roots = threadsOf(msgs);
    if (openGid && older?.gid === openGid && !roots.some((r) => r.gid === openGid)) {
      const again = await fetchThread(t, openGid).catch(() => older);
      if (t !== team) return;
      if (again && again.gid === openGid) older = again;
    }
    drawThread();
    render();
    showTo(); drawPick();
    $('live').textContent = 'Connected'; $('live').className = '';
  } catch (e) { $('live').textContent = 'Offline'; $('live').className = 'off'; }
}

async function pickTeam(t) {
  saveMain();
  dm = null; $('dm-bar').hidden = true;
  closeThread(false);
  showView(null);
  openChFind(false); team = t; pins = []; invites = []; lastSig = ''; members = []; roots = []; seen = null; known = null; $('announce').textContent = ''; closePick(); MAIN.over = false; drawAtts(); $('err').textContent = ''; showTo();
  $('title').textContent = '#' + t; $('side').classList.remove('open'); syncHead();
  document.querySelectorAll('.ch').forEach((c) => c.classList.toggle('on', c.dataset.t === t));
  loadMain(); showTo();
  localStorage.setItem('team', t);
  await refresh();
}

// 채널 고정/순서: 사람마다 서버에 저장한다(chprefs). 고정하지 않은 채널(Channels) 다음에 고정한 채널(Pinned)이 오고, 각각 정한 순서대로, 새 채널은 맨 뒤
let chPrefs = { pinned: [], order: [] }, teamList = [], justDragged = false;
function sortTeams(list) {
  const idx = (t) => { const k = chPrefs.order.indexOf(t); return k < 0 ? 1e6 : k; };
  const pin = (t) => chPrefs.pinned.includes(t);
  return list.map((t, n) => [t, n]).sort((x, y) => ((y[0] === 'general') - (x[0] === 'general')) || (pin(y[0]) - pin(x[0])) || (idx(x[0]) - idx(y[0])) || (x[1] - y[1])).map((x) => x[0]);
}
function drawTeams() {
  const row = (t, i) => { const p = t !== 'general' && chPrefs.pinned.includes(t); return `<div class="ch-row" data-room="${esc(t)}" data-pin="${p ? 1 : 0}"><button type="button" class="ch ${t === team && !dm ? 'on' : ''}" id="ch-${i}" data-t="${esc(t)}"># ${esc(t)}${p ? `<span class="ch-pin" role="button" tabindex="0" aria-label="Unpin channel" data-tip="Unpin channel" data-unpin="${esc(t)}">${Icon.svg('pin', 20)}</span>` : ''}</button><button type="button" class="ch-more" data-room="${esc(t)}" aria-label="채널 메뉴" aria-describedby="ch-${i}" aria-haspopup="menu" aria-expanded="false">${Icon.svg('more', 20)}</button></div>`; };
  // general 은 기본 채널이라 고정 묶음보다 위에 둔다
  const un = [], pn = [], base = [];
  teamList.forEach((t, i) => (t === 'general' ? base : chPrefs.pinned.includes(t) ? pn : un).push(row(t, i)));
  $('chs').innerHTML = (base.join('') + (pn.length ? `<div class="sec sec-cat"><span>Pinned</span><span class="n">${pn.length}</span></div><div class="pin-grp">${pn.join('')}</div>` : '') + un.join('')) || '<div class="meta" style="padding:6px 16px">No channels yet</div>';
  $('chs').querySelectorAll('.ch').forEach((c) => c.onclick = (e) => { if (justDragged) return; const u = e.target.closest('[data-unpin]'); if (u) { e.stopPropagation(); toggleChPin(u.dataset.unpin); return; } pickTeam(c.dataset.t); });
  $('chs').querySelectorAll('[data-unpin]').forEach((u) => u.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggleChPin(u.dataset.unpin); } });
  syncHead(); markDrafts(); paintUnread();
}
// 제목줄 오른쪽 도구: 지금 보는 채널이 있을 때만 보인다
function syncHead() {
  const on = !!team && $('title').textContent === '#' + team;
  $('hd-tools').hidden = !on; if (!on) return;
  const p = chPrefs.pinned.includes(team);
  $('hd-more-wrap').dataset.room = team; $('hd-more-wrap').dataset.pin = p ? '1' : '0'; $('hd-more').dataset.room = team;
  $('hd-pin').setAttribute('aria-pressed', String(p));
  const label = p ? 'Unpin channel' : 'Pin channel';
  $('hd-pin').dataset.tip = label; $('hd-pin').setAttribute('aria-label', label);
  $('hd-pin').innerHTML = Icon.svg('pin', 24);
  $('hd-inv').hidden = me.role !== 'owner';
}
async function toggleChPin(t) {
  const p = chPrefs.pinned.includes(t);
  chPrefs = { pinned: p ? chPrefs.pinned.filter((x) => x !== t) : [...chPrefs.pinned, t], order: [...chPrefs.order.filter((x) => x !== t), t] };
  teamList = sortTeams(teamList); drawTeams(); // 저장을 기다리지 않고 먼저 보여 준다
  try { chPrefs = await api('/api/chprefs', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(chPrefs) }); } catch (e) { $('err').textContent = e.message; }
  teamList = sortTeams(teamList); drawTeams();
}
async function savePrefs() {
  chPrefs = { pinned: [...$('chs').querySelectorAll('.ch-row[data-pin="1"]')].map((r) => r.dataset.room), order: [...$('chs').querySelectorAll('.ch-row')].map((r) => r.dataset.room) };
  try { chPrefs = await api('/api/chprefs', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(chPrefs) }); } catch (e) { $('err').textContent = e.message; }
}
async function loadTeams(extra) {
  const teams = await api('/api/teams');
  if (extra && !teams.includes(extra)) teams.push(extra);
  if (!loadTeams.got) { loadTeams.got = true; chPrefs = await api('/api/chprefs').catch(() => chPrefs); }
  teamList = sortTeams(teams); drawTeams();
  return teams;
}

async function boot() {
  me = await api('/api/me');
  LABELS = me.labels || {};
  checkUpdate();
  drawWho();
  const teams = await loadTeams();
  await loadBookmarks();
  loadActivity();
  setInterval(loadActivity, 2500);
  const saved = localStorage.getItem('team');
  if (teams.length) await pickTeam(teams.includes(saved) ? saved : teams[0]);
  setInterval(refresh, 2500);
}

const setQuery = (v) => { query = v.trim().toLowerCase(); lastSig = ''; refresh(); };
$('q').addEventListener('input', (e) => { $('chq').value = e.target.value; setQuery(e.target.value); });
// 채널 헤더의 돋보기: 헤더 아래에 검색 칸을 열고, 닫으면 찾던 말을 지운다(옆 목록의 검색 칸과 같은 값)
function openChFind(on) {
  $('ch-search').hidden = !on; $('hd-find').setAttribute('aria-expanded', String(on));
  if (on) { $('chq').value = $('q').value; $('chq').focus(); }
  else if ($('q').value || query) { $('q').value = $('chq').value = ''; setQuery(''); }
}
$('hd-find').addEventListener('click', () => openChFind($('ch-search').hidden));
$('chq').addEventListener('input', (e) => { $('q').value = e.target.value; setQuery(e.target.value); });
$('chq').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;
  e.stopPropagation(); e.preventDefault(); openChFind(false); $('hd-find').focus();
});
$('menu').onclick = () => $('side').classList.toggle('open');
// 모바일에서 메뉴가 열렸을 때 어두운 바깥 영역을 누르면 닫는다(그 아래 글이 눌리지 않게 막는다)
document.addEventListener('click', (e) => {
  if (!$('side').classList.contains('open') || e.target.closest('#side, #menu')) return;
  e.preventDefault(); e.stopPropagation(); $('side').classList.remove('open');
}, true);
const ta = $('t');
ta.addEventListener('input', () => { mention(); showTo(); saveMain(); }); // 입력줄 높이는 늘 같다. 긴 글은 입력창 안에서 스크롤한다
// 받는 사람 목록. 'typed'는 @ 뒤에 글자를 치는 중, 'button'은 @ 버튼으로 연 전체 목록
const pick = $('pick'), atBtn = $('at');
let pickMode = null, pickIdx = 0, pickSig = '';
const NAME_AT = /@([A-Za-z0-9][A-Za-z0-9_-]*)/g; // 서버(server.mjs)가 받는 사람을 읽는 규칙과 같다
const mentioned = () => new Set([...toI(ta.value).matchAll(NAME_AT)].map((m) => m[1]));
const isMe = (n) => !!me && String(n).toLowerCase() === String(me.name).toLowerCase();
const others = () => members.filter((x) => !isMe(x.name));
const typedPart = () => /(?:^|\s)@([A-Za-z0-9_가-힣ㄱ-ㅎㅏ-ㅣ-]*)$/.exec(ta.value.slice(0, ta.selectionStart));
const statusText = (x) => (x.online === true ? 'Online' : x.online === false ? 'Offline' : 'Unknown');

// 서버와 같은 방식으로 본문에서 받는 사람을 읽는다
function recipientsOf(text) {
  const names = new Set([...toI(text).matchAll(NAME_AT)].map((m) => m[1]));
  const exists = new Set(members.map((x) => x.name));
  return {
    all: names.has('all'),
    bad: names.has('all') ? [] : [...names].filter((n) => !exists.has(n)),
    targets: others().filter((x) => names.has('all') || names.has(x.name)),
  };
}

// 입력칸의 @부르기를 다른 색으로 보여 준다
function paint(el) {
  let back = el.hlBack;
  if (!back) {
    back = el.hlBack = document.createElement('div');
    back.className = 'hl-back'; back.setAttribute('aria-hidden', 'true');
    el.parentElement.style.position = 'relative';
    el.before(back);
    el.addEventListener('scroll', () => { back.scrollTop = el.scrollTop; });
    new ResizeObserver(() => paint(el)).observe(el);
  }
  const names = ['all', ...members.flatMap((x) => [x.name, disp(x.name)])].sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp('(@(?:' + names.join('|') + ')(?![A-Za-z0-9_-]))', 'g');
  const parts = el.value.split(re), on = parts.length > 1;
  el.classList.toggle('hl', on); back.hidden = !on;
  if (!on) return;
  // 글자를 숨기기 전의 모양을 그대로 옮겨야 자리가 맞는다
  const cs = getComputedStyle(el);
  for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'textAlign']) back.style[k] = cs[k];
  Object.assign(back.style, { left: el.offsetLeft + 'px', top: el.offsetTop + 'px', width: el.clientWidth + 'px', height: el.clientHeight + 'px' });
  back.innerHTML = parts.map((p, i) => (i % 2 ? `<b>${esc(p)}</b>` : esc(p))).join('') + '\n';
  back.scrollTop = el.scrollTop;
}

function showTo() {
  paint(ta);
  let text = '';
  if (me && members.length && (ta.value.trim() || attsOf(team).length)) {
    const { bad, targets } = recipientsOf(ta.value);
    const off = targets.filter((x) => x.online === false).length;
    if (bad.length) text = `없는 멤버: ${bad.map((n) => '@' + n).join(' ')}`;
    else if (!targets.length) text = /@/.test(ta.value) ? '받는 사람을 선택해주세요' : ''; // @ 없는 글은 안내 없이 메모
    else text = `${targets.length}명에게 보냄${off ? ` · 오프라인 ${off}명` : ''}`;
  }
  // 글을 쓰는 동안 내 아바타가 입력줄 왼쪽에 나타나 눈을 깜빡인다(내가 지금 쓰고 있다는 표시)
  const av = $('me-av');
  if (av) { av.hidden = !text && !ta.value.trim(); if (!av.hidden && !av.firstChild && me) av.innerHTML = Avatar.html(me.name, { human: true, size: 32 }); }
  if ($('to').dataset.k !== text) { $('to').dataset.k = text; $('to').innerHTML = text ? '<span>' + esc(text) + '</span>' : ''; }
}
// 개수 배지: 두 자리까지 원, 99를 넘으면 99+를 작은 글씨로
function setCount(id, n) { const e = $(id); e.textContent = n > 99 ? '99+' : n || ''; e.classList.toggle('big', n > 99); }
// 내 아바타 눈 깜빡임: 몇 초마다 눈을 잠깐 납작하게 접는다(CSS 애니메이션 대신 스크립트로 해서 어느 브라우저에서나 보인다)
(function blinkLoop() {
  const av = $('me-av');
  if (av && !av.hidden) {
    const eyes = av.querySelectorAll('.eye');
    eyes.forEach((e) => e.setAttribute('transform', 'translate(0 3) scale(1 .12) translate(0 -3)'));
    setTimeout(() => eyes.forEach((e) => e.removeAttribute('transform')), 110);
  }
  setTimeout(blinkLoop, 1000 + Math.random() * 1800);
})();
// 몸 전체가 가끔 아주 살짝 통통 튄다
(function hopLoop() {
  const av = $('me-av');
  if (av && !av.hidden && av.animate) {
    av.animate([
      { transform: 'translateY(0) scale(1,1)' },
      { transform: 'translateY(-3px) scale(.97,1.04)', offset: .3 },
      { transform: 'translateY(0) scale(1.04,.96)', offset: .55 },
      { transform: 'translateY(-1px) scale(1,1)', offset: .75 },
      { transform: 'translateY(0) scale(1,1)' }
    ], { duration: 560, easing: 'ease-out' });
  }
  setTimeout(hopLoop, 2200 + Math.random() * 2200);
})();

function closePick() {
  pickMode = null; pickSig = ''; pick.hidden = true; pick.innerHTML = '';
  atBtn.setAttribute('aria-expanded', 'false');
  ta.removeAttribute('aria-activedescendant');
}

function highlight(i) {
  const rows = [...pick.children];
  if (!rows.length) return;
  pickIdx = (i + rows.length) % rows.length;
  rows.forEach((r, n) => r.setAttribute('aria-selected', String(n === pickIdx)));
  ta.setAttribute('aria-activedescendant', rows[pickIdx].id);
  rows[pickIdx].scrollIntoView({ block: 'nearest' });
}

function drawPick() {
  if (!pickMode) return;
  const q = pickMode === 'typed' ? (typedPart() || ['', ''])[1].toLowerCase() : '';
  const has = mentioned();
  const list = others();
  const opts = [{ name: 'all', note: `${list.length} members` }, ...list.map((x) => ({ name: x.name, note: statusText(x) }))]
    .filter((o) => o.name.toLowerCase().startsWith(q) || disp(o.name).toLowerCase().startsWith(q))
    // 치는 중인 글자 자체는 '넣음'으로 보지 않는다
    .map((o) => ({ ...o, done: pickMode === 'button' && (has.has(o.name) || has.has('all')) }));
  if (!list.length || !opts.length) { closePick(); return; }
  const sig = JSON.stringify(opts);
  if (sig === pickSig) return; // 2.5초마다 새로 그리면 초점과 누르기를 놓친다
  pickSig = sig;
  const current = pick.children[pickIdx]?.dataset.n;
  const focused = pick.contains(document.activeElement);
  pick.innerHTML = opts.map((o, i) => `<button type="button" role="option" id="pick-${i}" data-n="${esc(o.name)}"><span class="nm">@${esc(disp(o.name))}</span><small>${o.done ? '넣음 · ' : ''}${esc(o.note)}</small></button>`).join('');
  pick.hidden = false;
  atBtn.setAttribute('aria-expanded', 'true');
  highlight(Math.max(0, opts.findIndex((o) => o.name === current)));
  if (focused) pick.children[pickIdx].focus();
}

function openPick(mode) { pickMode = mode; pickSig = ''; drawPick(); }

function mention() {
  if (typedPart()) openPick('typed'); else closePick();
}

function choose(name) {
  let before = ta.value.slice(0, ta.selectionStart);
  let after = ta.value.slice(ta.selectionEnd);
  // 치다 만 @글자는 고른 이름으로 바꾼다
  const part = typedPart();
  const complete = part && (part[1] === 'all' || members.some((x) => x.name === part[1] || disp(x.name) === part[1]));
  if (part && (pickMode === 'typed' || !complete)) before = before.replace(/@[A-Za-z0-9_가-힣ㄱ-ㅎㅏ-ㅣ-]*$/, '');
  // @all과 개별 이름은 섞지 않는다
  if (name === 'all') {
    const known = new Set(members.map((x) => x.name));
    const drop = (s) => s.replace(/@([A-Za-z0-9][A-Za-z0-9_-]*) ?/g, (m, n) => (known.has(n) || n === 'all') ? '' : m);
    before = toL(drop(toI(before))); after = toL(drop(toI(after)));
  }
  const has = new Set([...toI(before + ' ' + after).matchAll(NAME_AT)].map((m) => m[1]));
  if (!has.has(name) && !has.has('all')) before += `${before && !/\s$/.test(before) ? ' ' : ''}@${disp(name)} `;
  ta.value = before + after;
  closePick();
  ta.focus();
  ta.setSelectionRange(before.length, before.length);
  ta.dispatchEvent(new Event('input')); // 높이와 받는 사람 수를 다시 맞춘다
  closePick();
}

// 고른 뒤에는 목록을 닫아 둔다
pick.addEventListener('mousedown', (e) => e.preventDefault());
pick.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choose(b.dataset.n); });
atBtn.addEventListener('mousedown', (e) => e.preventDefault());
atBtn.addEventListener('click', () => {
  if (pickMode) closePick(); else openPick('button');
  ta.focus();
});
document.addEventListener('click', (e) => { if (pickMode && e.target !== ta && !atBtn.contains(e.target) && !pick.contains(e.target)) closePick(); });
document.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (!$('img-back').hidden) { // 가장 위에 뜬 창부터 닫는다
    if (e.key === 'Escape') { e.preventDefault(); closePhoto(); }
    return;
  }
  if (!$('ah-back').hidden) {
    if (e.key === 'Escape') { e.preventDefault(); closeA2hs(); }
    return;
  }
  if (!$('ph-back').hidden) {
    if (e.key === 'Escape') { e.preventDefault(); closePhone(); }
    return;
  }
  if (!$('del-back').hidden) {
    if (e.key === 'Escape') { e.preventDefault(); closeDelete(); }
    return;
  }
  if ($('ch-menu')) {
    if (e.key === 'Escape') { e.preventDefault(); closeRoomMenu(true); }
    return;
  }
  if (!$('dlg-back').hidden) {
    if (e.key === 'Escape') { e.preventDefault(); closeDialog(); }
    return;
  }
  if (!pickMode) {
    if (e.key === 'Escape' && openGid) { e.preventDefault(); closeThread(true); }
    else if (e.key === 'Escape' && !$('act-confirm').hidden) { e.preventDefault(); closeConfirm(); }
    return;
  }
  const inPicker = e.target === ta || e.target === atBtn || pick.contains(e.target);
  if (e.key === 'Escape') { e.preventDefault(); closePick(); if (inPicker) ta.focus(); return; }
  if (!inPicker) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    highlight(pickIdx + (e.key === 'ArrowDown' ? 1 : -1));
    if (pick.contains(e.target)) pick.children[pickIdx].focus();
  }
});
// 스레드 답글 창의 @ 고르기
const rpick = $('rpick'), rAt = $('rat');
const rTyped = () => /(?:^|\s)@([A-Za-z0-9_가-힣ㄱ-ㅎㅏ-ㅣ-]*)$/.exec(rt.value.slice(0, rt.selectionStart));
function closeReplyPick() { rpick.hidden = true; rAt.setAttribute('aria-expanded', 'false'); }
function openReplyPick() {
  const q = (rTyped() || ['', ''])[1].toLowerCase();
  const list = [{ name: 'all', note: `${others().length} members` }, ...others().map((x) => ({ name: x.name, note: statusText(x) }))]
    .filter((o) => o.name.toLowerCase().startsWith(q) || disp(o.name).toLowerCase().startsWith(q));
  if (!others().length || !list.length) return closeReplyPick();
  rpick.innerHTML = list.map((o) => `<button type="button" role="option" data-n="${esc(o.name)}"><span class="nm">@${esc(disp(o.name))}</span><small>${esc(o.note)}</small></button>`).join('');
  rpick.hidden = false; rAt.setAttribute('aria-expanded', 'true');
}
rAt.addEventListener('mousedown', (e) => e.preventDefault());
rAt.addEventListener('click', () => { if (rpick.hidden) openReplyPick(); else closeReplyPick(); rt.focus(); });
rpick.addEventListener('mousedown', (e) => e.preventDefault());
rpick.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const at = rt.selectionStart, typed = rTyped();
  let before = rt.value.slice(0, at);
  if (typed) before = before.replace(/@[A-Za-z0-9_가-힣ㄱ-ㅎㅏ-ㅣ-]*$/, '');
  before += `${before && !/\s$/.test(before) ? ' ' : ''}@${disp(b.dataset.n)} `;
  rt.value = before + rt.value.slice(at);
  closeReplyPick(); rt.focus(); rt.setSelectionRange(before.length, before.length);
  rt.dispatchEvent(new Event('input')); closeReplyPick();
});
$('rt').addEventListener('input', () => { if ($('rt').value && rTyped()) openReplyPick(); else closeReplyPick(); });
$('rt').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !rpick.hidden) { e.preventDefault(); e.stopPropagation(); closeReplyPick(); } });
document.addEventListener('click', (e) => { if (!rpick.hidden && !rpick.contains(e.target) && !rAt.contains(e.target) && e.target !== $('rt')) closeReplyPick(); });
// 휴대폰 키보드는 화면을 줄이지 않고 덮는다. 스레드를 보이는 높이에 맞춰 첫 글이 가려지지 않게 한다
function fitThread() {
  const vv = window.visualViewport, box = $('thread');
  const up = !!vv && matchMedia('(max-width:760px)').matches && innerHeight - vv.height > 120;
  const opened = up && !box.classList.contains('kb');
  box.classList.toggle('kb', up);
  Object.assign(box.style, up ? { top: `${vv.offsetTop}px`, height: `${vv.height}px`, bottom: 'auto' } : { top: '', height: '', bottom: '' });
  if (opened) $('th-body').scrollTop = 0;
}
window.visualViewport?.addEventListener('resize', fitThread);
window.visualViewport?.addEventListener('scroll', fitThread);
let sending = false;
$('f').onsubmit = async (e) => {
  e.preventDefault();
  const body = ta.value.trim(), t = team, k = composing;
  if (!t || sending) return;
  const list = attsOf(t);
  if (list.some((x) => x.status !== 'done')) { showAttNote(); return; }
  // 서버는 받는 사람이 적힌 글이 있어야 한다. 사진만으로는 보낼 수 없다
  if (dm && toI(body) === '@' + dm.name) return;
  if (!body) { if (list.length) { $('to').dataset.k = '받는 사람을 선택해주세요'; $('to').innerHTML = '<span>받는 사람을 선택해주세요</span>'; } return; }
  closePick();
  sending = true; syncSend();
  $('err').textContent = '';
  try {
    const sent = list.slice();
    const r = await api(`/api/teams/${t}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body, ...(sent.length ? { images: sent.map((x) => x.name) } : {}) }) });
    attachments.set(t, attsOf(t).filter((x) => !sent.includes(x)));
    MAIN.over = false;
    if (composing === k) { ta.value = dm ? '@' + disp(dm.name) + ' ' : ''; ta.style.height = 'auto'; setDraft(k, ''); }
    else if ((draftAll()[k] || '').trim() === body) setDraft(k, '');
    markDrafts(); drawAtts(); showTo(); await refresh();
    $('list').scrollTop = $('list').scrollHeight;
    const skipped = r.images?.skipped || [];
    if (skipped.length) $('err').textContent = `${skipped.map(disp).join(', ')}에게는 사진 파일이 안 갔어요(글만 갔어요)`;
  } catch (er) { $('err').textContent = er.message; }
  finally { sending = false; syncSend(); }
};

// ---------- 사진 첨부 ----------
const attachments = new Map(); // 방마다 따로 둔다. 올린 이름은 그 방에서만 쓸 수 있다
const PHOTO_MAX = 4, PHOTO_BYTES = 5 * 1024 * 1024;
let attId = 0;
// 사진을 붙이는 자리는 둘이다: 아래 글 입력창(방마다), 스레드 답글 창(스레드마다). 올린 이름은 그 방에서만 쓴다
const MAIN = { key: () => team, box: 'atts', note: 'att-note', photo: 'photo', over: false };
const TH = { key: () => (openGid ? team + '#' + openGid : null), box: 'th-atts', note: 'th-att-note', photo: 'rphoto', over: false };
const attsOf = (k) => (k && attachments.get(k)) || [];
const syncSend = () => { const ats = attsOf(team); document.querySelector('button.send').disabled = sending || ats.some((x) => x.status !== 'done') || (!$('t').value.trim() && !ats.length); };
$('t').addEventListener('input', syncSend); syncSend();

function showAttNote(sc = MAIN) {
  const list = attsOf(sc.key());
  const note = list.some((x) => x.status === 'up') ? '사진을 올리는 중이라 아직 보낼 수 없어요'
    : list.some((x) => x.status === 'error') ? '올리지 못한 사진이 있어요. 다시 시도하거나 빼 주세요'
    : sc.over ? '사진은 4장까지예요' : '';
  if ($(sc.note).textContent !== note) $(sc.note).textContent = note;
  if (sc === TH) showHead(); else syncSend();
}

function drawAtts(sc = MAIN) {
  const list = attsOf(sc.key()), box = $(sc.box);
  const had = box.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  box.hidden = !list.length;
  box.innerHTML = list.map((x) => `<div class="att"><div class="att-pic">${x.preview ? `<img src="${esc(x.preview)}" alt="보낼 사진">` : ''}<button type="button" data-do="drop" data-id="${x.id}" class="att-del" aria-label="사진 삭제">${Icon.svg('close', 16)}</button></div>${x.status === 'up' ? '<span>Uploading…</span>' : ''}${x.status === 'error' ? `<span class="bad">${esc(x.error)}</span><button type="button" data-do="retry" data-id="${x.id}">다시 시도</button>` : ''}</div>`).join('');
  if (had) (box.querySelector(`[data-id="${had.id}"][data-do="${had.do}"]`) || box.querySelector(`[data-id="${had.id}"]`) || $(sc.photo)).focus();
  showAttNote(sc);
}

async function upload(t, x) {
  x.status = 'up'; x.error = ''; drawAtts(x.sc);
  try {
    if (x.file.size > PHOTO_BYTES) throw new Error('사진은 5MB까지 보낼 수 있어요');
    const r = await api(`/api/upload?team=${encodeURIComponent(t)}`, { method: 'POST', headers: { 'content-type': x.file.type }, body: x.file });
    x.name = r.name; x.status = 'done';
  } catch (er) {
    x.status = 'error';
    x.error = er instanceof TypeError ? '연결이 끊겨 올리지 못했어요' : er.message;
  }
  if (!attsOf(x.k).includes(x)) return; // 올리는 동안 뺀 사진
  say(x.status === 'done' ? '사진 올림' : '사진 올리기 실패');
  if (x.k === x.sc.key()) drawAtts(x.sc); else if (x.sc === TH) showHead();
}

function addPhotos(files, sc = MAIN) {
  const t = team, k = sc.key();
  const errBox = sc === TH ? $('th-err') : $('err');
  const photos = [...files].filter((f) => f.type.startsWith('image/'));
  if (!t || !k) return;
  if (!photos.length) { if (files.length) errBox.textContent = 'PNG, JPG, WEBP, GIF 사진만 보낼 수 있어요'; return; }
  const list = attsOf(k).slice();
  const room = PHOTO_MAX - list.length;
  sc.over = photos.length > room;
  if (sc.over) say('사진은 4장까지예요');
  const added = photos.slice(0, Math.max(0, room)).map((file) => ({ id: ++attId, file, status: 'up', preview: '', k, sc }));
  attachments.set(k, [...list, ...added]);
  errBox.textContent = '';
  drawAtts(sc); if (sc === MAIN) showTo();
  for (const x of added) {
    // 서버의 CSP가 blob: 주소를 막아서 미리보기는 data: 주소로 만든다
    const reader = new FileReader();
    reader.onload = () => { x.preview = reader.result; if (attsOf(k).includes(x) && k === sc.key()) drawAtts(sc); };
    reader.readAsDataURL(x.file);
    upload(t, x);
  }
}

$('photo').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { addPhotos($('file').files); $('file').value = ''; });
for (const sc of [MAIN, TH]) $(sc.box).addEventListener('click', (e) => {
  const b = e.target.closest('button[data-do]');
  if (!b) return;
  const t = team, k = sc.key(), list = attsOf(k), i = list.findIndex((x) => String(x.id) === b.dataset.id);
  if (i < 0) return;
  if (b.dataset.do === 'retry') { upload(t, list[i]); return; }
  attachments.set(k, list.filter((_, n) => n !== i));
  sc.over = false; drawAtts(sc); if (sc === MAIN) showTo();
  const rest = $(sc.box).querySelectorAll('[data-do="drop"]');
  (rest[Math.min(i, rest.length - 1)] || $(sc.photo)).focus();
});
$('rphoto').addEventListener('click', () => $('rfile').click());
$('rfile').addEventListener('change', () => { addPhotos($('rfile').files, TH); $('rfile').value = ''; });
ta.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  if (!e.clipboardData.getData('text/plain')) e.preventDefault();
  addPhotos(files);
});

const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
const dragOff = () => $('f').classList.remove('drag');
// 다른 곳에 놓아도 브라우저가 파일을 열며 화면을 벗어나지 않게 한다
for (const type of ['dragover', 'drop']) document.addEventListener(type, (e) => { if (hasFiles(e)) e.preventDefault(); if (type === 'drop') dragOff(); });
const mainBox = document.querySelector('main');
mainBox.addEventListener('dragover', (e) => { if (hasFiles(e) && !view && team) { e.preventDefault(); $('f').classList.add('drag'); } });
mainBox.addEventListener('dragleave', (e) => { if (!mainBox.contains(e.relatedTarget)) dragOff(); });
mainBox.addEventListener('drop', (e) => {
  if (!hasFiles(e) || view) return;
  e.preventDefault(); dragOff(); addPhotos(e.dataTransfer.files);
});

// ---------- 사진 보기 ----------
let photoFrom = null, photoSet = [], photoAt = 0;
// 한 글에 사진이 여러 장이면 좌우로 넘긴다(첫 장·마지막 장에서는 그쪽 버튼을 흐리게)
function showPhoto(i) {
  const n = photoSet.length; photoAt = Math.max(0, Math.min(n - 1, i));
  $('img-prev').setAttribute('aria-disabled', photoAt === 0); $('img-next').setAttribute('aria-disabled', photoAt === n - 1);
  $('img-full').src = photoSet[photoAt];
  $('img-full').alt = n > 1 ? `첨부한 사진 ${photoAt + 1} / ${n}` : '첨부한 사진';
  $('img-count').textContent = `${photoAt + 1} / ${n}`;
  for (const id of ['img-prev', 'img-next', 'img-count']) $(id).hidden = n < 2;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act="photo"]');
  if (!b) return;
  photoFrom = { el: b, src: b.dataset.src, box: b.closest('#list, #th-body, #bm-list')?.id };
  const all = [...(b.closest('.photos')?.querySelectorAll('[data-act="photo"]') || [b])];
  photoSet = all.map((x) => x.dataset.src); showPhoto(all.indexOf(b));
  $('img-back').hidden = false; coverMain();
  $('img-close').focus();
});
function closePhoto() {
  $('img-back').hidden = true; $('img-full').removeAttribute('src'); coverMain();
  if (!photoFrom) return;
  // 그사이 화면을 다시 그렸으면 같은 사진을 다시 찾는다
  const el = photoFrom.el.isConnected ? photoFrom.el : $(photoFrom.box)?.querySelector(`[data-src="${photoFrom.src}"]`);
  (el || ta).focus({ preventScroll: true });
}
$('img-close').addEventListener('click', closePhoto);
$('img-prev').addEventListener('click', () => showPhoto(photoAt - 1));
$('img-next').addEventListener('click', () => showPhoto(photoAt + 1));
document.addEventListener('keydown', (e) => {
  if ($('img-back').hidden || photoSet.length < 2 || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault(); showPhoto(photoAt + (e.key === 'ArrowLeft' ? -1 : 1));
});
$('img-back').addEventListener('click', (e) => { if (e.target === $('img-back')) closePhoto(); });

ta.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (pickMode && !e.shiftKey && (e.key === 'Enter' || (e.key === 'Tab' && pickMode === 'typed'))) {
    const name = pick.children[pickIdx]?.dataset.n;
    // 이름을 끝까지 친 상태의 Enter는 바로 보낸다
    const typed = typedPart()?.[1].normalize('NFC');
    const typedFull = pickMode === 'typed' && (typed === name || typed === disp(name));
    if (name && !typedFull) { e.preventDefault(); choose(name); return; }
  }
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('f').requestSubmit(); }
});
// ---------- 스레드 패널 ----------
const thread = $('thread'), rt = $('rt');
const narrow = matchMedia('(max-width:760px)');
// 쓰다 만 글: 채널, 개인 채팅, 스레드마다 따로 이 기기에 둔다. 다른 곳으로 옮기면 목록에 연필 표시가 뜬다
// 열쇠: '채널', '채널/@이름'(개인 채팅), '채널#글'(스레드). composing 은 지금 입력칸의 글이 속한 곳
let composing = '';
const draftKey = () => 'annex-drafts:' + (me ? me.name : '');
const draftAll = () => { try { return JSON.parse(localStorage.getItem(draftKey())) || {}; } catch { return {}; } };
function setDraft(k, text) {
  if (!k) return;
  const all = draftAll(), who = k.split('/@')[1];
  if (!text.trim() || (who && text.trim() === '@' + disp(who))) delete all[k]; else all[k] = text;
  try { localStorage.setItem(draftKey(), JSON.stringify(all)); } catch {}
}
function purgeDrafts(t) {
  const all = draftAll();
  for (const k of Object.keys(all)) if (k === t || k.startsWith(t + '/') || k.startsWith(t + '#')) delete all[k];
  try { localStorage.setItem(draftKey(), JSON.stringify(all)); } catch {}
}
const mainKey = () => (team ? (dm ? team + '/@' + dm.name : team) : '');
const saveMain = () => setDraft(composing, $('t').value);
function loadMain() {
  composing = mainKey();
  $('t').value = draftAll()[composing] || (dm ? '@' + disp(dm.name) + ' ' : '');
  markDrafts();
}
// 목록의 연필 표시. 지금 쓰고 있는 곳에는 띄우지 않는다
function markDrafts() {
  const keys = Object.keys(draftAll()), here = view ? '' : composing, open = openGid ? team + '#' + openGid : '';
  const set = (el, on) => {
    el.classList.toggle('has-draft', on);
    const mark = el.querySelector('.ch-draft');
    if (on && !mark) el.insertAdjacentHTML('beforeend', `<span class="ch-draft" role="img" aria-label="Draft">${Icon.svg('pen', 16)}</span>`);
    if (!on && mark) mark.remove();
  };
  document.querySelectorAll('#chs .ch[data-t]').forEach((el) => {
    const t = el.dataset.t;
    set(el, keys.some((k) => k !== here && k !== open && (k === t || k.startsWith(t + '#') || (t !== team && k.startsWith(t + '/')))));
  });
  document.querySelectorAll('#dms .ch[data-dm]').forEach((el) => { const k = team + '/@' + el.dataset.dm; set(el, k !== here && keys.includes(k)); });
}
let openGid = null, opener = null, excluded = new Set(), rootSig = '', repSig = '', chipSig = '', replying = false;
// 목록(최근 300개) 밖의 스레드는 인용 줄로 열 때 따로 가져와 여기 둔다
let older = null;
const rootById = (gid) => roots.find((r) => r.gid === gid) || (older?.gid === gid ? older : null);
const openRoot = () => rootById(openGid);
const inRoot = (gid) => (r) => r.gid === gid || r.replies.some((g) => g.gid === gid);
const fetchThread = async (t, gid) => threadsOf(await api(`/api/teams/${t}/messages?thread=${gid}`)).find(inRoot(gid)) || null;
async function openQuote(gid) {
  const t = team;
  $('err').textContent = '';
  try {
    let root = roots.find(inRoot(gid));
    if (!root) {
      const found = await fetchThread(t, gid);
      if (team !== t) return; // 그사이 다른 방으로 옮겼다
      if (!found) throw new Error('원글을 찾지 못했어요. 지워졌거나 너무 오래된 글이에요');
      root = older = found;
    }
    openThread(root.gid, 'quote', gid);
    const el = $(root.gid === gid ? 'th-root' : 'th-replies').querySelector(`[data-mid="${gid}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  } catch (er) { $('err').textContent = er.message; }
}
const participants = (root) => {
  const all = new Set([root, ...root.replies].flatMap((g) => [g.from, ...g.to]));
  return others().map((x) => x.name).filter((n) => all.has(n));
};
const coverMain = () => {
  const dialog = !$('dlg-back').hidden || !$('img-back').hidden || !$('del-back').hidden || !$('ph-back').hidden || !$('ah-back').hidden;
  const on = dialog || (!!openGid && narrow.matches);
  document.querySelector('main').inert = on; $('side').inert = on; thread.inert = dialog;
};
narrow.addEventListener('change', coverMain);

// 실제로 보낼 본문: 포함한 칩의 @이름 + 입력한 글
function replyPlan(root) {
  const text = rt.value.trim();
  const inText = new Set([...toI(text).matchAll(NAME_AT)].map((m) => m[1]));
  const prefix = inText.has('all') ? [] : participants(root).filter((n) => !excluded.has(n) && !inText.has(n));
  const body = [...prefix.map((n) => '@' + n), text].filter(Boolean).join(' ');
  return { text, body, ...recipientsOf(body) };
}

function showHead() {
  paint(rt);
  const root = openRoot();
  if (!root) return;
  const inThread = participants(root);
  const { text, bad, targets } = replyPlan(root);
  const m = targets.filter((x) => inThread.includes(x.name)).length;
  const extra = targets.length - m;
  let head = `스레드의 ${inThread.length}명 중 ${m}명에게`;
  if (extra) head += ` · 그 밖에 ${extra}명`;
  if (bad.length) head = `없는 멤버: ${bad.map((n) => '@' + n).join(' ')}`;
  else if (!targets.length) head = inThread.length ? head + ' · 받는 사람을 선택해주세요' : '';
  if ($('th-head').textContent !== head) $('th-head').textContent = head;
  // 받는 사람이 없으면 보내지 않는다. @ 없이 보내면 서버가 원글의 사람들에게 보내기 때문이다
  const pend = attsOf(TH.key()).some((x) => x.status !== 'done');
  $('rsend').disabled = replying || pend || !text || (!targets.length && inThread.length > 0) || bad.length > 0;
}

function drawChips(root) {
  const list = participants(root);
  const sig = JSON.stringify(list);
  if (sig !== chipSig) {
    chipSig = sig;
    const box = $('th-chips');
    const focused = box.contains(document.activeElement) ? document.activeElement.dataset.n : null;
    box.innerHTML = list.map((n) => `<button type="button" class="tchip" data-n="${esc(n)}">@${esc(disp(n))}</button>`).join('');
    if (focused) [...box.children].find((b) => b.dataset.n === focused)?.focus();
  }
  for (const b of $('th-chips').children) {
    const on = !excluded.has(b.dataset.n);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', `${b.dataset.n} ${on ? '빼기' : '다시 넣기'}`);
  }
}

// 패널을 다시 그려도 누르던 버튼에 초점을 되돌린다
function keepFocus(box, draw) {
  const { gid, act } = box.contains(document.activeElement) ? document.activeElement.dataset : {};
  draw();
  if (act) box.querySelector(`[data-gid="${gid}"][data-act="${act}"]`)?.focus({ preventScroll: true });
}

function drawRoot(root) {
  const { names, human } = people();
  const sig = JSON.stringify([root.body, root.to, [...human], stateOf[root.from], marked(root.gid), lookSig()]);
  if (sig === rootSig) return;
  rootSig = sig;
  const box = $('th-root');
  keepFocus(box, () => { box.innerHTML = msgHtml(root, { names, human, inList: false }); });
}

function drawThread() {
  if (!openGid) return;
  const root = openRoot();
  if (!root) return; // 최근 300개에서 밀려난 글은 마지막 화면을 그대로 둔다
  markSeen(root); // 패널을 열어 둔 동안 온 답글은 읽은 것으로 친다
  drawRoot(root);
  drawChips(root); showHead();
  const { names, human } = people();
  const sig = JSON.stringify([root.replies, [...human], stateOf, root.replies.map((g) => marked(g.gid)), lookSig()]);
  if (sig !== repSig) {
    const box = $('th-body');
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const first = !repSig;
    repSig = sig;
    if (first) thNew = false; else if (!stick && root.replies.length > thCount) thNew = true;
    thCount = root.replies.length;
    keepFocus($('th-replies'), () => { $('th-replies').innerHTML = root.replies.map((g) => msgHtml(g, { names, human, inList: false })).join('') || '<div class="empty">No replies yet</div>'; });
    if (stick && !first && !$('thq').value.trim()) box.scrollTop = box.scrollHeight;
  }
  markFound();
}
// 스레드 안에서 단어로 찾기: 원글과 답글을 방 검색과 같은 부분 일치로 찾는다. 순서는 그대로 두고 맞은 글만 표시한다
let findAt = '', findRoot = null;// 지금 보고 있는 글(gid). 새 답글이 와도 자리를 지킨다
function markFound(move) {
  // 원글이 최근 300개에서 밀려나면 화면에 남아 있는 마지막 내용에서 찾는다
  const now = openRoot(); if (now) findRoot = now;
  const root = findRoot; if (!root || root.gid !== openGid) return;
  const q = $('thq').value.trim().toLowerCase();
  const hits = q ? [root, ...root.replies].filter((g) => (disp(g.from) + ' ' + g.from + ' ' + toL(g.body) + ' ' + g.body).toLowerCase().includes(q)).map((g) => g.gid) : [];
  let i = hits.indexOf(findAt);
  if (move !== undefined) i = i < 0 || move === 0 ? 0 : (i + move + hits.length) % hits.length;
  if (i < 0 && hits.length) i = 0;
  findAt = hits[i] || '';
  let cur = null;
  $('th-body').querySelectorAll('.msg[data-mid]').forEach((m) => {
    m.classList.toggle('find-hit', hits.includes(m.dataset.mid));
    m.classList.toggle('find-cur', m.dataset.mid === findAt);
    if (m.dataset.mid === findAt) cur = m;
  });
  $('thq-n').textContent = !q ? '' : hits.length ? `${i + 1}/${hits.length}` : 'No matches';
  $('thq-prev').disabled = $('thq-next').disabled = hits.length < 2;
  if (move !== undefined) cur?.scrollIntoView({ block: 'center' });
}
function openFind(on) {
  $('th-search').hidden = !on; $('th-find').setAttribute('aria-expanded', String(on));
  $('thq').value = ''; findAt = ''; markFound();
  if (on) $('thq').focus();
}
$('th-find').addEventListener('click', () => openFind($('th-search').hidden));
$('thq').addEventListener('input', () => markFound(0));
$('thq-prev').addEventListener('click', () => markFound(-1));
$('thq-next').addEventListener('click', () => markFound(1));
$('thq').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== 'Escape') return;
  e.stopPropagation();
  if (e.isComposing || e.keyCode === 229) return; // 한글 조합 중의 Enter, Esc 는 조합에 쓴다
  e.preventDefault();
  if (e.key === 'Enter') markFound(e.shiftKey ? -1 : 1);
  else { openFind(false); $('th-find').focus(); }
});

function openThread(gid, act, from = gid) {
  if (!rootById(gid)) return;
  if (openGid) setDraft(team + '#' + openGid, rt.value);
  closePick();
  openGid = gid; opener = { gid: from, act };
  excluded = new Set(); rootSig = repSig = chipSig = ''; openFind(false);
  rt.value = draftAll()[team + '#' + gid] || ''; rt.style.height = 'auto';
  $('th-err').textContent = ''; TH.over = false; drawAtts(TH);
  thread.hidden = false;
  drawThread(); coverMain(); paintUnread();
  $('th-body').scrollTop = 0;
  rt.focus();
  lastSig = ''; render();
}

function closeThread(back) {
  if (!openGid) return;
  setDraft(team + '#' + openGid, rt.value);
  openGid = null; thread.hidden = true; coverMain();
  lastSig = ''; render(); markDrafts();
  if (back && opener) focusInList(opener.gid, opener.act);
}

async function deleteThread(gid) {
  const n = rootById(gid)?.replies.length || 0, t = team;
  if (!confirm(window.I18n.tr(`Delete this thread and its ${n} replies? This cannot be undone.`))) return;
  try { await api('/api/threads/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team: t, gid }) }); } catch (e) { $('err').textContent = e.message; return; }
  if (openGid === gid) closeThread();
  lastSig = ''; refresh();
}
$('list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'mark') toggleMark(team, b.dataset.gid);
  else if (b.dataset.act === 'pin') togglePin(b.dataset.gid);
  else if (b.dataset.act === 'del') deleteThread(b.dataset.gid);
  else if (b.dataset.act === 'reply' || b.dataset.act === 'bundle') openThread(b.dataset.gid, b.dataset.act);
  else if (b.dataset.act === 'quote') openQuote(b.dataset.gid);
});
$('th-body').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act="mark"]');
  if (!b) return;
  toggleMark(team, b.dataset.gid);
});

// ---------- 글자를 고른 채 링크 넣기 ----------
// 글자를 고르고 Ctrl/⌘+K를 누르거나, 고른 글자 위에 주소를 붙여 넣으면 [글자](주소)가 된다
const lkPop = document.createElement('form'); lkPop.id = 'lk-pop'; lkPop.hidden = true;
lkPop.innerHTML = '<input type="url" id="lk-url" placeholder="https://" aria-label="Link" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="submit" class="sn-save">Link</button>';
document.body.appendChild(lkPop);
let lkTa = null, lkRange = null;
const putLink = (ta, a, b, url) => {
  const label = ta.value.slice(a, b).replace(/[\[\]]/g, '');
  const md = `[${label}](${url})`; ta.value = ta.value.slice(0, a) + md + ta.value.slice(b);
  ta.focus(); ta.setSelectionRange(a + md.length, a + md.length); ta.dispatchEvent(new Event('input'));
};
const closeLk = (focus) => { lkPop.hidden = true; if (focus && lkTa) { lkTa.focus(); if (lkRange) lkTa.setSelectionRange(...lkRange); } };
function watchLink(ta) {
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && ta.selectionStart !== ta.selectionEnd) {
      e.preventDefault(); lkTa = ta; lkRange = [ta.selectionStart, ta.selectionEnd];
      const r = ta.getBoundingClientRect(); lkPop.hidden = false;
      lkPop.style.left = Math.max(8, Math.min(innerWidth - lkPop.offsetWidth - 8, r.left)) + 'px';
      lkPop.style.top = Math.max(8, r.top - lkPop.offsetHeight - 8) + 'px';
      $('lk-url').value = ''; $('lk-url').focus();
    }
  });
  ta.addEventListener('paste', (e) => {
    const url = (e.clipboardData?.getData('text') || '').trim();
    if (ta.selectionStart === ta.selectionEnd || !/^https?:\/\/\S+$/.test(url)) return;
    e.preventDefault(); putLink(ta, ta.selectionStart, ta.selectionEnd, url);
  });
}
watchLink($('t')); watchLink($('rt'));
lkPop.addEventListener('submit', (e) => {
  e.preventDefault(); const url = $('lk-url').value.trim();
  if (!/^https?:\/\/\S+$/.test(url)) { $('lk-url').setCustomValidity('http:// 또는 https:// 주소를 넣어 주세요'); $('lk-url').reportValidity(); return; }
  $('lk-url').setCustomValidity(''); lkPop.hidden = true; putLink(lkTa, lkRange[0], lkRange[1], url);
});
lkPop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLk(true); } });
document.addEventListener('click', (e) => { if (!lkPop.hidden && !e.composedPath().includes(lkPop)) closeLk(false); });

// ---------- AI 초대 (슬랙의 "사람 추가"처럼: 고르고 → 목록 확인 → 추가) ----------
// AI도 멤버다. 방 화면에서는 "초대"까지 걸어 두고(멤버 목록에 Invited로 보임), 실제 가입은 Mac의 AI 창에서 이뤄져서 그 요청 글을 만들어 준다
let invites = [];
const inv = document.createElement('div'); inv.id = 'inv'; inv.hidden = true; inv.setAttribute('role', 'dialog'); inv.setAttribute('aria-modal', 'true'); inv.setAttribute('aria-label', 'Invite AI'); document.body.appendChild(inv);
let invSel = [], invCands = null, invView = 'pick', invMsg = '', invGated = false;
const KIND_LABEL = { 'claude-code': 'Claude Code', codex: 'Codex' };
const nameOk = (n) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(n) || AnnexLabels.valid(n.normalize('NFC'));
async function loadCands() {
  try {
    const allTeams = await api('/api/teams');
    // 처음 초대는 무조건 #general: general 채널이 있으면 다른 채널에는 general 멤버만 고를 수 있다(새 AI 만들기도 general에서만)
    invGated = team !== 'general' && allTeams.includes('general');
    const teams = invGated ? ['general'] : allTeams.filter((x) => x !== team), seen = new Set(), out = [];
    const all = await Promise.all(teams.map((t) => api(`/api/teams/${t}/members`).catch(() => [])));
    for (const [i, ms] of all.entries()) for (const m of ms) {
      const type = m.types.find((x) => KIND_LABEL[x]);
      if (!type || seen.has(m.name)) continue; seen.add(m.name); out.push({ name: m.name, type, existing: true, room: teams[i] });
    }
    invCands = out;
  } catch { invCands = []; }
  if (!inv.hidden && invView === 'pick') invList();
}
// 종류 고르기(라디오). Gemini 는 아직 방에 넣을 수 없어 눌리지 않는다
const INV_KINDS = [['claude-code', 'Claude Code'], ['codex', 'Codex'], ['gemini', 'Gemini', true], ['soon', 'Coming soon', true]];
const invRadios = () => `<div class="inv-kinds" role="radiogroup" aria-label="AI type">${INV_KINDS.map(([v, l, off]) => `<label><input type="radio" name="inv-kind" value="${v}"${off ? ' disabled' : ''}><span>${l}</span></label>`).join('')}</div>`;
const invInRoom = () => [...members.filter((m) => !m.types.includes('human')).map((m) => ({ name: m.name, tag: 'In this channel' })), ...invites.map((x) => ({ name: x.name, tag: 'Invited' }))];
const ROLE_NAMES = [['', 'None'], ['do', 'Build'], ['review', 'Review'], ['research', 'Research'], ['oppose', 'Challenge']];
const roleName = (id) => ROLE_NAMES.find(([v]) => v === id && v)?.[1] || '';
const roleTag = (id) => (roleName(id) ? `<small class="role-tag">${roleName(id)}</small>` : '');
const roleOfName = (n) => members.find((m) => m.name === n)?.role || '';
// 역할이나 아바타가 바뀌면 글 목록을 다시 그린다
const lookSig = () => members.map((m) => m.role || '').join() + JSON.stringify(Avatar.seeds);
function applySeeds(next) {
  if (JSON.stringify(next) === JSON.stringify(Avatar.seeds)) return;
  Avatar.setSeeds(next);
  if (me) $('who').querySelector('.avatar')?.replaceWith(document.createRange().createContextualFragment(Avatar.html(me.name, { size: 24, human: true })));
}
const setRole = (name, role) => api('/api/roles', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team, name, role }) });
// general 은 기본 채널이라 역할 고르기를 보여 주지 않는다
const canRole = () => me.role === 'owner' && team !== 'general';
const invRoles = () => (canRole() ? `<div class="inv-sec inv-role-h">Role in this channel</div><div class="inv-kinds inv-roles" role="radiogroup" aria-label="Role in this channel">${ROLE_NAMES.map(([v, l]) => `<label><input type="radio" name="inv-role" value="${v}"${v ? '' : ' checked'}><span>${l}</span></label>`).join('')}</div>` : '');
const invKind = () => inv.querySelector('input[name="inv-kind"]:checked')?.value;
// 지금 적은 이름과 고른 종류. 이름과 종류가 다 있어야 추가할 수 있다
function invPick() {
  const typed = ($('inv-q').value || '').trim().normalize('NFC'), name = idOf(typed), type = invKind();
  if (!name || !type || !nameOk(name) || invInRoom().some((x) => x.name === name)) return null;
  const old = (invCands || []).find((c) => c.name === name);
  if (invGated && !old) return null; // general 이 아닌 채널에는 general 멤버만
  return old ? { name, type: old.type, existing: true } : { name, type, existing: false };
}
// 다른 방의 AI 이름이면 그 종류를 골라 두고, 추가 버튼을 켜거나 끈다
function invSync() {
  const q = idOf(($('inv-q').value || '').trim()), old = (invCands || []).find((c) => c.name === q);
  if (old) { const r = inv.querySelector(`input[name="inv-kind"][value="${old.type}"]`); if (r) r.checked = true; }
  $('inv-go').disabled = !invPick();
  invAccounts();
}
// 새 AI 를 어떤 계정으로 켤지. 모델을 고르면 나온다(방 주인만)
const invAcct = {};
function invAccounts() {
  const box = $('inv-acct'), type = inv.querySelector('input[name="inv-kind"]:checked')?.value, q = idOf(($('inv-q').value || '').trim());
  const show = me.role === 'owner' && type && !(invCands || []).some((c) => c.name === q);
  box.hidden = !show;
  if (!show) return;
  if (invAcct[type] === undefined) {
    invAcct[type] = null;
    api('/api/accounts?type=' + type).then((r) => { invAcct[type] = r; if ($('inv-acct')) { $('inv-acct').dataset.drawn = ''; invAccounts(); } }).catch(() => { delete invAcct[type]; });
  }
  const key = type + (invAcct[type] ? '1' : '0');
  if (box.dataset.drawn === key) return;
  const was = box.querySelector('input:checked')?.value || '', got = invAcct[type];
  const opt = (v, label, small) => `<label class="inv-acc"><input type="radio" name="inv-acct" value="${esc(v)}" ${v === was ? 'checked' : ''}><span>${label}</span><small>${esc(small)}</small></label>`;
  box.innerHTML = `<div class="inv-sec">Account</div>${opt('', 'This computer\u2019s account', got?.here || '')}${(got?.saved || []).map((a) => opt(a.id, 'Saved account', a.email)).join('')}${opt('new', 'Sign in with another account', '')}`;
  if (!box.querySelector('input:checked')) box.querySelector('input').checked = true;
  box.dataset.drawn = key;
}
function invList() {
  const q = ($('inv-q').value || '').trim(), ql = q.toLowerCase();
  $('inv-q').setAttribute('placeholder', invGated ? 'Search AIs in #general' : 'Enter a name for this AI');
  const inRoom = invInRoom(), taken = new Set(inRoom.map((x) => x.name));
  const sug = (invCands || []).filter((c) => !taken.has(c.name) && (!ql || c.name.toLowerCase().includes(ql) || disp(c.name).toLowerCase().includes(ql)));
  const row = (n, small, attr) => `<button type="button" class="inv-row" ${attr}>${Avatar.html(n, { size: 28 })}<span class="inv-n">${esc(disp(n))}</span><small>${esc(small)}</small></button>`;
  let h = '';
  const bad = q && !nameOk(q) ? 'Use Korean or English letters, numbers, - and _.' : q && taken.has(idOf(q)) ? 'This AI is already in the channel.' : '';
  if ($('inv-err').textContent !== bad) $('inv-err').textContent = bad;
  $('inv-q').setAttribute('aria-invalid', String(!!bad)); $('inv-q').parentElement.classList.toggle('bad', !!bad);
  if (sug.length) h += `<div class="inv-sec">${invGated ? 'From #general' : 'From your other rooms'}</div>${sug.map((c) => row(c.name, KIND_LABEL[c.type], `data-add="${esc(c.name)}"`)).join('')}`;
  else if (invCands === null) h += '<p class="inv-hint">Loading…</p>';
  else if (invGated) h += '<p class="inv-hint">Invite new AIs to #general first. Then you can pick them here.</p><button type="button" class="inv-gen" data-gen>Go to #general</button>';
  else if (!q) h += '<p class="inv-hint">A new AI runs in a Terminal on your Mac.</p><ol class="inv-how"><li>Type a name and pick Claude Code or Codex.</li><li>Press Add to get a command.</li><li>Paste it into a new Terminal.</li></ol>';
  const mine = inRoom.filter((x) => !ql || x.name.toLowerCase().includes(ql) || disp(x.name).toLowerCase().includes(ql));
  if (mine.length) h += `<div class="inv-sec">In this channel · ${mine.length}</div>${mine.map((x) => `<div class="inv-row off">${Avatar.html(x.name, { size: 28 })}<span class="inv-n">${esc(disp(x.name))}</span><small>${x.tag}</small></div>`).join('')}`;
  $('inv-list').innerHTML = h;
  invSync();
}
function drawInv() {
  const head = `<div class="inv-top"><h2>${invView === 'pick' ? `Invite AI to #${esc(team)}` : 'Invited'}</h2><button type="button" id="inv-x" aria-label="Close" data-tip="Close">${Icon.svg('close', 20)}</button></div>`;
  if (invView === 'pick') {
    inv.innerHTML = `${head}<div class="inv-to"><input id="inv-q" placeholder="Enter a name for this AI" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="AI name" aria-describedby="inv-err"></div><p id="inv-err" role="alert"></p>${invRadios()}${invRoles()}<div id="inv-acct" hidden></div><div id="inv-list" class="inv-scroll"></div><div class="sn-btns inv-foot"><button type="button" id="inv-go" class="sn-save" disabled>Add</button></div>`;
    if (invGated) { const k = inv.querySelector('.inv-kinds:not(.inv-roles)'); if (k) k.hidden = true; }
    invList(); $('inv-q').focus();
  } else {
    const joined = (n) => members.some((m) => m.name === n) || invSel.some((x) => x.name === n && x.joined);
    // 방에 들어온 AI 는 실제 접속 상태를 보여 준다. 창이 켜지면 온라인으로 바뀐다
    const on = (n) => members.some((m) => m.name === n && m.online === true);
    const steps = invSel.map((x) => `<li class="inv-step ${on(x.name) ? 'ok' : ''}">${Avatar.html(x.name, { size: 28 })}<span class="inv-n">${esc(disp(x.name))}</span><small>${joined(x.name) ? (on(x.name) ? 'Online' : 'Offline') : 'Invited'}</small></li>`).join('');
    const allIn = invSel.length > 0 && invSel.every((x) => joined(x.name));
    const cmds = invSel.filter((x) => x.command && !on(x.name)).map((x) => `<div class="inv-run"><p>Press play, or paste it into a new Terminal.</p>${cmdBox(x)}${x.newLogin ? '<p>Switch your browser to that account, then sign in.</p>' : ''}</div>`).join('');
    const why = invMsg || (allIn || me.role === 'owner' ? '' : 'Only the room owner can add an AI.');
    inv.innerHTML = `${head}<ul class="inv-steps">${steps}</ul>${cmds}${why ? `<p class="inv-hint">${esc(why)}</p>` : ''}<div class="sn-btns inv-foot"><button type="button" id="inv-done" class="sn-save">Done</button></div>`;
  }
}
// 새 터미널을 연다
const openBtns = (name) => `<div class="inv-open"><button type="button" data-term="${esc(name)}">Open Terminal</button><span role="status"></span></div>`;
// 창을 닫은 AI 를 다시 켜는 명령
const restartCmd = (m) => (m.types.includes('codex') ? `cd ${m.project} && ${m.env || ''}~/.config/annex/start-room.sh agent ${m.name} codex` : `cd ${m.project} && ${m.env || ''}claude -c "출근해 줘" || ${m.env || ''}claude "출근해 줘"`);
// 명령 상자. 명령 이름과 나머지를 색으로 나눠 보여 준다(복사되는 글자는 그대로)
function colorCmd(c) {
  let head = true;
  return c.split(/(\s+)/).map((w) => { if (!w.trim()) return w; const op = w === '&&' || w === '||', k = head || op ? 'cmd' : 'arg'; head = op; return `<span class="${k}">${esc(w)}</span>`; }).join('');
}
function cmdBox(x) {
  const icon = (attr, name, label) => `<button type="button" ${attr} aria-label="${label}" data-tip="${label}">${Icon.svg(name, 24)}</button>`;
  return `<div class="inv-cmd"><code>${colorCmd(x.command)}</code>${icon(`data-term="${esc(x.name)}"`, 'play', 'Open Terminal')}${icon('data-cp', 'copycmd', 'Copy')}</div>`;
}
// 터미널은 확인을 받고 연다. 결과는 아래쪽 알림(토스트)으로 알린다
const toastBox = document.createElement('div'); toastBox.id = 'toast'; toastBox.setAttribute('role', 'status'); document.body.appendChild(toastBox);
let toastTimer = null;
function toast(text) {
  toastBox.innerHTML = `<span>${esc(text)}</span>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.innerHTML = ''; }, 3000);
}
const ask = document.createElement('div'); ask.id = 'ask-back'; ask.className = 'back'; ask.hidden = true; document.body.appendChild(ask);
let askName = '', askFrom = null;
function askOpen(name, from) {
  askName = name; askFrom = from;
  ask.innerHTML = `<div id="ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-text"><h2 id="ask-title">Open Terminal</h2><p id="ask-text">Open a Terminal on your Mac and start this AI?</p><div class="sn-btns"><button type="button" id="ask-no">Cancel</button><button type="button" id="ask-ok" class="sn-save">OK</button></div></div>`;
  ask.hidden = false; $('ask-ok').focus();
}
function closeAsk() { ask.hidden = true; askFrom?.focus(); }
ask.addEventListener('click', async (e) => {
  e.stopPropagation(); // 뒤에 있는 프로필 창과 메뉴가 바깥 누름으로 닫히지 않게
  if (e.target === ask || e.target.closest('#ask-no')) return closeAsk();
  if (!e.target.closest('#ask-ok')) return;
  ask.hidden = true;
  try {
    await api('/api/agent-open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: askName }) });
    closeProfile(false); closeMemMenu(); toast('Started.');
  } catch (er) { toast(er.message); }
});
ask.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); closeAsk(); }
  else if (e.key === 'Tab') { e.preventDefault(); $(document.activeElement === $('ask-ok') ? 'ask-no' : 'ask-ok').focus(); }
});
// 복사와 터미널 열기 누름. 처리한 누름이면 true
async function openClick(e) {
  const cp = e.target.closest('[data-cp]');
  if (cp) { try { await navigator.clipboard.writeText(cp.parentElement.querySelector('code').textContent); cp.innerHTML = Icon.svg('check', 24); setTimeout(() => { cp.innerHTML = Icon.svg('copycmd', 24); }, 1500); } catch {} return true; }
  const b = e.target.closest('[data-term]');
  if (!b) return false;
  e.stopPropagation();
  askOpen(b.dataset.term, b);
  return true;
}
function closeInv() { inv.hidden = true; $('inv-open').setAttribute('aria-expanded', 'false'); }
function openInv() { for (const k of Object.keys(invAcct)) delete invAcct[k]; invSel = []; invCands = null; invView = 'pick'; invMsg = ''; invGated = team !== 'general' && teamList.includes('general'); drawInv(); inv.hidden = false; $('inv-open').setAttribute('aria-expanded', 'true'); loadCands(); }
inv.addEventListener('input', (e) => { if (e.target.id === 'inv-q') invList(); });
inv.addEventListener('change', (e) => { if (e.target.name === 'inv-kind') invSync(); });
inv.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeInv(); $('inv-open').focus(); }
  else if (e.key === 'Enter' && e.target.id === 'inv-q') { e.preventDefault(); if (e.isComposing || e.keyCode === 229) return; if (!$('inv-go').disabled) $('inv-go').click(); }
});
inv.addEventListener('click', async (e) => {
  if (await openClick(e)) return;
  const add = e.target.closest('[data-add]'), gen = e.target.closest('[data-gen]'), id = e.target.closest('button')?.id;
  if (gen) { closeInv(); pickTeam('general'); }
  else if (add) { $('inv-q').value = add.dataset.add; invList(); $('inv-go').focus(); }
  else if (id === 'inv-x' || id === 'inv-done') { closeInv(); $('inv-open').focus(); }
  else if (id === 'inv-go' && invPick()) {
    invSel = [invPick()];
    const account = $('inv-acct').hidden ? '' : (inv.querySelector('input[name="inv-acct"]:checked')?.value || '');
    const role = inv.querySelector('input[name="inv-role"]:checked')?.value || '';
    const go = $('inv-go'); go.disabled = true;
    const J = { 'content-type': 'application/json' };
    try {
      for (const x of invSel) {
        // 한글 닉네임으로 새 AI를 초대하면 내부 이름은 서버가 만든다
        if (!x.existing && AnnexLabels.valid(x.name)) { const { id } = await api('/api/label-id', { method: 'POST', headers: J, body: JSON.stringify({ type: x.type, label: x.name }) }); LABELS[id] = x.name; x.name = id; }
        // 다른 방에 이미 있는 AI는 초대 없이 바로 넣는다(AI 창이 직접 가입하는 것과 같은 일을 서버가 한다)
        const join = () => api('/api/join-existing', { method: 'POST', headers: J, body: JSON.stringify({ team, name: x.name, account }) });
        if (x.existing && me.role === 'owner') { try { await join(); x.joined = true; } catch (err) { invMsg = err.message; } }
        if (!x.joined) invites = await api('/api/invites', { method: 'POST', headers: J, body: JSON.stringify({ team, name: x.name, type: x.type }) });
        // 새 AI 는 서버가 바로 가입시킨다
        if (!x.joined && !x.existing && me.role === 'owner') { try { const made = await join(); x.command = made.command; x.account = made.account; x.newLogin = account === 'new'; x.joined = true; invites = invites.filter((i) => i.name !== x.name); } catch (err) { invMsg = err.message; } }
      }
    } catch (err) { invMsg = err.message; }
    const added = invSel.filter((x) => x.joined).map((x) => x.name);
    // 역할은 "추가했어요" 글보다 먼저 정해야 그 글부터 함께 간다
    if (role) for (const n of added) { try { await setRole(n, role); } catch (err) { invMsg = err.message; } }
    if (added.length) { try { await api(`/api/teams/${team}/messages`, { method: 'POST', headers: J, body: JSON.stringify({ body: `${added.map((n) => '@' + n).join(' ')} ${team} 채널에 추가했어요. 이 채널의 글도 확인하고 답해 주세요.` }) }); } catch {} members = await api(`/api/teams/${team}/members`).catch(() => members); }
    $('mems').innerHTML = memberList(members); invView = 'done'; drawInv();
  }
});
$('inv-open').addEventListener('click', () => { if (inv.hidden) openInv(); else closeInv(); });
$('list').addEventListener('click', (e) => { if (e.target.closest('#empty-inv') && inv.hidden) openInv(); });
document.addEventListener('click', (e) => { if (!inv.hidden && !e.composedPath().includes(inv) && !e.target.closest('#inv-open, #hd-inv, #empty-inv')) closeInv(); });
$('mems').addEventListener('click', (e) => {
  const g = e.target.closest('[data-grp]'); if (!g) return;
  const key = g.dataset.grp, off = g.getAttribute('aria-expanded') === 'true';
  g.setAttribute('aria-expanded', String(!off)); g.parentElement.nextElementSibling.hidden = off;
  let l = []; try { l = JSON.parse(localStorage.getItem('grp-off') || '[]'); } catch {}
  l = l.filter((x) => x !== key); if (off) l.push(key); localStorage.setItem('grp-off', JSON.stringify(l));
});
$('mems').addEventListener('click', async (e) => {
  const ac = e.target.closest('[data-accept]');
  if (ac) {
    try {
      const r = await api('/api/join-existing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team, name: ac.dataset.accept }) });
      lastSig = ''; await refresh();
      if (r.command) $('err').textContent = `${ac.dataset.accept}: Mac의 새 터미널에서 ${r.command} 를 실행해 주세요.`;
    } catch (err) { $('err').textContent = err.message; }
    return;
  }
  const x = e.target.closest('[data-uninvite]'); if (!x) return;
  try { invites = await api('/api/invites', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team, name: x.dataset.uninvite }) }); $('mems').innerHTML = memberList(members); } catch (err) { $('err').textContent = err.message; }
});

$('th-close').addEventListener('click', () => closeThread(true));
$('th-chips').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !openRoot()) return;
  if (excluded.has(b.dataset.n)) excluded.delete(b.dataset.n); else excluded.add(b.dataset.n);
  drawChips(openRoot()); showHead();
});
rt.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  if (!e.clipboardData.getData('text/plain')) e.preventDefault();
  addPhotos(files, TH);
});
rt.addEventListener('input', () => { showHead(); if (openGid) setDraft(team + '#' + openGid, rt.value); });
rt.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('rf').requestSubmit(); } });
$('rf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const root = openRoot();
  if (!root || replying) return;
  const { text, body, bad, targets } = replyPlan(root);
  if (!text || (!targets.length && participants(root).length) || bad.length) return;
  const gid = root.gid, t = team, sent = rt.value, k = TH.key(), pics = attsOf(k).slice();
  if (pics.some((x) => x.status !== 'done')) { showAttNote(TH); return; }
  replying = true; $('th-err').textContent = ''; showHead();
  try {
    const r = await api(`/api/teams/${t}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body, reply_to: gid, ...(pics.length ? { images: pics.map((x) => x.name) } : {}) }) });
    if (r.dup) throw new Error('방금 같은 글을 보냈어요. 잠시 뒤에 다시 보내 주세요');
    attachments.set(k, attsOf(k).filter((x) => !pics.includes(x))); TH.over = false;
    if (openGid === gid) drawAtts(TH);
    const skipped = r.images?.skipped || [];
    if (skipped.length && openGid === gid) $('th-err').textContent = `${skipped.map(disp).join(', ')}에게는 사진 파일이 안 갔어요(글만 갔어요)`;
    setDraft(t + '#' + gid, '');
    // 기다리는 동안 새로 친 글은 지우지 않는다
    if (openGid === gid && team === t && rt.value === sent) { rt.value = ''; rt.style.height = 'auto'; }
    await refresh();
    if (openGid === gid) $('th-body').scrollTop = $('th-body').scrollHeight;
  } catch (er) {
    if (openGid === gid) $('th-err').textContent = `답글을 보내지 못했어요. ${er.message}`;
  } finally { replying = false; showHead(); }
});

// ---------- 방 만들기 ----------
const nn = $('nn');
let creating = false, dialogRun = 0;
const syncOk = () => {
  $('nn-ok').disabled = creating || !nn.value.trim();
  $('nn-ok').textContent = creating ? '만드는 중…' : '만들기';
};
function openDialog() {
  closePick();
  dialogRun++;
  nn.value = ''; $('nn-err').textContent = ''; syncOk();
  $('dlg-back').hidden = false; coverMain();
  nn.focus();
}
function closeDialog() {
  dialogRun++;
  $('dlg-back').hidden = true; coverMain();
  $('add').focus();
}
$('add').addEventListener('click', openDialog);
$('nn-cancel').addEventListener('click', closeDialog);
nn.addEventListener('input', () => { $('nn-err').textContent = ''; syncOk(); });
nn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.isComposing) e.preventDefault(); });
$('nf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = nn.value.trim();
  if (!name || creating) return;
  const run = dialogRun;
  creating = true; $('nn-err').textContent = ''; syncOk();
  try {
    await api('/api/teams', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
    await loadTeams(name);
    // 기다리는 동안 창을 닫았으면 목록만 고치고 화면은 옮기지 않는다
    if (run === dialogRun) {
      closeDialog();
      await pickTeam(name);
      openInv();
    }
  } catch (er) {
    if (run === dialogRun) $('nn-err').textContent = er.message;
  } finally { creating = false; syncOk(); }
});

// ---------- 북마크 ----------
let bookmarks = [], bmLoaded = false, bmFailed = false, bmHtml = '', bmTab = 'all';
const isHuman = (n) => (me && n === me.name) || members.some((m) => m.name === n && m.types.includes('human'));
const BM_PICK = { all: () => true, ai: (b) => !isHuman(b.from), person: (b) => isHuman(b.from), reply: (b) => !!String(b.body).match(REPLY_LINE) };
// 북마크와 활동 목록의 아바타
const listAvatar = (name) => `<span class="li-av">${Avatar.html(name, { size: 28, human: isHuman(name) })}</span>`;
const bmBusy = new Set();
const bmKey = (t, gid) => `${t}|${gid}`;
function marked(gid) { return bookmarks.some((b) => b.team === team && b.gid === gid); }
const bmRequest = (method, t, gid) => api('/api/bookmarks', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team: t, gid }) });

function redrawMarks() {
  lastSig = ''; render(); drawThread(); drawBookmarks();
}
async function loadBookmarks() {
  bmFailed = false; drawBookmarks();
  try { bookmarks = await api('/api/bookmarks'); bmLoaded = true; } catch { bmFailed = true; }
  redrawMarks();
}

async function toggleMark(t, gid) {
  const key = bmKey(t, gid);
  if (bmBusy.has(key)) return;
  bmBusy.add(key);
  const old = bookmarks.find((b) => b.team === t && b.gid === gid);
  // 먼저 화면을 바꾸고, 실패하면 되돌린다
  bookmarks = old ? bookmarks.filter((b) => b !== old) : [...bookmarks, { team: t, gid, pending: true, saved: new Date().toISOString() }];
  $('err').textContent = '';
  redrawMarks();
  try {
    await bmRequest(old ? 'DELETE' : 'POST', t, gid);
    if (!old) bookmarks = await api('/api/bookmarks').catch(() => bookmarks);
  } catch (er) {
    bookmarks = bookmarks.filter((b) => !(b.team === t && b.gid === gid));
    if (old) bookmarks.push(old);
    $('err').textContent = `북마크를 바꾸지 못했어요. ${er.message}`;
  } finally { bmBusy.delete(key); redrawMarks(); }
}

function drawBookmarks() {
  setCount('bmcount', bookmarks.length);
  if ($('bm').hidden) return;
  const all = bookmarks.filter((b) => !b.pending).sort((x, y) => new Date(y.saved) - new Date(x.saved));
  const items = all.filter(BM_PICK[bmTab]);
  $('bm-n').textContent = bmLoaded ? `${all.length}` : '';
  const state = $('bm-state');
  if (bmFailed) {
    state.innerHTML = '북마크를 불러오지 못했어요. <button type="button">다시 시도</button>';
    state.querySelector('button').onclick = loadBookmarks;
  } else state.textContent = !bmLoaded ? 'Loading…' : items.length ? '' : all.length ? 'No bookmarks in this tab' : 'No bookmarks yet. Use the Bookmark button on a message.';
  const html = items.map((b) => {
    const key = bmKey(b.team, b.gid);
    const { text: body, images } = splitImages(String(b.body).replace(REPLY_LINE, ''));
    const at = new Date(b.at).toLocaleString(loc(), { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    return `<article class="bm-item" data-k="${esc(key)}">${listAvatar(b.from)}<div class="li-main"><div class="meta"><b>${esc(disp(b.from))}</b> · ${esc(at)} · #${esc(b.team)}</div>${foldHtml(b.gid, body, rich(body, new Set()))}${photosHtml(b.team, images, b.gid)}<div class="bm-actions"><button type="button" data-do="remove">Remove bookmark</button><button type="button" data-do="go">Go to thread</button></div></div></article>`;
  }).join('');
  if (html === bmHtml) return; // 같은 내용이면 다시 그리지 않아 초점을 지킨다
  bmHtml = html;
  $('bm-list').innerHTML = html;
}

let view = null; // null = 대화, 'bm' = 북마크, 'act' = 활동
function showView(v) {
  if (v) saveMain();
  view = v;
  if (v) { dm = null; $('dm-bar').hidden = true; }
  $('list').hidden = !!v; $('f').hidden = !!v;
  for (const [name, box, nav] of [['bm', 'bm', 'bmnav'], ['act', 'act', 'actnav']]) {
    $(box).hidden = v !== name;
    $(nav).classList.toggle('on', v === name);
    if (v === name) $(nav).setAttribute('aria-current', 'page'); else $(nav).removeAttribute('aria-current');
  }
  $('act-confirm').hidden = true; $('act-all').hidden = v !== 'act';
  if (typeof drawTopic === 'function') drawTopic();
}
function enterView(v, title) {
  closeThread(false); closePick();
  showView(v);
  document.querySelectorAll('#chs .ch').forEach((c) => c.classList.remove('on'));
  $('title').textContent = title; $('err').textContent = ''; $('side').classList.remove('open'); syncHead();
}
async function openBookmarks() {
  enterView('bm', 'Bookmarks');
  drawBookmarks();
  $('bm-title').focus();
  await loadBookmarks();
}
$('bmnav').addEventListener('click', openBookmarks);

// inThread 면 답글이 없는 글도 스레드를 연다
async function goTo(b, inThread) {
  $('err').textContent = '';
  try {
    if (!(await loadTeams()).includes(b.team)) throw new Error('그 방을 찾지 못했어요');
    query = ''; $('q').value = '';
    await pickTeam(b.team);
    if (team !== b.team || view) return; // 그사이 다른 곳으로 옮겼다
    const root = roots.find((r) => r.gid === b.gid || r.replies.some((g) => g.gid === b.gid));
    if (!root) throw new Error('원글이 오래되어 대화에서 찾지 못했어요');
    if (inThread || root.gid !== b.gid) openThread(root.gid, 'reply');
    const el = $(root.gid !== b.gid ? 'th-replies' : inThread ? 'th-root' : 'list').querySelector(`[data-mid="${b.gid}"]`);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  } catch (er) { $('err').textContent = er.message; }
}

$('bm-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-do]');
  if (!btn) return;
  const item = btn.closest('.bm-item'), key = item.dataset.k;
  const b = bookmarks.find((x) => bmKey(x.team, x.gid) === key);
  if (!b) return;
  const act = btn.dataset.do;
  const index = [...$('bm-list').children].indexOf(item);
  const focusAt = (i, what) => {
    const next = $('bm-list').children[Math.min(i, $('bm-list').children.length - 1)];
    (next?.querySelector(`[data-do="${what}"]`) || $('bm-title')).focus();
  };
  if (act === 'go') { await goTo(b, true); return; }
  const done = toggleMark(b.team, b.gid);
  focusAt(index, 'remove');
  await done;
});

// ---------- 활동 ----------
let activity = null, actFailed = false, actBusy = false, actTab = 'all', actHtml = '', knownUnread = null;
const readHere = new Set(); // 서버 답보다 먼저 읽음으로 보인다
const actKey = (x) => `${x.team}|${x.gid}`;
// 내게 온 안 읽은 글: 활동과 같은 기준으로 채널의 글과 목록에도 표시한다. 다시 그리지 않고 표시만 바꿔 누르던 버튼이 사라지지 않게 한다
function paintUnread() {
  const list = activity ? activity.items.filter(isUnread) : [];
  const keys = new Set(list.map(actKey));
  document.querySelectorAll('#list .msg[data-mid], #th-body .msg[data-mid]').forEach((m) => {
    const on = keys.has(actKey({ team, gid: m.dataset.mid })), tag = m.querySelector('.meta .tag.new');
    m.classList.toggle('is-unread', on);
    if (on && !tag) m.querySelector('.meta').insertAdjacentHTML('beforeend', ' <span class="tag new">Unread</span>');
    if (!on && tag) tag.remove();
  });
  const badge = (el, n) => {
    let b = el.querySelector('.ch-unread');
    el.classList.toggle('has-unread', n > 0);
    if (!n) { b?.remove(); return; }
    if (!b) { el.insertAdjacentHTML('beforeend', '<span class="ch-unread"></span>'); b = el.querySelector('.ch-unread'); }
    if (b.textContent !== String(n)) { b.textContent = n; b.setAttribute('aria-label', `${n} unread`); }
  };
  document.querySelectorAll('#chs .ch[data-t]').forEach((el) => badge(el, list.filter((x) => x.team === el.dataset.t).length));
  document.querySelectorAll('#dms .ch[data-dm]').forEach((el) => badge(el, list.filter((x) => x.team === team && x.from === el.dataset.dm).length));
}
// 채널 메뉴의 모두 읽음: 내게 온 글과 새 답글 표시를 함께 지운다
async function readChannel(t) {
  const keys = (activity ? activity.items : []).filter((x) => x.team === t && isUnread(x)).map(actKey);
  keys.forEach((k) => readHere.add(k)); drawActivity();
  const mark = { base: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), t: {} };
  if (t === team) { seen = mark; saveSeen(); lastSig = ''; render(); }
  else { try { localStorage.setItem('seen:' + t, JSON.stringify(mark)); } catch {} }
  try { await markRead({ team: t, all: true }); }
  catch (er) { keys.forEach((k) => readHere.delete(k)); drawActivity(); $('err').textContent = `읽음 처리를 못 했어요. ${er.message}`; }
}
// 글을 누르거나 초점을 주면 읽음
function readMsg(e) {
  const m = e.target.closest('.msg.is-unread'); if (!m) return;
  const item = { team, gid: m.dataset.mid }, key = actKey(item);
  readHere.add(key); drawActivity();
  markRead(item).catch((er) => { readHere.delete(key); drawActivity(); $('err').textContent = `읽음 처리를 못 했어요. ${er.message}`; });
}
for (const id of ['list', 'th-body']) for (const type of ['focusin', 'click']) $(id).addEventListener(type, readMsg);
// 글 영역을 누르면 쓴 사람을 입력칸에 부른다. 단추·링크·사진·코드를 누르거나 글자를 고르는 중이면 그대로 둔다
for (const [id, input] of [['list', 't'], ['th-body', 'rt']]) $(id).addEventListener('click', (e) => {
  const m = e.target.closest('.msg');
  if (!m || m.classList.contains('me') || e.target.closest('button, a, input, textarea, img, pre, code, [data-prof], [data-act]') || String(getSelection())) return;
  const from = m.querySelector('.meta b[data-prof]')?.dataset.prof, box = $(input);
  if (!from || box.disabled) return;
  const call = '@' + disp(from);
  if (!(box.value + ' ').includes(call + ' ')) {
    box.value = (box.value && !/\s$/.test(box.value) ? box.value + ' ' : box.value) + call + ' ';
    box.dispatchEvent(new Event('input'));
  }
  box.focus(); box.setSelectionRange(box.value.length, box.value.length);
});
// 맨 아래에서 더 당겼다 놓으면 모두 읽음(손가락, 휠, 트랙패드). 살살 내려 읽는 것과 화면이 저절로 내려가는 것은 세지 않는다
const atEnd = (box) => box.scrollHeight - box.scrollTop - box.clientHeight <= 8;
const hasUnread = (box) => (box.id === 'list' && !dm ? !!activity?.items.some((x) => x.team === team && isUnread(x)) || roots.some(unread) : !!box.querySelector('.msg.is-unread'));
function readByPush(box) {
  if (!atEnd(box) || query || !hasUnread(box)) return false;
  if (box.id === 'list' && !dm) readChannel(team);
  else box.querySelectorAll('.msg.is-unread').forEach((m) => readMsg({ target: m }));
  return true;
}
const PULL = 160; // 이만큼 당겼다 놓으면 읽음·새로고침. 실수로 당겨지지 않게 넉넉히
const pullHint = document.createElement('div'); pullHint.id = 'pull-read'; pullHint.hidden = true; pullHint.setAttribute('aria-hidden', 'true'); document.body.appendChild(pullHint);
for (const id of ['list', 'th-body']) {
  const box = $(id);
  let sum = 0, last = 0, endAt = null, settle = null, y = null, pulled = 0, floor = 0, mid = 0;
  const reset = () => { y = null; pulled = 0; sum = 0; clearTimeout(settle); box.style.transform = ''; pullHint.hidden = true; };
  // 올리기 전 바닥을 적어 둔다
  const hold = () => { const r = box.getBoundingClientRect(); floor = r.bottom; mid = r.left + r.width / 2; };
  const draw = () => {
    const shift = Math.min(pulled / 2, 64);
    box.style.transform = shift ? `translateY(${-shift}px)` : '';
    pullHint.hidden = shift < 8;
    pullHint.textContent = pulled >= PULL ? 'Release to mark all read' : 'Pull to mark all read';
    pullHint.classList.toggle('ready', pulled >= PULL);
    pullHint.style.left = `${mid}px`;
    pullHint.style.top = `${floor - shift / 2}px`; // 당겨서 생긴 빈 영역 가운데
  };
  const release = () => { const go = pulled >= PULL; reset(); if (!go) return; readByPush(box); toast('Marked all read'); };
  // 휠과 트랙패드: 맨 아래에 서 있다가 내리면 바로 세고, 내려오다 닿았으면 0.3초 뒤부터 센다(미끄러짐 제외). 0.45초 멈추면 놓은 것으로 본다
  box.addEventListener('wheel', (e) => {
    const fresh = e.timeStamp - last > 450;
    last = e.timeStamp;
    if (fresh) { reset(); endAt = atEnd(box) ? -Infinity : null; }
    if (!atEnd(box) || query) { endAt = null; if (sum) reset(); return; }
    if (endAt === null) endAt = e.timeStamp;
    if (e.timeStamp - endAt < 300) return;
    if (!sum) hold();
    sum = Math.max(0, sum + e.deltaY * (e.deltaMode === 1 ? 16 : 1));
    pulled = sum / 4; draw();
    clearTimeout(settle); settle = setTimeout(release, 450);
  }, { passive: true });
  box.addEventListener('touchstart', (e) => {
    reset();
    // 당기기 시작할 때 이미 맨 아래일 때만. 안 읽은 글이 없어도 안내는 보인다
    if (e.touches.length !== 1 || !atEnd(box) || query) return;
    y = e.touches[0].clientY; hold();
  }, { passive: true });
  box.addEventListener('touchmove', (e) => { if (y === null) return; pulled = Math.max(0, y - e.touches[0].clientY); draw(); }, { passive: true });
  box.addEventListener('touchend', () => { if (y !== null) release(); }, { passive: true });
  box.addEventListener('touchcancel', reset, { passive: true });
  if (id === 'list') pullDown(box); // 스레드는 당겨도 움직이지 않는다
}
// 맨 위에서 아래로 당기면 새로고침. 위 당김(읽음) 뒤에 등록해야 안내 글이 덮이지 않는다
function pullDown(box) {
  let y = null, pulled = 0, sum = 0, last = 0, topAt = null, settle = null, base = 0, mid = 0;
  const done = () => { y = null; pulled = 0; sum = 0; clearTimeout(settle); box.style.transform = ''; pullHint.hidden = true; };
  const hold = () => { const r = box.getBoundingClientRect(); base = r.top; mid = r.left + r.width / 2; };
  const draw = () => {
    const shift = Math.min(pulled / 2, 64);
    if (shift < 8) return;
    box.style.transform = `translateY(${shift}px)`;
    pullHint.hidden = false;
    pullHint.textContent = pulled >= PULL ? 'Release to refresh' : 'Pull to refresh';
    pullHint.classList.toggle('ready', pulled >= PULL);
    pullHint.style.left = `${mid}px`;
    pullHint.style.top = `${base + shift / 2}px`;
  };
  const release = async () => {
    const go = pulled >= PULL;
    done();
    if (!go) return;
    // 쓰던 글이나 붙인 사진이 있으면 화면을 다시 열지 않고 글만 새로 받는다
    if ($('t').value.trim() || $('rt').value.trim() || attsOf(team).length) { lastSig = ''; await refresh(); toast('Refreshed'); }
    else location.reload();
  };
  // 휠과 트랙패드: 맨 위에 서 있다가 더 올릴 때만. 올라오다 닿았으면 0.3초 뒤부터 센다
  box.addEventListener('wheel', (e) => {
    const fresh = e.timeStamp - last > 450;
    last = e.timeStamp;
    if (fresh) { sum = 0; topAt = box.scrollTop <= 0 ? -Infinity : null; }
    if (box.scrollTop > 0 || e.deltaY > 0 && !sum) { topAt = null; if (sum) done(); return; }
    if (topAt === null) topAt = e.timeStamp;
    if (e.timeStamp - topAt < 300) return;
    if (!sum) hold();
    sum = Math.max(0, sum - e.deltaY * (e.deltaMode === 1 ? 16 : 1));
    if (!sum) return done();
    pulled = sum / 4; draw();
    clearTimeout(settle); settle = setTimeout(release, 450);
  }, { passive: true });
  box.addEventListener('touchstart', (e) => { y = e.touches.length === 1 && box.scrollTop <= 0 ? e.touches[0].clientY : null; pulled = 0; if (y !== null) hold(); }, { passive: true });
  box.addEventListener('touchmove', (e) => { if (y === null) return; pulled = Math.max(0, e.touches[0].clientY - y); draw(); }, { passive: true });
  box.addEventListener('touchend', () => { if (y !== null) release(); }, { passive: true });
  box.addEventListener('touchcancel', done, { passive: true });
}
const isUnread = (x) => x.unread && !readHere.has(actKey(x));
const unreadCount = () => activity ? activity.unread - activity.items.filter((x) => x.unread && readHere.has(actKey(x))).length : 0;
const markRead = (body) => api('/api/read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function loadActivity() {
  if (actBusy) return;
  actBusy = true;
  try {
    activity = await api('/api/activity');
    actFailed = false;
    const now = activity.items.filter(isUnread).map(actKey);
    const fresh = knownUnread ? now.filter((k) => !knownUnread.has(k)).length : 0;
    knownUnread = new Set([...(knownUnread || []), ...now]);
    if (fresh) say(`새 활동 ${fresh}개`);
  } catch { actFailed = true; }
  finally { actBusy = false; drawActivity(); }
}

const EMPTY = { all: 'Nothing for you yet', reply: 'No replies yet', unread: 'No unread messages', question: 'No questions waiting' };
const PICK = { all: () => true, reply: (x) => x.reply, unread: isUnread, question: (x) => x.question };

// 미리보기에서는 사진 줄을 "사진 N장"으로 줄인다. 서버가 400자에서 자르면 수를 알 수 없다
function preview(body) {
  const lines = String(body).split('\n');
  const isPhoto = (l) => /^\[이미지 [0-9a-f]/.test(l);
  const n = lines.filter(isPhoto).length;
  if (!n) return body;
  return [...lines.filter((l) => !isPhoto(l)), body.length >= 400 ? '사진' : `사진 ${n}장`].join('\n');
}

function drawActivity() {
  const unreadN = unreadCount();
  setCount('actcount', unreadN);
  paintUnread();
  $('actnav').setAttribute('aria-label', unreadN ? `Activity, ${unreadN} unread` : 'Activity');
  if (view !== 'act') return;
  $('tab-unread').textContent = activity ? `Unread ${unreadN}` : 'Unread';
  $('tab-question').textContent = activity ? `Questions ${activity.questions}` : 'Questions';
  $('act-all').disabled = !unreadN;
  const items = activity ? activity.items.filter(PICK[actTab]) : [];
  const state = actFailed ? 'Could not load activity. Retrying shortly.' : !activity ? 'Loading…' : items.length ? '' : EMPTY[actTab];
  if ($('act-state').textContent !== state) $('act-state').textContent = state;
  const html = items.map((x) => {
    const at = new Date(x.at).toLocaleString(loc(), { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const tags = [x.reply ? '<span class="tag">Reply</span>' : '', x.question ? `<span class="tag">${x.answered ? 'Answered' : 'Question'}</span>` : '', isUnread(x) ? '<span class="tag new">Unread</span>' : ''].join('');
    return `<button type="button" class="act-item ${isUnread(x) ? 'unread' : ''} ${x.question && x.answered ? 'done' : ''}" data-k="${esc(actKey(x))}">${listAvatar(x.from)}<span class="li-main"><span class="meta"><b>${esc(disp(x.from))}</b> · ${esc(at)} · #${esc(x.team)}${tags}</span><span class="text">${esc(toL(preview(x.body)))}</span></span></button>`;
  }).join('');
  if (html === actHtml) return; // 같은 내용이면 다시 그리지 않아 초점을 지킨다
  actHtml = html;
  const box = $('act-list');
  const rows = [...box.children];
  const at = rows.indexOf(document.activeElement);
  const key = at >= 0 ? rows[at].dataset.k : null;
  box.innerHTML = html;
  if (at < 0) return;
  const next = [...box.children].find((r) => r.dataset.k === key) || box.children[Math.min(at, box.children.length - 1)];
  (next || $('tab-' + actTab)).focus({ preventScroll: true });
}

function selectTab(name) {
  actTab = name;
  for (const t of $('act-tabs').children) {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  $('act-list').setAttribute('aria-labelledby', 'tab-' + name);
  drawActivity();
}
$('act-tabs').addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) selectTab(t.dataset.tab); });
$('act-tabs').addEventListener('keydown', (e) => {
  const tabs = [...$('act-tabs').children], i = tabs.indexOf(e.target);
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (to === undefined || i < 0) return;
  e.preventDefault();
  const next = tabs[(to + tabs.length) % tabs.length];
  selectTab(next.dataset.tab); next.focus();
});

function selectBmTab(name) {
  bmTab = name;
  for (const t of $('bm-tabs').children) {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  $('bm-list').setAttribute('aria-labelledby', 'bmtab-' + name);
  drawBookmarks();
}
$('bm-tabs').addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) selectBmTab(t.dataset.tab); });
$('bm-tabs').addEventListener('keydown', (e) => {
  const tabs = [...$('bm-tabs').children], i = tabs.indexOf(e.target);
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (to === undefined || i < 0) return;
  e.preventDefault();
  const next = tabs[(to + tabs.length) % tabs.length];
  selectBmTab(next.dataset.tab); next.focus();
});

$('actnav').addEventListener('click', () => {
  enterView('act', 'Activity');
  drawActivity();
  $('act-title').focus();
  loadActivity();
});

$('act-list').addEventListener('click', async (e) => {
  const row = e.target.closest('.act-item');
  const item = row && activity.items.find((x) => actKey(x) === row.dataset.k);
  if (!item) return;
  if (isUnread(item)) {
    const key = actKey(item);
    readHere.add(key); drawActivity();
    markRead({ team: item.team, gid: item.gid }).catch((er) => {
      readHere.delete(key); drawActivity();
      $('err').textContent = `읽음 처리를 못 했어요. ${er.message}`;
    });
  }
  await goTo(item);
});

function closeConfirm() { $('act-confirm').hidden = true; ($('act-all').disabled ? $('act-title') : $('act-all')).focus(); }
$('act-all').addEventListener('click', () => { $('act-confirm').hidden = false; $('act-no').focus(); });
$('act-no').addEventListener('click', closeConfirm);
$('act-yes').addEventListener('click', async () => {
  if (!activity) return;
  const items = activity.items.slice();
  const teams = [...new Set(items.map((x) => x.team))];
  const added = items.filter(isUnread).map(actKey);
  added.forEach((k) => readHere.add(k));
  $('err').textContent = '';
  drawActivity(); closeConfirm();
  const results = await Promise.allSettled(teams.map((t) => markRead({ team: t, all: true })));
  const failed = teams.filter((_, i) => results[i].status === 'rejected');
  if (failed.length) {
    added.filter((k) => failed.includes(k.split('|')[0])).forEach((k) => readHere.delete(k));
    $('err').textContent = `읽음 처리를 못 한 방이 있어요: ${failed.map((t) => '#' + t).join(' ')}`;
  }
  await loadActivity();
});

// ---------- 사이드바 접기·펴기 ----------
const phoneWidth = () => matchMedia('(max-width: 760px)').matches;
function setNav(off) {
  document.body.classList.toggle('nav-off', off);
  try { localStorage.setItem('nav-off', off ? '1' : ''); } catch {}
  $('collapse').setAttribute('aria-expanded', String(!off)); $('expand').setAttribute('aria-expanded', String(!off));
}
$('collapse').addEventListener('click', () => {
  if (phoneWidth()) { $('side').classList.remove('open'); $('menu').focus(); return; }
  setNav(true); $('expand').focus();
});
$('expand').addEventListener('click', () => { setNav(false); $('collapse').focus(); });
try { if (localStorage.getItem('nav-off')) setNav(true); } catch {}

// ---------- 홈 화면에 추가 ----------
// 아이폰 Safari는 웹페이지가 설치창을 띄울 수 없어서 순서를 알려 준다. 안드로이드 Chrome은 설치창을 바로 띄운다
let installEv = null;
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const showA2hs = () => { $('a2hs').hidden = standalone() || !(matchMedia('(max-width: 760px)').matches || installEv); };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEv = e; showA2hs(); });
window.addEventListener('appinstalled', () => { installEv = null; showA2hs(); });
matchMedia('(max-width: 760px)').addEventListener?.('change', showA2hs);
showA2hs();
function closeA2hs() { $('ah-back').hidden = true; coverMain(); $('a2hs').focus(); }
$('a2hs').addEventListener('click', async () => {
  if (installEv) { const ev = installEv; installEv = null; ev.prompt(); try { await ev.userChoice; } catch {} showA2hs(); return; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ko = I18n.lang === 'ko';
  $('ah-steps').innerHTML = ios
    ? (ko ? '<li>Safari 아래쪽의 <b>공유</b> 버튼(네모에서 화살표가 위로 나가는 모양)을 누르세요.</li><li>목록을 올려서 <b>홈 화면에 추가</b>를 누르세요.</li><li>이름이 Annex인지 보고 오른쪽 위 <b>추가</b>를 누르세요.</li>' : '<li>Tap the <b>Share</b> button at the bottom of Safari (a square with an arrow pointing up).</li><li>Scroll the list and tap <b>Add to Home Screen</b>.</li><li>Check that the name is Annex, then tap <b>Add</b> at the top right.</li>')
    : (ko ? '<li>브라우저 오른쪽 위 <b>⋮</b> 메뉴를 누르세요.</li><li><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 누르세요.</li><li>이름이 Annex인지 보고 <b>설치</b>를 누르세요.</li>' : '<li>Tap the <b>⋮</b> menu at the top right of the browser.</li><li>Tap <b>Install app</b> or <b>Add to Home Screen</b>.</li><li>Check that the name is Annex, then tap <b>Install</b>.</li>');
  $('ah-back').hidden = false; coverMain(); $('ah-close').focus();
});
$('ah-close').addEventListener('click', closeA2hs);

// ---------- 대화창 머리의 닫기 ----------
document.querySelectorAll('.dlg-x').forEach((b) => { b.innerHTML = Icon.svg('close', 20); if (b.dataset.x) b.addEventListener('click', () => $(b.dataset.x).click()); });

// ---------- 이름 바꾸기 ----------
const renameBtn = (name, label) => `<button type="button" class="rn-btn" data-rename="${esc(name)}" aria-label="${label}" data-tip="${label}">${Icon.svg('pen', 20)}</button>`;
// box 안을 입력칸으로 바꾼다. 내 메뉴와 정보 창이 같은 모양을 쓴다
function editName(box, from, label) {
  box.innerHTML = `<form class="rn"><input value="${esc(disp(from))}" maxlength="32" aria-label="${label}" autocomplete="off" autocapitalize="off" spellcheck="false"><p class="rn-err" role="alert"></p><div class="rn-btns"><button type="button" class="rn-no">Cancel</button><button type="submit" class="primary">Save</button></div></form>`;
  const f = box.querySelector('form'), i = f.querySelector('input');
  i.focus(); i.select();
  // 눌러서 연 메뉴가 바깥 누름으로 닫히지 않게 한다
  f.addEventListener('click', (e) => e.stopPropagation());
  f.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault(); });
  f.querySelector('.rn-no').addEventListener('click', () => { closeMeMenu(false); closeProfile(true); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const to = i.value.trim().normalize('NFC'), ok = f.querySelector('[type=submit]');
    if (to === disp(from)) { closeMeMenu(false); closeProfile(true); return; }
    ok.disabled = true;
    const post = (p, b) => api(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    try {
      // 한글이 있으면 보이는 이름만 바꾼다. 영문이면 내부 이름을 바꾸고, 내부 이름을 그대로 적으면 닉네임만 지운다
      if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(to) || to === from) await post('/api/label', { id: from, label: to });
      else await post('/api/rename', { from, to });
      location.reload();
    }
    catch (er) { ok.disabled = false; f.classList.add('bad'); f.querySelector('.rn-err').textContent = er.message; }
  });
}

// ---------- 내 메뉴(왼쪽 아래) ----------
let appVersion = '';
function closeMeMenu(focus) { $('me-menu').hidden = true; $('who').setAttribute('aria-expanded', 'false'); if (focus) $('who').focus(); }
function openMeMenu() {
  const live = $('live').className !== 'off';
  $('me-menu').innerHTML = `<div class="mm-head"><div class="pf-av mm-av">${Avatar.html(me.name, { size: 40, human: true })}<button type="button" class="av-shuffle" id="mm-shuffle" aria-label="Random avatar" data-tip="Random avatar">${Icon.svg('shuffle', 20)}</button></div><div class="mm-name"><span>@${esc(disp(me.name))}</span>${me.role === 'owner' ? renameBtn(me.name, 'Edit my name') : '<span class="mm-badge">member</span>'}</div></div><hr>
    <button type="button" role="menuitem" id="mm-phone">Open on another device</button><hr>
    <div class="mm-row"><span>Theme</span><span class="seg" data-set="theme">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${I18n.theme === v}">${l}</button>`).join('')}</span></div>
    <div class="mm-row"><span>Language</span><span class="seg" data-set="lang">${[['ko', '한국어'], ['en', 'English']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${I18n.lang === v}">${l}</button>`).join('')}</span></div><hr>
    ${me.role === 'owner' ? '<div class="mm-row" id="mm-nudge" hidden><span>Reminders</span><span class="seg" data-nudge></span></div><hr>' : ''}
    <div class="mm-info"><i class="live-dot${live ? 'on' : 'off'}"></i>${live ? 'Connected live' : 'Offline'}</div><div class="mm-info" id="mm-ver">${appVersion ? `Version ${esc(appVersion)}` : ''}</div>`;
  $('me-menu').hidden = false; $('who').setAttribute('aria-expanded', 'true');
  $('me-menu').querySelector('[data-rename]')?.addEventListener('click', (e) => { e.stopPropagation(); const head = $('me-menu').querySelector('.mm-name'); editName(head, me.name, 'Name'); });
  $('mm-shuffle').addEventListener('click', async (e) => {
    e.stopPropagation(); const b = e.currentTarget; b.disabled = true;
    try {
      applySeeds(await api('/api/avatars', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: me.name }) }));
      b.parentElement.querySelector('.avatar').replaceWith(document.createRange().createContextualFragment(Avatar.html(me.name, { size: 40, human: true })));
      lastSig = ''; await refresh();
    } catch (er) { $('err').textContent = er.message; }
    b.disabled = false; b.focus();
  });
  if (!appVersion) api('/api/version').then((v) => { appVersion = v.current || ''; if ($('mm-ver') && appVersion) $('mm-ver').textContent = 'Version ' + appVersion; }).catch(() => {});
  $('mm-phone').focus();
  $('mm-phone').addEventListener('click', () => { closeMeMenu(false); openPhone(); });
  if (me.role === 'owner') drawNudge();
  $('me-menu').querySelectorAll('.seg[data-set] button').forEach((b) => b.addEventListener('click', () => {
    I18n.set(b.parentNode.dataset.set, b.dataset.v);
    if (b.parentNode.dataset.set === 'lang') location.reload(); // 날짜 모양과 목록 글자를 새로 그린다
    b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
}
// 답 없는 부름 다시 알리기: 분을 고르면 서버에 저장한다
async function drawNudge(minutes) {
  try {
    const got = await api('/api/nudge', minutes === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ minutes }) });
    const row = $('mm-nudge'); if (!row) return;
    const seg = row.querySelector('.seg');
    seg.innerHTML = got.choices.map((v) => `<button type="button" data-v="${v}" aria-pressed="${got.minutes === v}">${v ? v + 'm' : 'Off'}</button>`).join('');
    seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); drawNudge(+b.dataset.v); }));
    row.hidden = false;
  } catch (e) { $('err').textContent = e.message; }
}
$('who').addEventListener('click', () => { if ($('me-menu').hidden) openMeMenu(); else closeMeMenu(true); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('me-menu').hidden) { e.preventDefault(); closeMeMenu(true); } });
document.addEventListener('click', (e) => { if (!$('me-menu').hidden && !e.target.closest('#me-menu, #who')) closeMeMenu(false); });

// ---------- 아이콘 버튼 툴팁 ----------
const tip = document.createElement('div'); tip.id = 'tip'; tip.hidden = true; tip.setAttribute('aria-hidden', 'true'); document.body.appendChild(tip);
function tipFor(el) { return I18n.tr(el.dataset.tip || (el.matches('button[aria-label]') && !el.textContent.trim() ? el.getAttribute('aria-label') : '')); }
function showTip(el) {
  const text = tipFor(el); if (!text) return;
  tip.textContent = text; tip.hidden = false; tip.className = el.matches('.wk,.mem,.av') && el.dataset.tip ? 'wrap' : '';
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, g = 10, W = innerWidth, H = innerHeight;
  const want = el.dataset.tipPos || (el.closest('aside .sec-row, .ch-row') ? 'right' : 'top');
  const fits = { top: r.top - g - h >= 4, bottom: r.bottom + g + h <= H - 4, right: r.right + g + w <= W - 4, left: r.left - g - w >= 4 };
  const pos = [want, 'top', 'bottom', 'right', 'left'].find((p) => fits[p]) || 'top';
  tip.classList.add('tip-' + pos);
  if (pos === 'top' || pos === 'bottom') {
    const c = r.left + r.width / 2, x = Math.min(W - w / 2 - 4, Math.max(w / 2 + 4, c));
    tip.style.left = x + 'px'; tip.style.top = (pos === 'top' ? r.top - g : r.bottom + g) + 'px'; tip.style.setProperty('--ax', (c - x) + 'px');
  } else {
    const c = r.top + r.height / 2, y = Math.min(H - h / 2 - 4, Math.max(h / 2 + 4, c));
    tip.style.top = y + 'px'; tip.style.left = (pos === 'right' ? r.right + g : r.left - g) + 'px'; tip.style.setProperty('--ax', (c - y) + 'px');
  }
}
const hideTip = () => { tip.hidden = true; };
document.addEventListener('mouseover', (e) => { const el = e.target.closest?.('button,[data-tip]'); if (el) showTip(el); });
document.addEventListener('mouseout', (e) => { if (e.target.closest?.('button,[data-tip]')) hideTip(); });
document.addEventListener('focusin', (e) => { if (e.target.matches?.('button:focus-visible,[data-tip]:focus-visible')) showTip(e.target); });
document.addEventListener('focusout', hideTip);
document.addEventListener('click', (e) => { const row = e.target.closest?.('.wk[data-tip]'); if (row) { showTip(row); tip.classList.add('touch'); } else hideTip(); });   // Working 줄은 눌러도(터치) 보인다
document.addEventListener('scroll', hideTip, true);

// ---------- 다른 기기에서 열기 ----------
let phoneUrl = '', phoneBusy = false;
async function openPhone() {
  if (phoneBusy) return;
  phoneBusy = true;
  $('ph-qr').innerHTML = ''; $('ph-err').textContent = ''; $('ph-warn').textContent = ''; $('ph-copy').disabled = true;
  $('ph-back').hidden = false; coverMain();
  $('ph-close').focus();
  try {
    const r = await api('/api/phone-link', { method: 'POST' });
    phoneUrl = r.url;
    const svg = window.QR && QR.svg(phoneUrl);
    if (svg) $('ph-qr').innerHTML = svg; else $('ph-err').textContent = 'QR을 만들지 못했어요. 링크 복사를 써 주세요';
    if (!r.https) $('ph-warn').textContent = '이 방은 https가 아니라서 앱으로 설치할 수 없어요. 같은 Tailscale 안에서만 열려요.';
    $('ph-copy').disabled = false;
  } catch (er) { $('ph-err').textContent = er.message; }
  finally { phoneBusy = false; }
}
function closePhone() {
  $('ph-back').hidden = true; coverMain();
  phoneUrl = ''; $('ph-qr').innerHTML = ''; // 링크는 화면에 남기지 않는다
  $('phone').focus();
}
$('phone').addEventListener('click', openPhone);
$('ph-close').addEventListener('click', closePhone);
$('ph-copy').addEventListener('click', async () => {
  if (!phoneUrl) return;
  try { await navigator.clipboard.writeText(phoneUrl); $('ph-err').textContent = ''; say('링크를 복사했어요'); $('ph-copy').textContent = 'Copied'; setTimeout(() => { $('ph-copy').textContent = 'Copy link'; }, 1500); }
  catch { $('ph-err').textContent = '복사하지 못했어요. QR을 써 주세요'; }
});

// ---------- 방 메뉴와 방 삭제 ----------
let delRoom = '', deleting = false;
const moreButton = (t) => [...$('chs').querySelectorAll('.ch-more')].find((b) => b.dataset.room === t);
function closeRoomMenu(back) {
  const menu = $('ch-menu');
  if (!menu) return;
  const btn = menu.parentElement.querySelector('.ch-more');
  menu.remove(); btn.setAttribute('aria-expanded', 'false');
  if (back) btn.focus();
}
function openRoomMenu(btn) {
  const was = btn.getAttribute('aria-expanded') === 'true';
  closeRoomMenu(false);
  if (was) return;
  const t = btn.dataset.room, row = btn.parentElement, pinned = row.dataset.pin === '1';
  const sib = [...$('chs').querySelectorAll(`.ch-row[data-pin="${row.dataset.pin}"]`)], k = sib.indexOf(row);
  const item = (act, label, icon) => `<button type="button" role="menuitem" data-act="${act}">${Icon.svg(icon, 20)}<span>${label}</span></button>`;
  btn.insertAdjacentHTML('afterend', `<div id="ch-menu" role="menu">${item('read', 'Mark all read', 'check')}${t === 'general' ? '' : item('pin', pinned ? 'Unpin channel' : 'Pin channel', 'pin')}${item('export', 'Export chat', 'download')}${me.role === 'owner' && t !== 'general' ? item('del', 'Delete room', 'trash').replace('<button ', '<button class="danger" ') : ''}</div>`);
  btn.setAttribute('aria-expanded', 'true');
  const menu = $('ch-menu');
  menu.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.act === 'del') return openDelete(t);
    closeRoomMenu(false);
    if (b.dataset.act === 'read') { await readChannel(t); moreButton(t)?.focus(); return; }
    if (b.dataset.act === 'export') { const l = document.createElement('a'); l.href = `/api/teams/${encodeURIComponent(t)}/export`; l.download = ''; document.body.appendChild(l); l.click(); l.remove(); return; }
    const rows = [...$('chs').querySelectorAll('.ch-row')];
    if (b.dataset.act === 'pin') { row.dataset.pin = pinned ? '0' : '1'; const rest = rows.filter((r) => r !== row); const last = [...rest].reverse().find((r) => r.dataset.pin === row.dataset.pin); $('chs').insertBefore(row, last ? last.nextSibling : null); }
    await savePrefs(); teamList = sortTeams(teamList); drawTeams(); moreButton(t)?.focus();
  });
  menu.querySelector('button:not([disabled])').focus();
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.ch-more');
  if (btn) openRoomMenu(btn);
  else if (!e.target.closest('#ch-menu')) closeRoomMenu(false);
});
$('chs').addEventListener('focusout', (e) => {
  const menu = $('ch-menu');
  if (menu && e.relatedTarget && !menu.parentElement.contains(e.relatedTarget)) closeRoomMenu(false);
});

const syncDelete = () => { $('del-ok').disabled = deleting || $('dn').value !== delRoom; };
function openDelete(t) {
  closeRoomMenu(false); closePick();
  delRoom = t;
  $('del-name').textContent = t; $('dn').value = ''; $('del-err').textContent = ''; syncDelete();
  $('del-back').hidden = false; coverMain();
  $('dn').focus();
}
function closeDelete() {
  $('del-back').hidden = true; coverMain();
  (moreButton(delRoom) || $('add')).focus();
}
function showNoRooms() {
  closeThread(false); showView(null);
  team = null; composing = ''; members = []; roots = []; lastSig = '';
  localStorage.removeItem('team');
  $('title').textContent = 'Channels'; syncHead(); $('mems').innerHTML = ''; $('f').hidden = true;
  $('list').innerHTML = '<div class="empty">No channels yet. Create one with +</div>';
}
async function afterDelete(t) {
  closeThread(false);
  if (team === t) team = null; // 지운 방은 더 읽지 않는다
  attachments.delete(t); purgeDrafts(t); if (composing === t || composing.startsWith(t + '/')) composing = '';
  localStorage.removeItem('seen:' + t);
  bookmarks = bookmarks.filter((b) => b.team !== t);
  if (activity) activity = { ...activity, items: activity.items.filter((x) => x.team !== t) };
  const teams = (await loadTeams()).filter((x) => x !== t);
  moreButton(t)?.parentElement.remove();
  if (teams.length) await pickTeam(teams[0]); else showNoRooms();
  loadBookmarks(); loadActivity();
}
$('del-cancel').addEventListener('click', closeDelete);
$('dn').addEventListener('input', () => { $('del-err').textContent = ''; syncDelete(); });
$('dn').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.isComposing) e.preventDefault(); });
$('df').addEventListener('submit', async (e) => {
  e.preventDefault();
  const t = delRoom;
  if (deleting || $('dn').value !== t) return;
  deleting = true; $('del-err').textContent = ''; syncDelete();
  try {
    await api(`/api/teams/${encodeURIComponent(t)}`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: t }) });
  } catch (er) {
    if (delRoom === t && !$('del-back').hidden) $('del-err').textContent = er.message;
    else $('err').textContent = er.message;
    return;
  } finally { deleting = false; syncDelete(); }
  if (delRoom === t) { $('del-back').hidden = true; coverMain(); }
  await afterDelete(t).catch((er) => { $('err').textContent = er.message; });
  $('add').focus();
});

// ---------- 멤버 더보기 메뉴 ----------
const closeMemMenu = () => $('mem-menu')?.remove();
function openMemMenu(btn) {
  const name = btn.dataset.more, was = $('mem-menu')?.dataset.name === name;
  closeMemMenu(); closeRoomMenu(false);
  if (was) return;
  const m = members.find((x) => x.name === name); if (!m) return;
  const owner = me.role === 'owner';
  const item = (act, label, icon, cls = '') => `<button type="button" role="menuitem" class="${cls}" data-act="${act}">${Icon.svg(icon, 20)}<span>${label}</span></button>`;
  const menu = document.createElement('div'); menu.id = 'mem-menu'; menu.setAttribute('role', 'menu'); menu.dataset.name = name;
  menu.innerHTML = item('prof', 'Profile', 'at') + item('msg', 'Message', 'reply')
    + (owner && m.online === false && m.project ? item('term', 'Open Terminal', 'plus') : '')
    + (owner && m.online === true && m.project ? item('view', 'View terminal', 'eye') : '')
    + (canRole() ? `<div class="mem-roles" role="group" aria-label="Role in this channel"><small>Role in this channel</small>${ROLE_NAMES.map(([v, l]) => `<button type="button" role="menuitemradio" aria-checked="${(m.role || '') === v}" data-role="${v}">${l}</button>`).join('')}</div>` : '')
    + (owner ? item('out', 'Remove from channel', 'close') + item('del', 'Delete AI', 'trash', 'danger') : '')
    + '<p role="alert"></p>';
  document.body.appendChild(menu);
  const at = btn.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(at.left, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.min(at.bottom + 4, innerHeight - menu.offsetHeight - 8)}px`;
  menu.addEventListener('click', async (e) => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act, note = menu.querySelector('p');
    if (act === 'msg') { closeMemMenu(); return openDm(name); }
    if (act === 'view') { closeMemMenu(); return openTerm(name); }
    if (act === 'prof') { closeMemMenu(); return openProfile(name, btn); }
    // 삭제는 되돌릴 수 없어서 한 번 더 누르게 한다
    if (act === 'del' && !b.dataset.sure) { b.dataset.sure = '1'; b.querySelector('span').textContent = 'Click again to delete'; return; }
    b.disabled = true;
    try {
      if (b.dataset.role !== undefined) { await setRole(name, b.dataset.role); closeMemMenu(); return await refresh(); }
      if (act === 'term') { b.disabled = false; return askOpen(name, b); }
      await api(`/api/teams/${team}/members/${name}${act === 'del' ? '?all=1' : ''}`, { method: 'DELETE', headers: { 'content-type': 'application/json' } });
      closeMemMenu(); await refresh();
    } catch (er) { note.textContent = er.message; b.disabled = false; }
  });
  menu.querySelector('button').focus();
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-more]'); if (b) openMemMenu(b); else if (!e.target.closest('#mem-menu')) closeMemMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMemMenu(); });

boot().catch(() => {});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// ---------- 채널 끌어서 순서 바꾸기 (마우스는 끌기, 터치는 꾹 누른 뒤 끌기) ----------
(() => {
  let row = null, startY = 0, timer = 0, active = false, pid = 0, pen = false;
  const rows = () => [...$('chs').querySelectorAll('.ch-row')];
  const stop = () => { clearTimeout(timer); if (row) { row.classList.remove('drag'); row.style.transform = ''; } $('chs').classList.remove('dragging'); row = null; active = false; };
  const begin = () => { active = true; row.classList.add('drag'); $('chs').classList.add('dragging'); closeRoomMenu(false); navigator.vibrate?.(8); };
  $('chs').addEventListener('pointerdown', (e) => {
    const r = e.target.closest('.ch-row'); if (!r || r.dataset.room === 'general' || e.target.closest('.ch-more') || e.button > 0) return;
    row = r; startY = e.clientY; pid = e.pointerId; active = false; pen = e.pointerType !== 'mouse';
    if (pen) timer = setTimeout(begin, 350);
  });
  $('chs').addEventListener('pointermove', (e) => {
    if (!row || e.pointerId !== pid) return;
    const dy = e.clientY - startY;
    if (!active) { if (Math.abs(dy) > 6) { if (pen) { clearTimeout(timer); row = null; } else { begin(); row.setPointerCapture?.(pid); } } return; }
    e.preventDefault();
    row.style.transform = `translateY(${dy}px)`;
    const mid = (el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2; };
    const same = rows().filter((x) => x.dataset.pin === row.dataset.pin && x !== row && x.dataset.room !== 'general');
    const me_ = row.getBoundingClientRect(), cy = me_.top + me_.height / 2;
    const before = same.find((x) => mid(x) > cy);
    const anchor = before || (same.length ? same[same.length - 1].nextSibling : null);
    const cur = row.nextSibling;
    if (before ? before !== cur && before !== row.nextSibling : same.length && same[same.length - 1].nextSibling !== row) {
      const oldTop = me_.top; $('chs').insertBefore(row, anchor); const nt = row.getBoundingClientRect().top; startY += nt - oldTop + 0; row.style.transform = `translateY(${e.clientY - startY}px)`;
    }
  }, { passive: false });
  $('chs').addEventListener('touchmove', (e) => { if (active) e.preventDefault(); }, { passive: false });
  const end = async () => { const was = active; stop(); if (was) { justDragged = true; setTimeout(() => { justDragged = false; }, 250); await savePrefs(); teamList = sortTeams(teamList); drawTeams(); } };
  $('chs').addEventListener('pointerup', end); $('chs').addEventListener('pointercancel', stop);
  $('chs').addEventListener('contextmenu', (e) => { if (row) e.preventDefault(); });
})();

// ---------- 제목줄 도구(멤버 초대, 고정, 더보기) ----------
$('hd-inv').addEventListener('click', () => { if (inv.hidden) openInv(); else closeInv(); });
$('hd-pin').addEventListener('click', () => { if (team) toggleChPin(team); });
$('hd-more').addEventListener('click', (e) => { e.stopPropagation(); openRoomMenu($('hd-more')); });

// ---------- 멤버 프로필 카드 ----------
const prof = document.createElement('div'); prof.id = 'prof'; prof.hidden = true; prof.setAttribute('role', 'dialog'); prof.setAttribute('aria-modal', 'true'); prof.setAttribute('aria-label', 'Profile'); document.body.appendChild(prof);
let profName = '', profData = {}, profFrom = null;
async function openProfile(name, from) {
  profName = name; profFrom = from || null;
  try { profData = await api('/api/profiles'); } catch { profData = {}; }
  drawProfile(); prof.hidden = false; prof.querySelector('.pf-x').focus();
}
function closeProfile(back) { prof.hidden = true; if (back && profFrom) profFrom.focus(); }
function drawProfile() {
  const m = members.find((x) => x.name === profName) || { name: profName, types: [] };
  const human = (m.types || []).includes('human'), p = profData[profName] || {};
  const owner = me.role === 'owner';
  const state = m.online === true || profName === me.name ? ['on', 'Online'] : m.online === false ? ['off', 'Offline'] : ['', 'Unknown'];
  const kind = human ? 'Person' : (KIND_LABEL[(m.types || [])[0]] || cap((m.types || [])[0] || 'AI'));
  const val = (v, empty) => (v ? `<span>${esc(v)}</span>` : `<span class="none">${empty}</span>`);
  let rows = '';
  if (!human) {
    const re = (field, label) => (owner && m.project ? `<button type="button" class="rn-btn" data-re="${field}" aria-label="${label}" data-tip="${label}">${Icon.svg('refresh', 20)}</button>` : '');
    rows = `<div class="pf-r"><dt>Account${re('account', 'Refresh account')}</dt><dd>${val(p.account, 'Not registered')}${p.masked ? '<small>가려서 보여요(방 주인만 전체)</small>' : ''}</dd></div><div class="pf-r"><dt>Model${re('model', 'Refresh model')}</dt><dd>${val(p.model, 'Not registered')}</dd></div>`;
    if (statusOf[profName]) rows += `<div class="pf-r"><dt>Working on</dt><dd><span>${esc(statusOf[profName].text)}</span></dd></div>`;
    if (owner && m.project) rows += `<div class="pf-r"><dt>Work folder</dt><dd class="mono"><span>${esc(m.project)}</span></dd></div>`;
  }
  const mine = profName === me.name;
  const shuffle = owner || mine ? `<button type="button" class="av-shuffle" id="pf-shuffle" aria-label="Random avatar" data-tip="Random avatar">${Icon.svg('shuffle', 24)}</button>` : '';
  if (!human && canRole() && m.types.length) rows = `<div class="pf-r"><dt>Role in this channel</dt><dd><div class="inv-kinds inv-roles pf-roles" role="group" aria-label="Role in this channel">${ROLE_NAMES.map(([v, l]) => `<button type="button" data-pf-role="${v}" aria-pressed="${(m.role || '') === v}">${l}</button>`).join('')}</div></dd></div>` + rows;
  prof.innerHTML = `<div class="dlg-head"><h2>Profile</h2><button type="button" class="pf-x" aria-label="Close" data-tip="Close">${Icon.svg('close', 24)}</button></div><div class="pf-head"><div class="pf-av">${Avatar.html(profName, { size: 56, human })}${shuffle}</div><div class="pf-id"><div class="pf-name"><h3>${esc(disp(profName))}</h3>${roleTag(m.role)}${owner && (profName === me.name || (!human && m.project)) ? renameBtn(profName, human ? 'Edit my name' : 'Edit nickname') : ''}</div><div class="pf-sub"><span>${esc(kind)}</span><span class="pf-st ${state[0]}">${state[1]}</span></div></div></div>
    <dl class="pf-rows">${rows}</dl>
    ${!human && owner && m.online === false && m.project ? `<div class="inv-run pf-run"><p>Press play, or paste it into a new Terminal.</p>${cmdBox({ name: profName, command: restartCmd(m) })}</div>` : ''}
    <p class="pf-err" role="alert"></p>
    <div class="pf-actions">${!human && owner && m.online === true && m.project ? '<button type="button" id="pf-msg">Message</button><button type="button" id="pf-view" class="primary">View terminal</button>' : '<button type="button" id="pf-msg" class="primary">Message</button>'}</div>`;
}
prof.addEventListener('click', async (e) => {
  if (await openClick(e)) return;
  const id = e.target.closest('button')?.id;
  if (e.target.closest('.pf-x')) return closeProfile(true);
  const pr = e.target.closest('[data-pf-role]'), sh = e.target.closest('#pf-shuffle');
  if (pr || sh) {
    e.stopPropagation();
    const name = profName, btn = pr || sh; btn.disabled = true;
    try {
      if (pr) await setRole(name, pr.dataset.pfRole);
      else applySeeds(await api('/api/avatars', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) }));
      await refresh();
      if (profName === name && !prof.hidden) { drawProfile(); prof.querySelector(pr ? `[data-pf-role="${pr.dataset.pfRole}"]` : '#pf-shuffle')?.focus(); }
    } catch (er) { btn.disabled = false; prof.querySelector('.pf-err').textContent = er.message; }
    return;
  }
  const rn = e.target.closest('[data-rename]');
  if (rn) { e.stopPropagation(); editName(rn.closest('.pf-id'), rn.dataset.rename, rn.dataset.rename === me.name ? 'Name' : 'Nickname'); return; }
  const re = e.target.closest('[data-re]');
  if (re) {
    e.stopPropagation();
    const name = profName; re.disabled = true; re.classList.add('spin');
    try {
      profData[name] = await api(`/api/profiles/${encodeURIComponent(name)}/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ field: re.dataset.re }) });
      if (profName === name) drawProfile();
    } catch (er) { re.disabled = false; re.classList.remove('spin'); prof.querySelector('.pf-err').textContent = er.message; }
  } else if (id === 'pf-msg') { closeProfile(false); openDm(profName); }
  else if (id === 'pf-view') { e.stopPropagation(); closeProfile(false); openTerm(profName); }
});
prof.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeProfile(true); } });
$('mems').addEventListener('click', (e) => { const r = e.target.closest('.mem[data-prof]'); if (r && !e.target.closest('button')) openProfile(r.dataset.prof, r); });
$('mems').addEventListener('keydown', (e) => { if (e.target.closest('button')) return; const r = e.target.closest('.mem[data-prof]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openProfile(r.dataset.prof, r); } });
document.addEventListener('click', (e) => { if (!prof.hidden && !e.composedPath().includes(prof) && !e.target.closest('[data-prof]')) closeProfile(false); });
// 글의 아바타나 이름을 누르면 프로필을 연다(채널과 스레드 모두)
for (const id of ['list', 'th-body']) $(id).addEventListener('click', (e) => { const r = e.target.closest('.msg [data-prof]'); if (r) openProfile(r.dataset.prof, r.closest('.msg').querySelector('.av')); });

// ---------- 개인 채팅 ----------
function drawDms() {
  $('dms').innerHTML = others().map((x) => {
    const human = x.types.includes('human'), on = dm && dm.name === x.name;
    return `<button type="button" class="ch dm ${on ? 'on' : ''}" data-dm="${esc(x.name)}">${Avatar.html(x.name, { size: 24, human, status: x.online === true ? 'on' : x.online === false ? 'off' : undefined })}<span class="dm-n">${esc(disp(x.name))}</span></button>`;
  }).join('');
  markDrafts(); paintUnread();
}
function openDm(name) {
  if (!team) return;
  saveMain();
  closeThread(false); closePick(); showView(null);
  dm = { name, tab: 'all' }; lastSig = '';
  document.querySelectorAll('#chs .ch').forEach((c) => c.classList.remove('on'));
  $('title').textContent = '@' + disp(name); $('err').textContent = ''; $('side').classList.remove('open'); syncHead();
  loadMain();
  if (!new RegExp('@' + name + '(?![A-Za-z0-9_-])').test(toI(ta.value))) ta.value = '@' + disp(name) + ' ' + ta.value;
  $('t').placeholder = 'Message @' + disp(name);
  drawDms(); markDrafts(); drawDmBar(); render(); showTo(); drawTopic();
  ta.focus();
}
function drawDmBar() {
  const bar = $('dm-bar');
  bar.hidden = !dm; if (!dm) return;
  const m = members.find((x) => x.name === dm.name); if (!m) return;
  const human = m.types.includes('human');
  const kind = human ? 'Person' : (KIND_LABEL[m.types[0]] || cap(m.types[0] || 'AI'));
  const st = m.online === true ? 'Online' : m.online === false ? 'Offline' : '';
  $('dm-who').innerHTML = `${Avatar.html(dm.name, { size: 36, human, status: m.online === true ? 'on' : m.online === false ? 'off' : undefined })}<div class="dm-id"><b>${esc(disp(dm.name))}</b><small>${esc([kind, st].filter(Boolean).join(' · '))}</small>${statusOf[dm.name] ? `<small class="work">${esc(statusOf[dm.name].text)}</small>` : ''}</div><button type="button" id="dm-prof">Profile</button>`;
  const all = roots.flatMap((r) => [r, ...r.replies]);
  const n = { all: all.filter((g) => dmSent(g, dm.name) || dmGot(g, dm.name)).length, sent: all.filter((g) => dmSent(g, dm.name)).length, received: all.filter((g) => dmGot(g, dm.name)).length };
  $('dm-tabs').innerHTML = [['all', 'All'], ['sent', 'Sent'], ['received', 'Received']].map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${dm.tab === k}">${l} ${n[k]}</button>`).join('');
}
$('dms').addEventListener('click', (e) => { const b = e.target.closest('[data-dm]'); if (b) openDm(b.dataset.dm); });
$('dm-bar').addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]');
  if (t && dm) { dm.tab = t.dataset.tab; lastSig = ''; drawDmBar(); render(); }
  if (e.target.closest('#dm-prof') && dm) openProfile(dm.name, e.target.closest('#dm-prof'));
});


// 입력줄 빈 곳을 눌러도 글을 쓸 수 있게 한다(바 전체가 입력 영역)
$('f').addEventListener('click', (e) => { if (!e.target.closest('button, a, input, textarea, #pick')) ta.focus(); });

// ---------- 새 버전 알림 ----------
// 몰래 업데이트하지 않는다. 알려 주고, 방 주인이 누르면 도우미 AI에게 업데이트 요청을 보낸다(서버를 다시 켜는 건 AI가 한다)
let updInfo = null, updStep = 'info', updOpen = false;
const laterKey = () => 'upd-later';
function snoozed(v) { try { const s = JSON.parse(localStorage.getItem(laterKey())); return !!s && s.v === v && s.until > Date.now(); } catch { return false; } }
async function checkUpdate() {
  try { const v = await api('/api/version'); updInfo = v.update && !snoozed(v.latest) ? v : null; } catch { updInfo = null; }
  drawUpd();
}
function drawUpd() {
  const b = $('upd');
  if (!updInfo) { b.hidden = true; b.innerHTML = ''; return; }
  const v = updInfo, owner = me && me.role === 'owner';
  const helper = members.find((m) => m.types.includes('claude-code'))?.name;
  const busy = Object.keys(statusOf);
  const notes = v.notes?.length ? `<ul class="upd-notes">${v.notes.map((n) => `<li><b>${esc(n.v)}</b> ${esc(n.text)}</li>`).join('')}</ul>` : '';
  let body;
  if (updStep === 'confirm') {
    body = `<span><span>서버를 다시 켜면 AI가 하던 일이 잠깐 끊길 수 있어요.</span>${busy.length ? `<span> 지금 작업 중: ${esc(busy.map(disp).join(', '))}.</span>` : ''} <span>${esc(disp(helper))}에게 업데이트를 요청할까요?</span></span><span class="upd-btns"><button type="button" data-u="cancel">Cancel</button><button type="button" data-u="send" class="primary">Send request</button></span>`;
  } else if (updStep === 'sent') {
    body = `<span>${esc(disp(helper))}에게 요청을 보냈어요. 끝나면 ${esc(disp(helper))}가 알려 줘요. 서버가 다시 켜지면 이 화면을 새로고침해 주세요.</span><span class="upd-btns"><button type="button" data-u="later">Close</button></span>`;
  } else {
    body = `<span><span>새 버전 ${esc(v.latest)}이 있어요 (지금 ${esc(v.current)}).</span>${owner ? '' : '<span> 방 주인이 업데이트해요.</span>'}</span><span class="upd-btns">${notes ? `<button type="button" data-u="notes" aria-expanded="${updOpen}">What's new</button>` : ''}<button type="button" data-u="later">Later</button>${owner ? (helper ? '<button type="button" data-u="update" class="primary">Update</button>' : '') : ''}</span>`;
  }
  const html = `<div class="upd-row">${body}</div>${updOpen && updStep === 'info' ? notes : ''}`;
  if (b.innerHTML !== html || b.hidden) { b.innerHTML = html; b.hidden = false; }
}
$('upd').addEventListener('click', async (e) => {
  const u = e.target.closest('[data-u]')?.dataset.u; if (!u) return;
  const helper = members.find((m) => m.types.includes('claude-code'))?.name;
  if (u === 'notes') { updOpen = !updOpen; drawUpd(); }
  else if (u === 'later') { try { localStorage.setItem(laterKey(), JSON.stringify({ v: updInfo.latest, until: Date.now() + 24 * 3600e3 })); } catch {} updInfo = null; updStep = 'info'; drawUpd(); }
  else if (u === 'update') { updStep = 'confirm'; drawUpd(); }
  else if (u === 'cancel') { updStep = 'info'; drawUpd(); }
  else if (u === 'send' && helper && team) {
    const msg = `@${helper} annex를 최신 버전으로 업데이트해 줘. 순서는 이래. 1) 지금 플러그인 버전을 알려 줘. 2) 최신 버전으로 업데이트해 줘. 3) 방 서버를 다시 시작해 줘(다른 AI가 일하는 중이면 끝날 때까지 기다리거나 나한테 먼저 물어봐). 4) 새 버전이 ${updInfo.latest}인지 확인해서 알려 줘. 끝나면 "서버 업데이트 끝"이라고 적어 줘.`;
    try { await api(`/api/teams/${team}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body: msg }) }); updStep = 'sent'; refresh(); } catch (er) { $('err').textContent = er.message; updStep = 'info'; }
    drawUpd();
  }
});

// ---------- 채널 주제 ----------
function drawTopic() {
  const b = $('topic'), t = team && !dm && !view ? (topics[team] || '') : null;
  const owner = me && me.role === 'owner';
  if (t === null || (!t && !owner)) { b.hidden = true; b.innerHTML = ''; return; }
  if (topicEdit && owner) { if (!b.querySelector('input')) { b.innerHTML = '<input id="topic-in" maxlength="120" autocomplete="off" aria-label="Channel topic" placeholder="What is this channel for?">'; $('topic-in').value = t; $('topic-in').focus(); } b.hidden = false; return; }
  const html = t ? `<button type="button" id="topic-b" ${owner ? '' : 'disabled'} title="${owner ? 'Edit topic' : ''}">${esc(t)}</button>` : '<button type="button" id="topic-b" class="empty-t">Add a topic</button>';
  if (b.innerHTML !== html) b.innerHTML = html;
  b.hidden = false;
}
$('topic').addEventListener('click', (e) => { if (e.target.closest('#topic-b') && me.role === 'owner') { topicEdit = true; $('topic').innerHTML = ''; drawTopic(); } });
$('topic').addEventListener('keydown', async (e) => {
  if (e.target.id !== 'topic-in') return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); topicEdit = false; $('topic').innerHTML = ''; drawTopic(); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    try { topics = await api('/api/topics', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team, topic: e.target.value }) }); } catch (er) { $('err').textContent = er.message; }
    topicEdit = false; $('topic').innerHTML = ''; drawTopic();
  }
});
$('topic').addEventListener('focusout', (e) => { if (e.target.id === 'topic-in') setTimeout(() => { if (topicEdit && !$('topic').contains(document.activeElement)) { topicEdit = false; $('topic').innerHTML = ''; drawTopic(); } }, 0); });
