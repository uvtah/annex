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
    $('live').textContent = '연결됨'; $('live').className = '';
  } catch (e) { $('live').textContent = '끊김'; $('live').className = 'off'; }
}

async function pickTeam(t) {
  team = t; lastSig = '';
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
ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; mention(); });
function mention() {
  const m = /(?:^|\s)@([A-Za-z0-9_-]*)$/.exec(ta.value.slice(0, ta.selectionStart));
  const p = $('pick');
  if (!m) { p.style.display = 'none'; return; }
  const opts = ['all', ...members.map((x) => x.name).filter((n) => n !== me.name)].filter((n) => n.toLowerCase().startsWith(m[1].toLowerCase()));
  if (!opts.length) { p.style.display = 'none'; return; }
  p.innerHTML = opts.map((n) => `<div data-n="${esc(n)}">@${esc(n)}</div>`).join('');
  p.style.display = 'block';
  p.querySelectorAll('div').forEach((d) => d.onmousedown = (e) => {
    e.preventDefault();
    const pre = ta.value.slice(0, ta.selectionStart).replace(/@[A-Za-z0-9_-]*$/, '@' + d.dataset.n + ' ');
    ta.value = pre + ta.value.slice(ta.selectionStart); ta.focus(); p.style.display = 'none';
  });
}
let sending = false;
$('f').onsubmit = async (e) => {
  e.preventDefault();
  const body = ta.value.trim();
  if (!body || !team || sending) return;
  sending = true; document.querySelector('button.send').disabled = true;
  $('err').textContent = '';
  try {
    await api(`/api/teams/${team}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body }) });
    ta.value = ''; ta.style.height = 'auto'; await refresh();
    $('list').scrollTop = $('list').scrollHeight;
  } catch (er) { $('err').textContent = er.message; }
  finally { sending = false; document.querySelector('button.send').disabled = false; }
};
ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('f').requestSubmit(); } });
boot().catch(() => {});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
