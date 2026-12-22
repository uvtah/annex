'use strict';
const $ = (id) => document.getElementById(id);
let me = null, team = null, members = [], lastSig = '', query = '';
const KIND = { 'claude-code': 'claude', codex: 'codex', gemini: 'gemini', antigravity: 'agy', copilot: 'copilot', opencode: 'opencode' };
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
const REPLY_LINE = /^↩ #([0-9a-f]{12}) [^\n]*(\n|$)/;
const MENTION = /@([A-Za-z0-9][A-Za-z0-9_-]*)/g;
const hm = (at) => new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });

// 서버가 붙인 gid로 사본을 합치고, 답글은 스레드 맨 위 글 아래에 모은다
function threadsOf(msgs) {
  const byId = new Map();
  for (const m of msgs) {
    let g = byId.get(m.gid);
    if (g) { g.to.push(m.to); continue; }
    const line = REPLY_LINE.exec(m.body);
    g = { gid: m.gid, from: m.from, at: m.at, to: [m.to], body: line ? m.body.slice(line[0].length) : m.body, parent: line ? line[1] : null, quote: line ? line[0].trim() : '', replies: [] };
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

function msgHtml(g, { human, names, inList }) {
  const kindOf = (n) => { const m = members.find((x) => x.name === n); if (!m) return ''; if (m.types.includes('agmsg-app')) return ''; const t = m.types[0] || ''; return KIND[t] || t; };
  const to = /(^|\s)@all(\s|$)/.test(g.body) ? '@all' : g.to.map((x) => '@' + x).join(' ');
  const body = esc(g.body).replace(MENTION, (m, n) => (names.has(n) || n === 'all') ? `<span class="chip">@${n}</span>` : m);
  // 원글을 못 찾은 답글은 인용 줄을 남겨 무엇에 대한 답인지 보인다
  const quote = inList && g.quote ? `<div class="quote">${esc(g.quote)}</div>` : '';
  const n = g.replies.length;
  const bundle = inList && n ? `<button type="button" class="bundle" data-act="bundle" data-gid="${g.gid}" aria-haspopup="true">답글 ${n}개 · 마지막 ${hm(g.replies[n - 1].at)}${unread(g) ? '<span class="new">새 답글</span>' : ''}</button>` : '';
  const on = marked(g.gid);
  const tools = `<div class="tools">${inList ? `<button type="button" data-act="reply" data-gid="${g.gid}">답글</button>` : ''}<button type="button" data-act="mark" data-gid="${g.gid}" aria-pressed="${on}">북마크</button></div>`;
  return `<div class="msg ${g.from === me.name ? 'me' : ''} ${on ? 'marked' : ''}" data-mid="${g.gid}" tabindex="-1"><div class="av">${Avatar.html(g.from, { size: 42, human: human.has(g.from), status: stateOf[g.from] === true ? 'on' : stateOf[g.from] === false ? 'off' : undefined })}</div>
      <div class="main"><div class="meta"><b>${esc(g.from)}</b>${kindOf(g.from) ? `<span class="kind">(${esc(kindOf(g.from))})</span>` : ''}${human.has(g.from) ? '<span class="human">✓</span>' : ''} → ${esc(to)} · ${hm(g.at)}</div>${quote}<div class="body">${body}</div>${bundle}</div>${tools}</div>`;
}
const people = () => ({ names: new Set(members.map((x) => x.name)), human: new Set(members.filter((x) => x.types.includes('agmsg-app')).map((x) => x.name)) });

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
function render() {
  const { names, human } = people();
  const shown = query ? roots.filter((r) => [r, ...r.replies].some((g) => (g.from + ' ' + g.body).toLowerCase().includes(query))) : roots;
  const sig = JSON.stringify(shown) + shown.map((r) => unread(r)) + [...human] + query + JSON.stringify(stateOf) + shown.map((r) => marked(r.gid));
  if (sig === lastSig) return;
  lastSig = sig;
  const list = $('list');
  const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  const top = list.scrollTop;
  const had = list.contains(document.activeElement) && document.activeElement.dataset.act ? { ...document.activeElement.dataset } : null;
  list.innerHTML = shown.map((g) => msgHtml(g, { names, human, inList: true })).join('') || `<div class="empty">${query ? '찾은 메시지가 없어요' : '아직 메시지가 없어요'}</div>`;
  list.scrollTop = stick ? list.scrollHeight : top;
  if (had) focusInList(had.gid, had.act);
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
  $('announce').textContent = '';
  setTimeout(() => { $('announce').textContent = text; }, 100);
}

let stateOf = {};
function memberList(ms) {
  stateOf = Object.fromEntries(ms.map((x) => [x.name, x.online]));
  const st = (x) => (x.online === true ? 'on' : x.online === false ? 'off' : undefined);
  const row = (x) => `<div class="mem ${x.online === false ? 'off' : ''}">${Avatar.html(x.name, { size: 18, human: x.types.includes('agmsg-app'), status: st(x) })}<span>${esc(x.name)}</span>${x.online === false ? '<small class="stt">접속 안 함</small>' : ''}</div>`;
  const humans = ms.filter((x) => x.types.includes('agmsg-app'));
  const by = {};
  for (const x of ms.filter((y) => !y.types.includes('agmsg-app'))) { const k = KIND[x.types[0]] || x.types[0] || '기타'; (by[k] = by[k] || []).push(x); }
  let h = humans.length ? `<div class="grp">사람<span class="c">${humans.length}</span></div>${humans.map(row).join('')}` : '';
  for (const k of Object.keys(by)) h += `<div class="grp">${esc(k)}<span class="c">${by[k].length}</span></div>${by[k].map(row).join('')}`;
  return h || '<div class="empty">멤버가 없어요</div>';
}
async function refresh() {
  if (!team) return;
  const t = team;
  try {
    // 서버가 답글의 원글을 찾는 범위(300개)와 맞춘다
    const [ms, msgs] = await Promise.all([api(`/api/teams/${t}/members`), api(`/api/teams/${t}/messages?limit=300`)]);
    if (t !== team) return;
    members = ms;
    $('mems').innerHTML = memberList(ms);
    if (!seen) loadSeen(Math.max(0, ...msgs.map((m) => +new Date(m.at))));
    announce(msgs);
    roots = threadsOf(msgs);
    drawThread();
    render();
    showTo(); drawPick();
    $('live').textContent = '연결됨'; $('live').className = '';
  } catch (e) { $('live').textContent = '끊김'; $('live').className = 'off'; }
}

async function pickTeam(t) {
  closeThread(false);
  showBookmarkView(false);
  team = t; lastSig = ''; members = []; roots = []; seen = null; known = null; $('announce').textContent = ''; closePick(); showTo();
  $('title').textContent = '#' + t; $('side').classList.remove('open');
  document.querySelectorAll('.ch').forEach((c) => c.classList.toggle('on', c.dataset.t === t));
  localStorage.setItem('team', t);
  await refresh();
}

async function loadTeams(extra) {
  const teams = await api('/api/teams');
  if (extra && !teams.includes(extra)) teams.push(extra);
  $('chs').innerHTML = teams.map((t) => `<button type="button" class="ch ${t === team ? 'on' : ''}" data-t="${esc(t)}"># ${esc(t)}</button>`).join('') || '<div class="meta" style="padding:6px 16px">방이 없어요. + 버튼으로 만들어 주세요</div>';
  $('chs').querySelectorAll('.ch').forEach((c) => c.onclick = () => pickTeam(c.dataset.t));
  return teams;
}

async function boot() {
  me = await api('/api/me');
  api('/api/version').then((v) => { if (v.update) { const b = $('upd'); b.textContent = `새 버전(${v.latest})이 있어요. Claude Code에서 "방 업데이트해 줘"라고 말하세요. 서버를 다시 켜야 적용돼요. (지금 ${v.current})`; b.hidden = false; } }).catch(() => {});
  $('who').innerHTML = `${Avatar.html(me.name, { size: 22, human: true })}<span>${esc(me.name)}${me.role === 'owner' ? ' (방 주인)' : ''}</span>`;
  const teams = await loadTeams();
  await loadBookmarks();
  const saved = localStorage.getItem('team');
  if (teams.length) await pickTeam(teams.includes(saved) ? saved : teams[0]);
  setInterval(refresh, 2500);
}

$('q').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); lastSig = ''; refresh(); });
$('menu').onclick = () => $('side').classList.toggle('open');
const ta = $('t');
ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; mention(); showTo(); });
// 받는 사람 목록. 'typed'는 @ 뒤에 글자를 치는 중, 'button'은 @ 버튼으로 연 전체 목록
const pick = $('pick'), atBtn = $('at');
let pickMode = null, pickIdx = 0, pickSig = '';
const NAME_AT = /@([A-Za-z0-9][A-Za-z0-9_-]*)/g; // 서버(server.mjs)가 받는 사람을 읽는 규칙과 같다
const mentioned = () => new Set([...ta.value.matchAll(NAME_AT)].map((m) => m[1]));
const others = () => members.filter((x) => !me || x.name !== me.name);
const typedPart = () => /(?:^|\s)@([A-Za-z0-9_-]*)$/.exec(ta.value.slice(0, ta.selectionStart));
const statusText = (x) => (x.online === true ? '접속 중' : x.online === false ? '접속 안 함' : '상태 알 수 없음');

// 서버와 같은 방식으로 본문에서 받는 사람을 읽는다
function recipientsOf(text) {
  const names = new Set([...text.matchAll(NAME_AT)].map((m) => m[1]));
  const exists = new Set(members.map((x) => x.name));
  return {
    all: names.has('all'),
    bad: names.has('all') ? [] : [...names].filter((n) => !exists.has(n)),
    targets: others().filter((x) => names.has('all') || names.has(x.name)),
  };
}

function showTo() {
  let text = '';
  if (me && members.length && ta.value.trim()) {
    const { bad, targets } = recipientsOf(ta.value);
    const off = targets.filter((x) => x.online === false).length;
    if (bad.length) text = `없는 멤버: ${bad.map((n) => '@' + n).join(' ')}`;
    else if (!targets.length) text = '받는 사람을 골라 주세요';
    else text = `${targets.length}명에게 보냄${off ? ` · 접속 안 함 ${off}명` : ''}`;
  }
  if ($('to').textContent !== text) $('to').textContent = text;
}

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
  const opts = [{ name: 'all', note: `모두 ${list.length}명` }, ...list.map((x) => ({ name: x.name, note: statusText(x) }))]
    .filter((o) => o.name.toLowerCase().startsWith(q))
    // 치는 중인 글자 자체는 '넣음'으로 보지 않는다
    .map((o) => ({ ...o, done: pickMode === 'button' && (has.has(o.name) || has.has('all')) }));
  if (!list.length || !opts.length) { closePick(); return; }
  const sig = JSON.stringify(opts);
  if (sig === pickSig) return; // 2.5초마다 새로 그리면 초점과 누르기를 놓친다
  pickSig = sig;
  const current = pick.children[pickIdx]?.dataset.n;
  const focused = pick.contains(document.activeElement);
  pick.innerHTML = opts.map((o, i) => `<button type="button" role="option" id="pick-${i}" data-n="${esc(o.name)}"><span class="nm">@${esc(o.name)}</span><small>${o.done ? '넣음 · ' : ''}${esc(o.note)}</small></button>`).join('');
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
  const complete = part && (part[1] === 'all' || members.some((x) => x.name === part[1]));
  if (part && (pickMode === 'typed' || !complete)) before = before.replace(/@[A-Za-z0-9_-]*$/, '');
  // @all과 개별 이름은 섞지 않는다
  if (name === 'all') {
    const known = new Set(members.map((x) => x.name));
    const drop = (s) => s.replace(/@([A-Za-z0-9][A-Za-z0-9_-]*) ?/g, (m, n) => (known.has(n) || n === 'all') ? '' : m);
    before = drop(before); after = drop(after);
  }
  const has = new Set([...(before + ' ' + after).matchAll(NAME_AT)].map((m) => m[1]));
  if (!has.has(name) && !has.has('all')) before += `${before && !/\s$/.test(before) ? ' ' : ''}@${name} `;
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
  if (!$('dlg-back').hidden) { // 가장 위에 뜬 창부터 닫는다
    if (e.key === 'Escape') { e.preventDefault(); closeDialog(); }
    return;
  }
  if (!pickMode) {
    if (e.key === 'Escape' && openGid) { e.preventDefault(); closeThread(true); }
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
let sending = false;
$('f').onsubmit = async (e) => {
  e.preventDefault();
  const body = ta.value.trim();
  if (!body || !team || sending) return;
  closePick();
  sending = true; document.querySelector('button.send').disabled = true;
  $('err').textContent = '';
  try {
    await api(`/api/teams/${team}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body }) });
    ta.value = ''; ta.style.height = 'auto'; showTo(); await refresh();
    $('list').scrollTop = $('list').scrollHeight;
  } catch (er) { $('err').textContent = er.message; }
  finally { sending = false; document.querySelector('button.send').disabled = false; }
};
ta.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (pickMode && !e.shiftKey && (e.key === 'Enter' || (e.key === 'Tab' && pickMode === 'typed'))) {
    const name = pick.children[pickIdx]?.dataset.n;
    // 이름을 끝까지 친 상태의 Enter는 바로 보낸다
    const typedFull = pickMode === 'typed' && typedPart()?.[1] === name;
    if (name && !typedFull) { e.preventDefault(); choose(name); return; }
  }
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('f').requestSubmit(); }
});
// ---------- 스레드 패널 ----------
const thread = $('thread'), rt = $('rt');
const narrow = matchMedia('(max-width:760px)');
const drafts = new Map();
let openGid = null, opener = null, excluded = new Set(), expanded = false, rootSig = '', repSig = '', chipSig = '', replying = false;
const openRoot = () => roots.find((r) => r.gid === openGid);
const participants = (root) => {
  const all = new Set([root, ...root.replies].flatMap((g) => [g.from, ...g.to]));
  return others().map((x) => x.name).filter((n) => all.has(n));
};
const coverMain = () => {
  const dialog = !$('dlg-back').hidden;
  const on = dialog || (!!openGid && narrow.matches);
  document.querySelector('main').inert = on; $('side').inert = on; thread.inert = dialog;
};
narrow.addEventListener('change', coverMain);

// 실제로 보낼 본문: 포함한 칩의 @이름 + 입력한 글
function replyPlan(root) {
  const text = rt.value.trim();
  const inText = new Set([...text.matchAll(NAME_AT)].map((m) => m[1]));
  const prefix = inText.has('all') ? [] : participants(root).filter((n) => !excluded.has(n) && !inText.has(n));
  const body = [...prefix.map((n) => '@' + n), text].filter(Boolean).join(' ');
  return { text, body, ...recipientsOf(body) };
}

function showHead() {
  const root = openRoot();
  if (!root) return;
  const inThread = participants(root);
  const { text, bad, targets } = replyPlan(root);
  const m = targets.filter((x) => inThread.includes(x.name)).length;
  const extra = targets.length - m;
  let head = `스레드의 ${inThread.length}명 중 ${m}명에게`;
  if (extra) head += ` · 그 밖에 ${extra}명`;
  if (bad.length) head = `없는 멤버: ${bad.map((n) => '@' + n).join(' ')}`;
  else if (!targets.length) head += ' · 받는 사람을 골라 주세요';
  if ($('th-head').textContent !== head) $('th-head').textContent = head;
  // 받는 사람이 없으면 보내지 않는다. @ 없이 보내면 서버가 원글의 사람들에게 보내기 때문이다
  $('rsend').disabled = replying || !text || !targets.length || bad.length > 0;
}

function drawChips(root) {
  const list = participants(root);
  const sig = JSON.stringify(list);
  if (sig !== chipSig) {
    chipSig = sig;
    const box = $('th-chips');
    const focused = box.contains(document.activeElement) ? document.activeElement.dataset.n : null;
    box.innerHTML = list.map((n) => `<button type="button" class="tchip" data-n="${esc(n)}">@${esc(n)}</button>`).join('');
    if (focused) [...box.children].find((b) => b.dataset.n === focused)?.focus();
  }
  for (const b of $('th-chips').children) {
    const on = !excluded.has(b.dataset.n);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', `${b.dataset.n} ${on ? '빼기' : '다시 넣기'}`);
  }
}

function drawRoot(root) {
  const { names, human } = people();
  const sig = JSON.stringify([root.body, root.to, [...human], stateOf[root.from], expanded, marked(root.gid)]);
  if (sig === rootSig) return;
  rootSig = sig;
  const box = $('th-root');
  const had = box.contains(document.activeElement) ? document.activeElement.className || document.activeElement.dataset.act : null;
  box.innerHTML = msgHtml(root, { names, human, inList: false });
  if (had === 'mark') box.querySelector('[data-act="mark"]').focus();
  if (root.body.length <= 200 && root.body.split('\n').length <= 4) return;
  const body = box.querySelector('.body');
  body.classList.toggle('fold', !expanded);
  const more = document.createElement('button');
  more.type = 'button'; more.className = 'more';
  more.textContent = expanded ? '접기' : '더 보기';
  more.setAttribute('aria-expanded', String(expanded));
  more.addEventListener('click', () => { expanded = !expanded; drawRoot(root); });
  body.after(more);
  if (had === 'more') more.focus();
}

function drawThread() {
  if (!openGid) return;
  const root = openRoot();
  if (!root) return; // 최근 300개에서 밀려난 글은 마지막 화면을 그대로 둔다
  markSeen(root); // 패널을 열어 둔 동안 온 답글은 읽은 것으로 친다
  drawRoot(root);
  drawChips(root); showHead();
  const { names, human } = people();
  const sig = JSON.stringify([root.replies, [...human], stateOf, root.replies.map((g) => marked(g.gid))]);
  if (sig !== repSig) {
    const box = $('th-body');
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const first = !repSig;
    repSig = sig;
    const had = $('th-replies').contains(document.activeElement) ? document.activeElement.dataset.gid : null;
    $('th-replies').innerHTML = root.replies.map((g) => msgHtml(g, { names, human, inList: false })).join('') || '<div class="empty">첫 답글을 남겨 보세요</div>';
    if (had) $('th-replies').querySelector(`[data-gid="${had}"]`)?.focus({ preventScroll: true });
    if (stick && !first) box.scrollTop = box.scrollHeight;
  }
}

function openThread(gid, act) {
  if (!roots.some((r) => r.gid === gid)) return;
  if (openGid) drafts.set(openGid, rt.value);
  closePick();
  openGid = gid; opener = { gid, act };
  excluded = new Set(); expanded = false; rootSig = repSig = chipSig = '';
  rt.value = drafts.get(gid) || ''; rt.style.height = 'auto';
  $('th-err').textContent = '';
  thread.hidden = false;
  drawThread(); coverMain();
  $('th-body').scrollTop = 0;
  rt.focus();
  lastSig = ''; render();
}

function closeThread(back) {
  if (!openGid) return;
  drafts.set(openGid, rt.value);
  openGid = null; thread.hidden = true; coverMain();
  lastSig = ''; render();
  if (back && opener) focusInList(opener.gid, opener.act);
}

$('list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'mark') toggleMark(team, b.dataset.gid); else openThread(b.dataset.gid, b.dataset.act);
});
$('th-body').addEventListener('click', (e) => { const b = e.target.closest('[data-act="mark"]'); if (b) toggleMark(team, b.dataset.gid); });
$('th-close').addEventListener('click', () => closeThread(true));
$('th-chips').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !openRoot()) return;
  if (excluded.has(b.dataset.n)) excluded.delete(b.dataset.n); else excluded.add(b.dataset.n);
  drawChips(openRoot()); showHead();
});
rt.addEventListener('input', () => { rt.style.height = 'auto'; rt.style.height = rt.scrollHeight + 'px'; showHead(); });
rt.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('rf').requestSubmit(); } });
$('rf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const root = openRoot();
  if (!root || replying) return;
  const { text, body, bad, targets } = replyPlan(root);
  if (!text || !targets.length || bad.length) return;
  const gid = root.gid, t = team, sent = rt.value;
  replying = true; $('th-err').textContent = ''; showHead();
  try {
    const r = await api(`/api/teams/${t}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body, reply_to: gid }) });
    if (r.dup) throw new Error('방금 같은 글을 보냈어요. 잠시 뒤에 다시 보내 주세요');
    drafts.delete(gid);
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
      ta.focus();
    }
  } catch (er) {
    if (run === dialogRun) $('nn-err').textContent = er.message;
  } finally { creating = false; syncOk(); }
});

// ---------- 북마크 ----------
let bookmarks = [], bmLoaded = false, bmFailed = false, bmHtml = '';
const bmOpenBody = new Set(), bmBusy = new Set();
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
  $('bmcount').textContent = bookmarks.length || '';
  if ($('bm').hidden) return;
  const items = bookmarks.filter((b) => !b.pending).sort((x, y) => new Date(y.saved) - new Date(x.saved));
  $('bm-n').textContent = bmLoaded ? `${items.length}개` : '';
  const state = $('bm-state');
  if (bmFailed) {
    state.innerHTML = '북마크를 불러오지 못했어요. <button type="button">다시 시도</button>';
    state.querySelector('button').onclick = loadBookmarks;
  } else state.textContent = !bmLoaded ? '북마크를 불러오는 중…' : items.length ? '' : '북마크한 글이 없어요. 글에 마우스를 올려 북마크를 눌러 보세요. 폰에서는 글 옆의 북마크를 누르면 돼요.';
  const html = items.map((b) => {
    const key = bmKey(b.team, b.gid);
    const body = String(b.body).replace(REPLY_LINE, '');
    const long = body.length > 200 || body.split('\n').length > 4;
    const open = bmOpenBody.has(key);
    const at = new Date(b.at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    return `<article class="bm-item" data-k="${esc(key)}"><div class="meta"><b>${esc(b.from)}</b> · ${esc(at)} · #${esc(b.team)}</div><div class="body ${long && !open ? 'fold' : ''}">${esc(body)}</div><div class="bm-actions">${long ? `<button type="button" data-do="more" aria-expanded="${open}">${open ? '접기' : '더 보기'}</button>` : ''}<button type="button" data-do="remove">북마크 해제</button><button type="button" data-do="go">그 방으로 가기</button></div></article>`;
  }).join('');
  if (html === bmHtml) return; // 같은 내용이면 다시 그리지 않아 초점을 지킨다
  bmHtml = html;
  $('bm-list').innerHTML = html;
}

function showBookmarkView(on) {
  $('bm').hidden = !on; $('list').hidden = on; $('f').hidden = on;
  if (on) $('bmnav').setAttribute('aria-current', 'page'); else $('bmnav').removeAttribute('aria-current');
  $('bmnav').classList.toggle('on', on);
}
async function openBookmarks() {
  closeThread(false); closePick();
  showBookmarkView(true);
  document.querySelectorAll('#chs .ch').forEach((c) => c.classList.remove('on'));
  $('title').textContent = '북마크'; $('err').textContent = ''; $('side').classList.remove('open');
  drawBookmarks();
  $('bm-title').focus();
  await loadBookmarks();
}
$('bmnav').addEventListener('click', openBookmarks);

async function goTo(b) {
  $('err').textContent = '';
  try {
    if (!(await loadTeams()).includes(b.team)) throw new Error('그 방을 찾지 못했어요');
    query = ''; $('q').value = '';
    await pickTeam(b.team);
    if (team !== b.team || !$('bm').hidden) return; // 그사이 다른 곳으로 옮겼다
    const root = roots.find((r) => r.gid === b.gid || r.replies.some((g) => g.gid === b.gid));
    if (!root) throw new Error('원글이 오래되어 대화에서 찾지 못했어요');
    if (root.gid !== b.gid) openThread(root.gid, 'reply');
    const el = $(root.gid === b.gid ? 'list' : 'th-replies').querySelector(`[data-mid="${b.gid}"]`);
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
  if (act === 'go') { await goTo(b); return; }
  if (act === 'more') {
    if (bmOpenBody.has(key)) bmOpenBody.delete(key); else bmOpenBody.add(key);
    drawBookmarks(); focusAt(index, 'more'); return;
  }
  const done = toggleMark(b.team, b.gid);
  focusAt(index, 'remove');
  await done;
});

boot().catch(() => {});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
