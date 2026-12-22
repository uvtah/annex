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

function render(msgs) {
  // 같은 사람이 같은 글을 여러 명에게 보낸 줄은 하나로 합친다
  const groups = [];
  for (const m of msgs) {
    const g = groups[groups.length - 1];
    if (g && g.from === m.from && g.body === m.body && Math.abs(new Date(m.at) - new Date(g.at)) < 3000) g.to.push(m.to);
    else groups.push({ from: m.from, body: m.body, at: m.at, to: [m.to] });
  }
  const kindOf = (n) => { const m = members.find((x) => x.name === n); if (!m) return ''; if (m.types.includes('agmsg-app')) return ''; const t = m.types[0] || ''; return KIND[t] || t; };
  const names = new Set(members.map((x) => x.name));
  const human = new Set(members.filter((x) => x.types.includes('agmsg-app')).map((x) => x.name));
  const shown = query ? groups.filter((g) => (g.from + ' ' + g.body).toLowerCase().includes(query)) : groups;
  const sig = JSON.stringify(shown) + [...human] + query + JSON.stringify(stateOf);
  if (sig === lastSig) return;
  lastSig = sig;
  const list = $('list');
  const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  list.innerHTML = shown.map((g) => {
    const t = new Date(g.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    const to = /(^|\s)@all(\s|$)/.test(g.body) ? '@all' : g.to.map((x) => '@' + x).join(' ');
    const body = esc(g.body).replace(/@([A-Za-z0-9][A-Za-z0-9_-]*)/g, (m, n) => (names.has(n) || n === 'all') ? `<span class="chip">@${n}</span>` : m);
    return `<div class="msg ${g.from === me.name ? 'me' : ''}"><div class="av">${Avatar.html(g.from, { size: 42, human: human.has(g.from), status: stateOf[g.from] === true ? 'on' : stateOf[g.from] === false ? 'off' : undefined })}</div>
      <div><div class="meta"><b>${esc(g.from)}</b>${kindOf(g.from) ? `<span class="kind">(${esc(kindOf(g.from))})</span>` : ''}${human.has(g.from) ? '<span class="human">✓</span>' : ''} → ${esc(to)} · ${t}</div><div class="body">${body}</div></div></div>`;
  }).join('') || `<div class="empty">${query ? '찾은 메시지가 없어요' : '아직 메시지가 없어요'}</div>`;
  if (stick) list.scrollTop = list.scrollHeight;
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
  try {
    const [ms, msgs] = await Promise.all([api(`/api/teams/${team}/members`), api(`/api/teams/${team}/messages?limit=150`)]);
    members = ms;
    $('mems').innerHTML = memberList(ms);
    render(msgs);
    showTo(); drawPick();
    $('live').textContent = '연결됨'; $('live').className = '';
  } catch (e) { $('live').textContent = '끊김'; $('live').className = 'off'; }
}

async function pickTeam(t) {
  team = t; lastSig = ''; members = []; closePick(); showTo();
  $('title').textContent = '#' + t; $('side').classList.remove('open');
  document.querySelectorAll('.ch').forEach((c) => c.classList.toggle('on', c.dataset.t === t));
  localStorage.setItem('team', t);
  await refresh();
}

async function boot() {
  me = await api('/api/me');
  api('/api/version').then((v) => { if (v.update) { const b = $('upd'); b.textContent = `새 버전(${v.latest})이 있어요. Claude Code에서 "방 업데이트해 줘"라고 말하세요. 서버를 다시 켜야 적용돼요. (지금 ${v.current})`; b.hidden = false; } }).catch(() => {});
  $('who').innerHTML = `${Avatar.html(me.name, { size: 22, human: true })}<span>${esc(me.name)}${me.role === 'owner' ? ' (방 주인)' : ''}</span>`;
  const teams = await api('/api/teams');
  $('chs').innerHTML = teams.map((t) => `<div class="ch" data-t="${esc(t)}"># ${esc(t)}</div>`).join('') || '<div class="meta" style="padding:6px 16px">방이 없어요. 터미널에서 agmsg로 팀을 만들어 주세요</div>';
  document.querySelectorAll('.ch').forEach((c) => c.onclick = () => pickTeam(c.dataset.t));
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

function showTo() {
  let text = '';
  const names = mentioned();
  if (me && members.length && ta.value.trim()) {
    const known = new Set(members.map((x) => x.name));
    const bad = names.has('all') ? [] : [...names].filter((n) => !known.has(n));
    const targets = others().filter((x) => names.has('all') || names.has(x.name));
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
  if (!pickMode || e.isComposing) return;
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
boot().catch(() => {});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
