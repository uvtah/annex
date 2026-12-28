// 사람 이름과 AI 닉네임 바꾸기: 이름이 적힌 state.json 과 규칙 파일을 고친다(지난 글의 본문은 그대로 둔다)
import fs from 'node:fs';
import path from 'node:path';
// 이름을 열쇠로 쓰는 묶음
const KEYED = ['reads', 'bookmarks', 'chprefs', 'snippets', 'status', 'profiles', 'agents', 'accounts', 'avatars'];
export function renameState(st, from, to) {
  for (const k of KEYED) if (st[k] && Object.hasOwn(st[k], from)) { st[k][to] = st[k][from]; delete st[k][from]; }
  for (const list of [st.sessions, st.links, ...Object.values(st.invites || {})]) for (const x of list || []) for (const k of ['name', 'by']) if (x[k] === from) x[k] = to;
  for (const room of Object.values(st.reactions || {})) for (const g of Object.values(room)) for (const list of Object.values(g)) list.forEach((n, i) => { if (n === from) list[i] = to; });
  // 북마크와 고정 글이 담아 둔 보낸 이와 받는 이
  for (const list of [...Object.values(st.bookmarks || {}), ...Object.values(st.pins || {})]) for (const x of list || []) for (const k of ['from', 'to', 'by']) {
    if (x[k] === from) x[k] = to; else if (Array.isArray(x[k])) x[k] = x[k].map((n) => (n === from ? to : n));
  }
  for (const room of Object.values(st.roles || {})) if (Object.hasOwn(room, from)) { room[to] = room[from]; delete room[from]; }
  return st;
}
// 규칙 파일에서 이름이 들어간 자리만 바꾼다. 고치기 전 파일은 .bak 으로 남긴다
export function renameInRules(folder, from, to, human) {
  const e = from.replace(/[-]/g, '\\-'), end = '(?![A-Za-z0-9_-])';
  const spots = human
    ? [[new RegExp(`사람 멤버\\(${e}\\)`, 'g'), `사람 멤버(${to})`], [new RegExp(`(?<![A-Za-z0-9_-])${e}(?=에게|이 부탁)`, 'g'), to]]
    : [[new RegExp(`(내 이름은 |agent |profile set )${e}${end}`, 'g'), `$1${to}`]];
  const stamp = Date.now();
  for (const f of ['CLAUDE.md', 'AGENTS.md']) {
    const p = path.join(folder, f);
    let s; try { s = fs.readFileSync(p, 'utf8'); } catch { continue; }
    const next = spots.reduce((t, [re, v]) => t.replace(re, v), s);
    if (next === s) continue;
    fs.writeFileSync(`${p}.${stamp}.bak`, s); fs.writeFileSync(p, next);
  }
}
