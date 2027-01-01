#!/usr/bin/env node
// Annex 방 — AI와 사람이 함께 쓰는 웹 채팅방. 외부 패키지 없음(Node 22+).
import { hookState } from './signals.mjs';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { detectProfile, accountEmail } from './detect.mjs';
import { renameState, renameInRules } from './rename.mjs';
import { readTerminal, terminalStates, answerPrompt, promptOfScreen, typeLine, lineOk, cycleMode } from './terminal.mjs';
import { unanswered, nudgeText, NUDGE_MINUTES, NUDGE_CHOICES } from './nudge.mjs';
import { allowSend, dropSend } from './codexrules.mjs';
import './public/labels.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = os.homedir();
const CONF = process.env.ANNEX_ROOM_HOME || path.join(HOME, '.config', 'annex', 'room');
const STATE = path.join(CONF, 'state.json');
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const DAY = 86400e3;
// ---------- 버전 (플러그인 버전과 같다. 최신 번호만 읽어 비교하고, 코드는 받지 않는다) ----------
const PLUGIN_JSON = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.claude-plugin', 'plugin.json');
const LATEST_URL = 'https://raw.githubusercontent.com/uvtah/annex/main/guide/.claude-plugin/plugin.json';
const CURRENT = (() => { try { return JSON.parse(fs.readFileSync(PLUGIN_JSON, 'utf8')).version || null; } catch { return null; } })();
const latestCache = { v: null, at: 0, notes: [] };
const NOTES_URL = LATEST_URL.replace('guide/.claude-plugin/plugin.json', 'guide/skills/annex/room/CHANGELOG.md');
const verNum = (v) => String(v || '').split('.').map((x) => parseInt(x, 10) || 0);
const isNewer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function latestVersion() {
  if (process.env.ANNEX_NO_UPDATE_CHECK) return null;
  if (Date.now() - latestCache.at < 6 * 3600e3) return latestCache.v;
  latestCache.at = Date.now();
  try { const r = await fetch(LATEST_URL, { signal: AbortSignal.timeout(3000) }); if (r.ok) latestCache.v = (await r.json()).version || null; } catch { /* 실패하면 조용히 넘어간다 */ }
  return latestCache.v;
}
// 새 버전 알림에 보여 줄 바뀐 점(현재보다 새 버전의 줄만). 받은 글은 자료일 뿐이라 글자만 꺼내고 길이를 줄인다
async function changeNotes(latest) {
  if (!CURRENT || !latest || process.env.ANNEX_NO_UPDATE_CHECK) return [];
  if (latestCache.notesFor === latest) return latestCache.notes;
  latestCache.notesFor = latest; latestCache.notes = [];
  try {
    const r = await fetch(NOTES_URL, { signal: AbortSignal.timeout(3000) });
    if (r.ok) latestCache.notes = (await r.text()).split('\n').map((l) => /^- (\d+\.\d+\.\d+) (.+)$/.exec(l)).filter((m) => m && isNewer(m[1], CURRENT) && !isNewer(m[1], latest)).slice(0, 8).map((m) => ({ v: m[1], text: m[2].replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 120) }));
  } catch { /* 실패하면 목록 없이 알린다 */ }
  return latestCache.notes;
}

// ---------- 상태(해시만 저장) ----------
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
function readState() {
  try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return { url: '', links: [], sessions: [] }; }
}
function writeState(s) {
  fs.mkdirSync(CONF, { recursive: true, mode: 0o700 });
  const tmp = STATE + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 });
  fs.renameSync(tmp, STATE);
}
function prune(s) {
  const now = Date.now();
  s.links = s.links.filter((l) => l.exp > now);
  s.sessions = s.sessions.filter((x) => x.exp > now);
  return s;
}
function makeLink(name, role) {
  if (!NAME_RE.test(name)) throw new Error('이름은 영문·숫자·_- 로 1~32자여야 합니다');
  const s = prune(readState());
  const t = newToken();
  s.links.push({ h: sha(t), name, role, exp: Date.now() + DAY });
  writeState(s);
  return t;
}

// ---------- 저장소: 자체 sqlite 파일(store.mjs) ----------
let OWN = null;
async function ownStore() { if (!OWN) { const { openStore } = await import('./store.mjs'); OWN = openStore(process.env.ANNEX_STORE_FILE || path.join(CONF, 'store.db')); } return OWN; }
const J1 = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
// 저장소를 부르는 한 곳. 읽기 결과는 JSON 줄들이다
async function run(file, args, stdin) {
  const st = await ownStore();
  const bad = (m) => { throw Object.assign(new Error(m), { se: m }); };
  if (file === 'api' && args[0] === 'get' && args[1] === 'teams') {
    if (args.length === 2) return J1(st.teams().map((name) => ({ name })));
    if (args[3] === 'members') return J1(st.members(args[2]));
    if (args[3] === 'messages') { const i = args.indexOf('--limit'); return J1(st.messages(args[2], i > 0 ? parseInt(args[i + 1], 10) : 100)); }
  }
  if (file === 'join') { st.join(args[0], args[1], args[2], args[3] || ''); return ''; }
  if (file === 'send') { st.send(args[0], args[1], args[2], String(stdin ?? '')); return ''; }
  if (file === 'remove') { st.removeMember(args[0], args[1]); return ''; }
  if (file === 'team' && args.includes('--delete')) { st.deleteTeam(args[0]); return ''; }
  return bad('지원하지 않는 호출: ' + file);
}
// 다른 방에 등록된 AI 이름의 종류와 작업 폴더. 폴더가 실제로 있을 때만
const registrationOf = (name) => (OWN ? OWN.registrationOf(name) : null);
const jsonl = (t) => t.split('\n').filter(Boolean).map((l) => JSON.parse(l));
const cache = new Map();
async function cached(key, ttl, fn) {
  const c = cache.get(key);
  if (c && Date.now() - c.at < ttl) return c.v;
  const v = await fn();
  cache.set(key, { at: Date.now(), v });
  return v;
}
const listTeams = () => cached('teams', 1000, async () => jsonl(await run('api', ['get', 'teams'])).map((x) => x.name));
// ---------- 접속 상태: 멤버 작업 폴더에서 AI 프로그램이 실제로 돌고 있는지 본다 ----------
// 프로세스 이름과 작업 폴더만 본다.
const PROC = { 'claude-code': ['claude'], codex: ['codex'], copilot: ['copilot'], opencode: ['opencode'] };
const exec = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 4000, maxBuffer: 4e6 }, (e, so) => resolve(e && !so ? null : so)));
const procScan = () => cached('procs', 4000, async () => {
  const ps = await exec('ps', ['-axo', 'pid=,comm=']);
  if (ps === null) return null; // 읽지 못함 → 상태 모름
  const byName = {};
  for (const l of ps.split('\n')) {
    const m = l.trim().match(/^(\d+)\s+(.+)$/); if (!m) continue;
    const base = path.basename(m[2]);
    (byName[base] = byName[base] || []).push(m[1]);
  }
  const want = [...new Set(Object.values(PROC).flat())].flatMap((n) => byName[n] || []);
  const cwds = {};
  if (want.length) {
    const out = await exec('lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', want.join(',')]);
    if (out === null) return null;
    let pid = '';
    for (const l of out.split('\n')) { if (l[0] === 'p') pid = l.slice(1); else if (l[0] === 'n') cwds[pid] = l.slice(1); }
  }
  const nameOf = {}; for (const [n, pids] of Object.entries(byName)) for (const pid of pids) nameOf[pid] = n;
  return { cwds, nameOf };
});
async function withPresence(members) {
  const sc = await procScan();
  // 이 방에서 만든 AI 는 실제로 방에 붙어 대기 중일 때만 온라인이다. 프로그램만 떠 있는 것(예: Codex 백그라운드 서버)은 세지 않는다
  const own = readState().agents || {};
  return members.map((m) => {
    const acct = readState().accounts?.[m.name];
    if (own[m.name]) return { ...m, online: (agentConns.get(m.name) || 0) > 0, ...(acct ? { env: accountPrefix(acct) } : {}) };
    const names = PROC[m.types?.[0]];
    let online = null; // null = 알 수 없음(점을 붙이지 않는다)
    if (sc && names && m.project) {
      online = Object.entries(sc.cwds).some(([pid, cwd]) => names.includes(sc.nameOf[pid]) && (cwd === m.project || cwd.startsWith(m.project + '/')));
    }
    return { ...m, online };
  });
}

// AI 프로필: 계정, 모델 같은 자기소개. 이름마다 하나(여러 방에서 같은 AI면 같은 프로필). AI가 start-room.sh profile set 으로 등록하고 방 주인이 화면에서 고칠 수 있다
const PROF_MAX = 80;
const cleanText = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, PROF_MAX) : '');
function maskAccount(a) {
  if (!a) return '';
  const at = a.indexOf('@');
  if (at > 0) return a.slice(0, Math.min(2, at)) + '***' + a.slice(at);
  return a.length <= 3 ? '***' : a.slice(0, 2) + '***';
}
function setProfile(name, patch) {
  const st = readState(); st.profiles = st.profiles || {};
  const cur = st.profiles[name] || {};
  const next = { account: cur.account || '', model: cur.model || '', ...patch, at: Date.now() };
  if (!next.account && !next.model) delete st.profiles[name]; else st.profiles[name] = next;
  writeState(st);
  return st.profiles[name] || null;
}
// 모델 이름은 AI 가 직접 적은 것과 새로고침으로 읽은 것이 같은 모양으로 보이게 맞춘다
const cap = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();
function prettyModel(m = '') {
  const c = /^(?:claude[- ])?(opus|sonnet|haiku|fable)[- ]?(\d{1,2})(?:[-.](\d{1,2}))?(?:-\d{8})?(\[1m\])?$/i.exec(m.trim());
  if (c) return `Claude ${cap(c[1])} ${c[2]}${c[3] ? '.' + c[3] : ''}`;
  const g = /^gpt[- ](\d+(?:\.\d+)?)(?:[- ]([a-z]+))?$/i.exec(m.trim());
  if (g) return `GPT-${g[1]}${g[2] ? '-' + cap(g[2]) : ''}`;
  return m;
}
const profileView = (p, owner) => p ? { account: owner ? p.account : maskAccount(p.account), model: prettyModel(p.model), at: p.at, masked: !owner && !!p.account } : null;

// AI 작업 상태. 이 Mac의 state.json에만 둔다
const STATUS_TTL = 30 * 60 * 1000; // 작업 상태는 30분 안에 새로 알리지 않으면 사라진다
function setStatus(name, text) {
  const st = readState(); st.status = st.status || {};
  const v = cleanText(text);
  if (v) st.status[name] = { text: v, at: Date.now() }; else delete st.status[name];
  writeState(st);
}
function liveStatus() {
  const out = {}; const now = Date.now();
  for (const [n, v] of Object.entries(readState().status || {})) if (v && now - v.at < STATUS_TTL) out[n] = v;
  return out;
}
const listMembers = (t) => cached('m:' + t, 1000, async () => withPresence(jsonl(await run('api', ['get', 'teams', t, 'members']))));
const listMessages = (t, limit) => cached(`msg:${t}:${limit}`, 700, async () =>
  jsonl(await run('api', ['get', 'teams', t, 'messages', '--limit', String(limit)])));

// 같은 사람이 같은 글을 여러 명에게 보낸 줄은 한 묶음이다(화면과 같은 규칙). 묶음 번호(gid)는 그중 가장 이른 글 번호의 끝 12자리.
const gidOf = (id) => String(id).replace(/-/g, '').slice(-12);
function groupMessages(msgs) {
  const groups = []; let g = null;
  for (const m of msgs) {
    if (g && g.from === m.from && g.body === m.body && Math.abs(new Date(m.at) - new Date(g.at)) < 3000) { g.ids.push(m.id); g.to.push(m.to); }
    else { g = { from: m.from, body: m.body, at: m.at, ids: [m.id], to: [m.to] }; groups.push(g); }
  }
  for (const x of groups) x.gid = gidOf([...x.ids].sort()[0]);
  return groups;
}
const withGid = (msgs) => { const gs = groupMessages(msgs); const out = []; gs.forEach((x) => x.ids.forEach((id, i) => out.push({ ...msgs.find((m) => m.id === id), gid: x.gid }))); return out; };
const REPLY_RE = /^↩ #([0-9a-f]{12}) /;
const plainBody = (b) => String(b).replace(/^↩ #[0-9a-f]{12} [^\n]*\n/, '');
const GID_RE = /^[0-9a-f]{12}$/;
const TEAM_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

// ---------- 이미지 첨부 ----------
// 파일 이름은 서버가 만든 무작위 값만 쓰고, 종류는 파일 앞부분(매직 바이트)으로 직접 판별한다. SVG는 받지 않는다.
const UPLOADS = path.join(CONF, 'uploads');
const IMG_MAX = 5 * 1024 * 1024;
const IMG_NAME = /^[0-9a-f]{32}\.(png|jpg|webp|gif)$/;
const IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
function sniffImage(b) {
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))) return 'gif';
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    let n = 0, over = false; const chunks = [];
    req.on('data', (c) => {
      n += c.length;
      if (over || n > max) { over = true; chunks.length = 0; if (n > max * 4) req.destroy(); return; } // 넘치면 버리면서 끝까지 받아 413으로 알린다
      chunks.push(c);
    });
    req.on('end', () => { if (over) { const e = new Error('too large'); e.big = true; reject(e); } else resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}
async function saveImage(req, res, team) {
  let buf;
  try { buf = await readRaw(req, IMG_MAX); } catch (e) { return send(res, e.big ? 413 : 400, { error: e.big ? '사진은 5MB까지 보낼 수 있어요' : '업로드를 읽지 못했어요' }); }
  const ext = sniffImage(buf);
  if (!ext) return send(res, 415, { error: 'PNG, JPG, WEBP, GIF 사진만 보낼 수 있어요' });
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.mkdirSync(path.join(UPLOADS, team), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(UPLOADS, team, name), buf, { mode: 0o600, flag: 'wx' });
  return send(res, 200, { name });
}

// 받는 AI의 프로젝트 폴더 안 .annex-images 에 복사해서 AI가 파일로 읽게 한다. 사람과 폴더를 모르는 멤버는 건너뛴다.
function deliverImages(team, names, members, targets) {
  const copied = [], skipped = [];
  for (const t of targets) {
    const m = members.find((x) => x.name === t);
    if (!m || m.types.includes('human')) continue;
    try {
      if (!m.project || !path.isAbsolute(m.project)) throw new Error('no project');
      const real = fs.realpathSync(m.project);
      if (!fs.statSync(real).isDirectory() || real === '/' || real === HOME) throw new Error('bad project');
      const dir = path.join(real, '.annex-images');
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const n of names) fs.copyFileSync(path.join(UPLOADS, team, n), path.join(dir, n), fs.constants.COPYFILE_EXCL);
      copied.push(t);
    } catch { skipped.push(t); }
  }
  return { copied, skipped };
}

// 내게 온 글 모아 보기. 안 읽음은 사람마다 따로: 방마다 "여기까지 다 읽음" 시각(upto)과 따로 연 글 번호(gids)를 저장한다.
const looksLikeQuestion = (b) => /[?？]/.test(plainBody(b).replace(/```[\s\S]*?```/g, ''));
async function activityFor(me, st) {
  const reads = (st.reads && st.reads[me.name]) || {};
  const teams = await listTeams();
  // 방마다 동시에 읽는다(차례로 읽으면 방이 많을 때 느리다)
  const perTeam = await Promise.all(teams.map(async (team) => ({ team, groups: groupMessages(await listMessages(team, 300)) })));
  const items = [];
  for (const { team, groups } of perTeam) {
    const r = reads[team] || { upto: '', gids: [] };
    const readGids = new Set(r.gids || []);
    groups.forEach((g, i) => {
      if (g.from === me.name || !g.to.includes(me.name)) return;
      const reply = REPLY_RE.test(g.body);
      const question = looksLikeQuestion(g.body);
      // 질문은 내가 그 사람에게 나중에 한 번이라도 보내면 답한 것으로 본다
      const answered = question && groups.slice(i + 1).some((x) => x.from === me.name && x.to.includes(g.from));
      const unread = g.at > (r.upto || '') && !readGids.has(g.gid);
      items.push({ team, gid: g.gid, from: g.from, at: g.at, body: plainBody(g.body).slice(0, 400), reply, question, answered, unread });
    });
  }
  items.sort((a, b) => (a.at < b.at ? 1 : -1));
  return { unread: items.filter((x) => x.unread).length, questions: items.filter((x) => x.question && !x.answered).length, items: items.slice(0, 200) };
}

// ---------- 인증 ----------
function cookies(req) {
  const o = {};
  for (const p of (req.headers.cookie || '').split(';')) {
    const i = p.indexOf('=');
    if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  }
  return o;
}
function sessionOf(req) {
  const t = cookies(req).annex_s;
  if (!t) return null;
  const h = sha(t), now = Date.now();
  return readState().sessions.find((x) => x.h === h && x.exp > now) || null;
}
const recent = new Map(); // 중복 전송 방지(같은 사람·방·글, 3초)
const fails = new Map();
function tooMany(ip) {
  const f = fails.get(ip) || { n: 0, at: Date.now() };
  if (Date.now() - f.at > 600e3) { f.n = 0; f.at = Date.now(); }
  fails.set(ip, f);
  return f.n >= 10;
}


// ---------- AI 창구 ----------
// AI 하나가 토큰으로 연결을 하나 열면, 그 AI가 속한 모든 방의 글을 이 연결로 받는다. 방에 새로 들어가도 연결을 다시 열 필요가 없다.
const AGENT_NAME_OK = (n) => NAME_RE.test(String(n || ''));
// ---------- 한글 닉네임 ----------
const labelsOf = () => readState().labels || {};
const shown = (n) => labelsOf()[n] || n;
function checkLabel(label, id) {
  const fail = (m, code = 400) => { throw Object.assign(new Error(m), { code }); };
  if (!AnnexLabels.valid(label)) fail('닉네임은 빈칸 없이 한글, 영문, 숫자, -, _ 로 32자까지 입력해주세요');
  if (Object.entries(labelsOf()).some(([k, v]) => k !== id && v.toLowerCase() === label.toLowerCase())) fail('이미 있는 닉네임이에요', 409);
}
// 지금 있는 이름들(사람, AI, 초대)
async function allNames() {
  const s = readState(), out = [...Object.keys(s.agents || {}), ...s.sessions.map((x) => x.name), ...s.links.map((x) => x.name), ...Object.values(s.invites || {}).flat().map((x) => x.name)];
  for (const t of await listTeams()) out.push(...(await listMembers(t)).map((m) => m.name));
  return out;
}
// 한글 닉네임으로 새 AI를 초대할 때 내부 이름(codex-2 같은)을 만든다. 지운 AI가 남긴 폴더와 파일도 피한다
async function newIdFor(type, label) {
  if (!AI_CMD[type]) throw Object.assign(new Error('Claude Code나 Codex만 고를 수 있어요'), { code: 400 });
  checkLabel(label, '');
  const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  const taken = new Set([...await allNames(), ...Object.keys(labelsOf()), ...ls(AI_ROOT()), ...ls(AGENT_DIR()).map((f) => f.split('.')[0])].map((n) => String(n).toLowerCase()));
  let n = 1; while (taken.has(`${AI_CMD[type]}-${n}`)) n += 1;
  const id = `${AI_CMD[type]}-${n}`, s = readState(); (s.labels ||= {})[id] = label; writeState(s);
  return id;
}
function agentOf(req) {
  const m = /^Bearer (\S{20,200})$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const h = sha(m[1]), ag = readState().agents || {};
  for (const [name, v] of Object.entries(ag)) if (v && v.h === h) return { name };
  return null;
}
// 채널마다 AI에게 맡기는 역할. state.roles[채널][AI 이름]. 그 채널의 글을 전달할 때 함께 붙는다
const ROLES = {
  do: '실행, 고치고 올리는 담당',
  review: '검토, 파일은 고치지 않고 확인만',
  research: '조사, 파일은 고치지 않고 찾아서 알려 주기',
  oppose: '반대, 파일은 고치지 않고 반론 내기',
};
// general 은 기본 채널이라 작업 역할을 두지 않는다
const roleOf = (st, team, name) => (team === 'general' ? '' : st.roles?.[team]?.[name] || '');
// 일하는 중: 터미널을 읽을 수 있으면 실제 화면 상태를 쓰고, 못 읽으면 글 전달을 기준으로 짐작한다.
// 짐작은 사람 글이나 @이름으로 부른 AI 글이 전달되면 켜고, 그 AI 가 답하면 끈다([진행 중] 글은 계속, 길어도 10분)
const working = new Map(), lastTeam = new Map(), lastThread = new Map(), WORK_TTL = 10 * 60 * 1000, JUST = 8000;
const workKey = (team, name) => team + '/' + name;
// 지금 하는 일 한 줄: AI 가 올린 [진행 중] 글, 없으면 그 AI 를 부른 글의 첫 줄. 답글 머리, 상태 표, @이름, 이미지 표시는 뺀다
const lastTask = new Map();
const taskLine = (body) => {
  const line = String(body).replace(/^↩ #[0-9a-f]{12} [^\n]*\n/, '').replace(/\[(?:진행 중|막힘|질문|확인 필요|턴 \d\/\d|이미지[^\]]*)\]/g, ' ').replace(/(^|\s)@[^\s,]+/g, ' ')
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).find(Boolean) || '';
  const chars = [...line];
  return chars.length > 60 ? chars.slice(0, 60).join('') + '…' : line;
};
function markWorking(name, m) {
  const called = String(m.body).includes('@' + name);
  if (Date.now() - Date.parse(m.at) >= WORK_TTL || !(called || readState().sessions.some((x) => x.name === m.from))) return;
  // 어느 글타래 일인지: 답글이면 원글 번호, 아니면 그 글 번호(읽을 때 묶음 번호로 바꾼다).
  // 이미 일하는 중에 다른 글타래에서 부르면 어느 쪽을 하는지 알 수 없어 비워 둔다(선은 안 켜고 말풍선만)
  const up = REPLY_RE.exec(String(m.body)), prev = lastThread.get(name);
  const busy = Date.now() - (working.get(workKey(lastTeam.get(name), name)) || 0) < WORK_TTL && hookState(CONF, name) !== 'idle';
  const same = prev && up && prev.gid === up[1];
  lastThread.set(name, !busy ? (up ? { gid: up[1] } : { id: m.id }) : same ? prev : null);
  if (!busy) lastTask.set(name, taskLine(m.body)); else if (!same) lastTask.delete(name);
  working.set(workKey(m.team, name), Date.now()); lastTeam.set(name, m.team);
}
let screens = { at: 0, got: Promise.resolve(new Map()) };
async function screenStates() {
  if (Date.now() - screens.at > 2000) screens = { at: Date.now(), got: terminalStates(Object.keys(readState().agents || {}).map((n) => path.join(AI_ROOT(), n))).catch(() => new Map()) };
  return screens.got;
}
// 어느 채널의 무슨 일인지(ch, task)를 붙인다. 다른 채널 일은 방 주인에게만.
// 이 채널에서 하는 일이면 어느 글타래인지도 붙인다(화면이 그 글타래의 선을 켠다)
async function withThread(team, list, owner) {
  let groups = null;
  for (const x of list) {
    if (!x.away || owner) {
      const ch = lastTeam.get(x.name), task = lastTask.get(x.name);
      if (ch) x.ch = ch;
      if (ch && task) x.task = task;
    }
    const t = !x.away && lastTeam.get(x.name) === team && lastThread.get(x.name);
    if (!t) continue;
    if (!t.gid) { groups ||= groupMessages(await listMessages(team, 300)); t.gid = groups.find((g) => g.ids.includes(t.id))?.gid; }
    if (t.gid) x.thread = t.gid;
  }
  return list;
}
async function workingIn(team, owner) {
  const seen = await screenStates(), out = [];
  for (const { name, types } of await listMembers(team)) {
    if (types.includes('human')) continue;
    const at = working.get(workKey(team, name)) || 0, fresh = Date.now() - at < WORK_TTL, { state, ask } = seen.get(path.join(AI_ROOT(), name)) || {};
    // 글 전달로 짐작한 것은 마지막으로 받은 채널에만, 화면에서 확인한 것은 다른 채널에도 "다른 곳에서 일하는 중"으로 보여 준다(채널 이름은 방 주인에게만)
    const here = (lastTeam.get(name) || team) === team;
    // AI 창의 훅이 알려 준 상태. 화면을 못 읽거나 백그라운드 작업을 기다리는 동안에도 맞다
    const hook = hookState(CONF, name);
    const away = here ? {} : { away: true, ...(owner ? { from: lastTeam.get(name) } : {}) };
    // 승인 요청은 놓치면 AI 가 멈춰 있으므로 그 AI 가 있는 모든 채널에 보여 준다. 요청 내용은 방 주인에게만
    if (state === 'permission') { const from = lastTeam.get(name); out.push({ name, state, ...(from ? { from } : {}), ...(owner && ask ? { ask: { id: ask.id, text: ask.text, no: ask.no, ...(ask.always ? { always: ask.always, alwaysLabel: ask.alwaysLabel } : {}) } } : {}) }); continue; }
    if (state === 'working' || (state !== 'permission' && (hook === 'working' || hook === 'background'))) { out.push({ name, state: 'working', ...away }); continue; }
    if (hook === 'permission') { out.push({ name, state: 'permission', ...(lastTeam.get(name) ? { from: lastTeam.get(name) } : {}) }); continue; }
    if (hook === 'unknown') { if (here) out.push({ name, state: 'unknown' }); continue; }
    if (hook === 'idle' && Date.now() - at >= JUST) { working.delete(workKey(team, name)); continue; }
    if (state === 'idle' && Date.now() - at >= JUST) { working.delete(workKey(team, name)); continue; }
    if (fresh && agentConns.get(name) > 0) out.push({ name, state: 'working' });
  }
  return withThread(team, out, owner);
}
// 이 AI가 속한 방
const roomsOf = (name) => cached('r:' + name, 1000, async () => (await ownStore()).roomsOf(name));
async function agentMessages(name, since, only) {
  const out = [];
  for (const t of only || await roomsOf(name)) {
    let ms = []; try { ms = await listMessages(t, 60); } catch { continue; }
    const role = ROLES[roleOf(readState(), t, name)];
    for (const m of ms) if (m.to === name && m.from !== name && String(m.at) >= since) out.push({ team: t, id: m.id, from: m.from, to: m.to, body: m.body, at: m.at, ...(role ? { role } : {}) });
  }
  return out.sort((a, b) => (String(a.at) < String(b.at) ? -1 : String(a.at) > String(b.at) ? 1 : String(a.id) < String(b.id) ? -1 : 1));
}
const agentConns = new Map();
const nudgeMinutes = (st) => (NUDGE_CHOICES.includes(st.nudge) ? st.nudge : NUDGE_MINUTES);
// 다시 알릴 글이 있으면 [방, 알림] 을 돌려준다. 일하는 중이거나 허락을 기다리는 AI 는 건너뛴다. 알린 글은 적어 두어 다시 켜도 두 번 보내지 않는다
async function nudgeFor(name, rooms) {
  const minutes = nudgeMinutes(readState());
  if (!minutes) return null;
  const { state } = (await screenStates()).get(path.join(AI_ROOT(), name)) || {};
  // 화면을 읽어 쉬는 중이 확실할 때만 알린다(ANNEX_NUDGE_MS 는 터미널이 없는 시험용)
  const test = Number(process.env.ANNEX_NUDGE_MS);
  if (state !== 'idle' && !(test && !state)) return null;
  const wait = test || minutes * 60e3;
  for (const t of rooms) {
    let msgs = [], members = []; try { msgs = await listMessages(t, 200); members = await listMembers(t); } catch { continue; }
    const humans = new Set(members.filter((m) => m.types.includes('human')).map((m) => m.name));
    const st = readState(), done = new Set(st.nudged || []);
    const list = unanswered({ msgs: msgs.filter((m) => m.from === name || String(m.at) >= st.nudgeFrom), name,humans, now: Date.now(), wait, done: new Set([...done].filter((x) => x.startsWith(name + ':')).map((x) => x.slice(name.length + 1))) });
    if (!list.length) continue;
    st.nudged = [...done, ...list.map((m) => name + ':' + m.id)].slice(-2000); writeState(st);
    return { team: t, id: 'nudge-' + list.at(-1).id, from: 'annex', to: name, body: nudgeText(list), at: new Date().toISOString() };
  }
  return null;
}
async function issueAgentToken(name) {
  if (!AGENT_NAME_OK(name)) throw Object.assign(new Error('이름이 올바르지 않아요'), { code: 400 });
  if (!(await roomsOf(name)).length) throw Object.assign(new Error('어느 방에도 없는 이름이에요'), { code: 404 });
  const tok = 'an_' + newToken(), s = readState(); s.agents = s.agents || {};
  s.agents[name] = { h: sha(tok), at: new Date().toISOString() }; writeState(s);
  return tok;
}
function revokeAgentToken(name) { const s = readState(); if (s.agents && s.agents[name]) { delete s.agents[name]; writeState(s); return true; } return false; }

// ---------- 새 AI 가입 (자체 저장소) ----------
// AI 창은 스스로 가입하지 않아서, 방 서버가 폴더, 규칙 파일, 접속 정보를 만들고 방에 넣는다
const AI_ROOT = () => process.env.ANNEX_AI_DIR || path.join(HOME, 'ai-room');
const AGENT_DIR = () => process.env.ANNEX_AGENT_DIR || path.join(HOME, '.config', 'annex', 'agents');
const MAKE_RULES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'rules', 'make-rules.sh');
const AI_CMD = { 'claude-code': 'claude', codex: 'codex' };
// 다른 계정으로 켜는 AI: 계정마다 설정 폴더를 따로 둔다(Claude Code 는 CLAUDE_CONFIG_DIR, Codex 는 CODEX_HOME). 로그인은 AI 창에서 사람이 직접 한다
const ACCOUNT_ROOT = () => process.env.ANNEX_ACCOUNTS_DIR || path.join(HOME, '.config', 'annex', 'accounts');
const ACCOUNT_RE = /^(claude|codex)-[1-9][0-9]{0,2}$/;
const ACCOUNT_ENV = { claude: 'CLAUDE_CONFIG_DIR', codex: 'CODEX_HOME' };
const accountDir = (id) => (ACCOUNT_RE.test(id || '') ? path.join(ACCOUNT_ROOT(), id) : '');
const accountIds = (kind) => { try { return fs.readdirSync(ACCOUNT_ROOT()).filter((x) => ACCOUNT_RE.test(x) && x.startsWith(kind + '-')).sort((a, b) => a.split('-')[1] - b.split('-')[1]); } catch { return []; } };
function makeAccount(kind) {
  const n = accountIds(kind).reduce((m, x) => Math.max(m, +x.split('-')[1]), 0) + 1, id = `${kind}-${n}`;
  fs.mkdirSync(accountDir(id), { recursive: true, mode: 0o700 });
  return id;
}
// 터미널에 붙여 넣는 명령 앞에 붙인다
const accountPrefix = (id) => { if (!accountDir(id)) return ''; const d = accountDir(id); return `${ACCOUNT_ENV[id.split('-')[0]]}=${d.startsWith(HOME + path.sep) ? '~' + d.slice(HOME.length) : d} `; };
async function addAgent(team, name, type, human, url, account = '') {
  const fail = (m, code = 400) => { throw Object.assign(new Error(m), { code }); };
  if (!AGENT_NAME_OK(name)) fail('이름이 올바르지 않아요');
  if (!AI_CMD[type]) fail('Claude Code나 Codex만 고를 수 있어요');
  if (!(await listTeams()).includes(team)) fail('없는 채널이에요', 404);
  if (account && account !== 'new' && !(ACCOUNT_RE.test(account) && account.startsWith(AI_CMD[type] + '-') && fs.existsSync(accountDir(account)))) fail('없는 계정이에요');
  const s = readState();
  // Mac 디스크는 대소문자를 가리지 않아서, 대소문자만 다른 이름은 폴더와 접속 정보 파일을 덮어쓴다
  const low = name.toLowerCase(), same = (n) => String(n).toLowerCase() === low;
  if ([human, ...s.sessions.map((x) => x.name), ...s.links.map((x) => x.name)].some(same)) fail('사람이 쓰는 이름이에요');
  const folder = path.join(AI_ROOT(), name);
  // 가입은 됐는데 접속 정보를 만들다 실패한 경우는 다시 할 수 있다
  const half = !s.agents?.[name] && (await ownStore()).registrationOf(name)?.project === folder;
  const others = [...Object.keys(s.agents || {})];
  for (const t of await listTeams()) others.push(...(await listMembers(t)).map((m) => m.name));
  if (others.some((n) => same(n) && !(half && n === name))) fail('이미 있는 닉네임이에요', 409);
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  // 이미 있는 규칙 파일은 지우지 않고 .bak 으로 옮긴 뒤 새로 만든다
  const stamp = Date.now();
  for (const f of ['CLAUDE.md', 'AGENTS.md']) { const p = path.join(folder, f); if (fs.existsSync(p)) fs.renameSync(p, `${p}.${stamp}.bak`); }
  await new Promise((resolve, reject) => execFile('bash', [MAKE_RULES, '기본', folder, human, 'own', name], { timeout: 15000 }, (e) => (e ? reject(e) : resolve())));
  await run('join', [team, name, type, folder]);
  // general 은 전체 명단이다. 다른 채널에서 만든 AI 도 함께 넣는다(general 이 아직 없으면 건너뛴다)
  if (team !== 'general' && (await ownStore()).teams().includes('general')) await run('join', ['general', name, type, folder]);
  cache.clear();
  const token = await issueAgentToken(name);
  const acct = account === 'new' ? makeAccount(AI_CMD[type]) : account;
  if (acct) { const st = readState(); (st.accounts ||= {})[name] = acct; writeState(st); }
  // Codex 는 방에 답할 때마다 승인을 묻는다. 이 AI의 보내기 명령만 미리 허용한다(실패해도 추가는 계속한다)
  if (type === 'codex') { try { allowSend(name, accountDir(acct)); } catch {} }
  const dir = AGENT_DIR();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify({ url, token }), { mode: 0o600 });
  // 대기를 처음 켜기 전에 온 글도 받도록, 가입한 때를 받은 자리로 적어 둔다
  fs.writeFileSync(path.join(dir, name + '.cursor'), JSON.stringify({ since: new Date(stamp - 1000).toISOString(), ids: [] }), { mode: 0o600 });
  const shown = folder.startsWith(HOME + path.sep) ? '~' + folder.slice(HOME.length) : folder;
  return { folder: shown, account: acct, command: type === 'codex' ? `cd ${shown} && ${accountPrefix(acct)}~/.config/annex/start-room.sh agent ${name} codex` : `cd ${shown} && ${accountPrefix(acct)}claude "출근해 줘"` };
}
// 방 화면의 "터미널 열기": 이 방에 등록한 AI 의 창만, 정해진 도우미(open-window.sh)로 연다. 글이나 명령은 받지 않는다
const OPEN_WINDOW = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'open-window.sh');
const opened = new Map(), opening = new Set();
async function openAgentWindow(name) {
  const fail = (m, code = 400) => { throw Object.assign(new Error(m), { code }); };
  if (process.platform !== 'darwin' && !process.env.ANNEX_OSASCRIPT) fail('방을 연 컴퓨터가 Mac일 때만 열 수 있어요');
  const folder = path.join(AI_ROOT(), name);
  let found = null;
  for (const t of await listTeams()) found = found || (await listMembers(t)).find((m) => m.name === name && m.project === folder && AI_CMD[m.types?.[0]]);
  if (!found || !fs.existsSync(path.join(AGENT_DIR(), name + '.json'))) fail('이 방에서 만든 AI가 아니에요', 404);
  if ((await withPresence([found]))[0].online === true) fail('이미 켜져 있어요', 409);
  if (opening.has(name) || Date.now() - (opened.get(name) || 0) < 15000) fail('방금 열었어요. 터미널 창을 확인해 주세요', 429);
  opened.set(name, Date.now()); opening.add(name);
  try {
    await new Promise((resolve, reject) => execFile('bash', [OPEN_WINDOW, 'ai', AI_CMD[found.types[0]], name, ...(readState().accounts?.[name] ? [readState().accounts[name]] : [])], { timeout: 60000 }, (e) => (e ? reject(e) : resolve())));
  } catch { opened.delete(name); fail('터미널을 열지 못했어요. Mac의 시스템 설정, 개인정보 보호 및 보안, 자동화에서 터미널 제어를 허용해 주세요', 500); }
  finally { opening.delete(name); }
}
// 이름 바꾸기(방 주인만): 내 이름, 또는 이 방에서 만든 AI 의 닉네임. 채널마다 따로 두지 않고 모든 채널에서 같이 바뀐다
async function renameMember(from, to, me) {
  const fail = (m, code = 400) => { throw Object.assign(new Error(m), { code }); };
  const human = from === me;
  if (!AGENT_NAME_OK(to)) fail(`${human ? '이름은' : '닉네임은'} 영문, 숫자, -, _ 만 1~32자로 입력해주세요`);
  cache.clear();
  const store = await ownStore(), names = new Set();
  for (const t of await listTeams()) for (const m of await listMembers(t)) names.add(m.name);
  // 여기부터 끝까지는 기다림 없이 한 번에 바꾼다
  const s = readState();
  if (!human && !s.agents?.[from]) fail('이 방에서 만든 AI가 아니에요', 404);
  if (!human && ((agentConns.get(from) || 0) > 0 || opening.has(from))) fail('AI가 켜져 있어요. 그 AI의 터미널 창을 닫고 다시 눌러 주세요', 409);
  const low = to.toLowerCase();
  const taken = [...names, ...s.sessions.map((x) => x.name), ...s.links.map((x) => x.name), ...Object.keys(s.agents || {}), ...Object.values(s.invites || {}).flat().map((x) => x.name)];
  if (taken.some((n) => String(n).toLowerCase() === low)) fail(human ? '이미 있는 이름이에요' : '이미 있는 닉네임이에요', 409);
  const oldFolder = path.join(AI_ROOT(), from), newFolder = path.join(AI_ROOT(), to);
  const move = !human && store.registrationOf(from)?.project === oldFolder;
  const files = human ? [] : ['json', 'cursor', 'bridge.log'].map((x) => [path.join(AGENT_DIR(), `${from}.${x}`), path.join(AGENT_DIR(), `${to}.${x}`)]);
  if ((move && fs.existsSync(newFolder)) || files.some(([, b]) => fs.existsSync(b))) fail('같은 이름의 폴더나 접속 정보가 남아 있어요. 다른 이름을 입력해주세요', 409);
  // 되돌릴 수 있게 바꾸기 전 기록을 한 벌 남긴다
  store.backup(path.join(CONF, 'before-rename.db'));
  try { fs.copyFileSync(STATE, path.join(CONF, 'before-rename.json')); } catch {}
  if (move) fs.renameSync(oldFolder, newFolder);
  try { store.rename(from, to, move ? oldFolder : '', move ? newFolder : ''); }
  catch (e) { if (move) fs.renameSync(newFolder, oldFolder); throw e; }
  if (s.labels) { delete s.labels[from]; delete s.labels[to]; }
  writeState(renameState(s, from, to));
  if (!human) { try { const home = accountDir(s.accounts?.[from] || s.accounts?.[to]); if (dropSend(from, home)) allowSend(to, home); } catch {} }
  for (const [a, b] of files) if (fs.existsSync(a)) fs.renameSync(a, b);
  for (const n of human ? Object.keys(s.agents || {}) : [to]) {
    const folder = store.registrationOf(n)?.project;
    if (folder) renameInRules(folder, from, to, human);
  }
  cache.clear();
}
// AI 를 채널에서 내보내거나(all=false) 아예 지운다(all=true). 사람은 지우지 않고, 폴더와 지난 글은 남긴다
async function removeAgent(team, name, all) {
  const fail = (m, code = 400) => { throw Object.assign(new Error(m), { code }); };
  cache.clear();
  const rooms = [];
  for (const t of await listTeams()) if ((await listMembers(t)).some((m) => m.name === name && !m.types.includes('human'))) rooms.push(t);
  if (!rooms.includes(team)) fail('이 채널의 AI가 아니에요', 404);
  if (!all && rooms.length === 1) fail('이 채널에만 있는 AI예요. 내보내려면 AI 삭제를 눌러 주세요', 409);
  for (const t of all ? rooms : [team]) await run('remove', [t, name]);
  cache.clear();
  // 내보낸 채널의 역할은 지운다(다시 넣었을 때 옛 역할이 살아나지 않게)
  const rs = readState();
  for (const t of all ? Object.keys(rs.roles || {}) : [team]) delete rs.roles?.[t]?.[name];
  writeState(rs);
  if (!all) return;
  revokeAgentToken(name);
  for (const x of ['json', 'cursor', 'bridge.log']) fs.rmSync(path.join(AGENT_DIR(), `${name}.${x}`), { force: true });
  const s = readState();
  for (const t of Object.keys(s.invites || {})) s.invites[t] = s.invites[t].filter((x) => x.name !== name);
  if (s.profiles) delete s.profiles[name];
  try { dropSend(name, accountDir(s.accounts?.[name])); } catch {}
  if (s.accounts) delete s.accounts[name];
  if (s.labels) delete s.labels[name];
  if (s.avatars) delete s.avatars[name];
  writeState(s);
}
// general 은 기본 채널이다. 없으면 방 주인이 들어올 때 만든다
async function ensureGeneral(owner) {
  cache.delete('teams');
  if ((await listTeams()).includes('general')) return;
  await run('join', ['general', owner, 'human', CONF]);
  cache.clear();
}

const localUrl = (rest) => (rest.includes('--port') ? `http://127.0.0.1:${arg(rest, '--port', '8800')}` : readState().local || 'http://127.0.0.1:8800');

// 처음 초대는 무조건 general 로: general 채널이 있으면, 다른 채널에는 이미 general 멤버인 사람만 넣을 수 있다
const HOME_ROOM = process.env.ANNEX_HOME_ROOM || 'general'; // 시험에서만 바꾼다
async function needsHomeFirst(room, name) {
  if (room === HOME_ROOM || !(await listTeams()).includes(HOME_ROOM)) return null;
  if ((await listMembers(HOME_ROOM)).some((m) => m.name === name)) return null;
  return `새 AI는 #${HOME_ROOM}에 먼저 초대해 주세요. 그다음 이 채널에 넣을 수 있어요.`;
}
// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
function send(res, code, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, {
    'content-type': isObj ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
    'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req, max = 16384) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > max) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
const pageHead = '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=color-scheme content="light dark"><link rel=icon href=/icon.svg><link rel=stylesheet href=/tokens.css><link rel=stylesheet href=/style.css>';
const brand = '<div class=brand><b>Annex</b></div>';
const loginPage = (token, err) => `${pageHead}<title>Annex 입장</title>
<body class=page><div class=card>${brand}
<h2>방에 들어가기</h2>${err ? `<p class=error>${err}</p>` : ''}
<p>이 링크는 한 번만 쓸 수 있어요. 버튼을 누르면 이 기기가 방에 등록됩니다.</p>
<form method=post action=/login><input type=hidden name=t value="${token.replace(/[^A-Za-z0-9_-]/g, '')}">
<button class=btn>입장</button></form></div></body>`;

export function createServer({ allowHosts = [], secure = false } = {}) {
  const hosts = new Set(['localhost', '127.0.0.1', '[::1]', ...allowHosts]);
  return http.createServer(async (req, res) => {
    try {
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      if (!hosts.has(host)) return send(res, 421, 'bad host');
      const u = new URL(req.url, 'http://x');
      const ip = req.socket.remoteAddress || '';

      if (req.method === 'POST') {
        const o = req.headers.origin;
        let oh = null; try { oh = o ? new URL(o).host : undefined; } catch { oh = null; }
        // /login 은 비밀 토큰이 있어야 하므로 Origin: null(브라우저가 숨길 때)도 허용
        if (o && oh !== req.headers.host && !(o === 'null' && u.pathname === '/login')) return send(res, 403, { error: 'origin' });
      }

      if (u.pathname === '/login') {
        if (req.method === 'GET') return send(res, 200, loginPage(u.searchParams.get('t') || ''));
        if (req.method === 'POST') {
          if (tooMany(ip)) return send(res, 429, loginPage('', '잠시 뒤에 다시 시도해 주세요'));
          const t = new URLSearchParams(await readBody(req)).get('t') || '';
          const s = prune(readState());
          const h = sha(t);
          const i = s.links.findIndex((l) => l.h === h);
          if (i < 0) { fails.get(ip).n++; return send(res, 403, loginPage('', '만료되었거나 이미 쓴 링크입니다')); }
          const [link] = s.links.splice(i, 1);
          const sess = newToken();
          s.sessions.push({ h: sha(sess), name: link.name, role: link.role, exp: Date.now() + 30 * DAY });
          writeState(s);
          if (link.role === 'owner') { try { await ensureGeneral(link.name); } catch {} }
          return send(res, 303, '', { location: '/', 'set-cookie': `annex_s=${sess}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${30 * 86400}${secure ? '; Secure' : ''}` });
        }
      }

      if (u.pathname.startsWith('/api/agent/')) {
        const ag = agentOf(req);
        if (!ag) return send(res, 401, { error: '토큰이 필요해요' });
        if (u.pathname === '/api/agent/rooms' && req.method === 'GET') return send(res, 200, { name: ag.name, rooms: await roomsOf(ag.name) });
        if (u.pathname === '/api/agent/inbox' && req.method === 'GET') {
          const since = u.searchParams.get('since') || '1970-01-01T00:00:00Z';
          return send(res, 200, (await agentMessages(ag.name, since)).slice(-200));
        }
        if (u.pathname === '/api/agent/upload' && req.method === 'POST') {
          const ut = u.searchParams.get('team') || '';
          if (!NAME_RE.test(ut) || !(await roomsOf(ag.name)).includes(ut)) return send(res, 404, { error: '이 AI가 속한 방이 아니에요' });
          return saveImage(req, res, ut);
        }
        if (u.pathname === '/api/agent/send' && req.method === 'POST') {
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { team: tm, to: rawTo, body: rawBody, thread, images } = JSON.parse((await readBody(req)) || '{}');
          const labels = labelsOf(), idOf = (n) => Object.keys(labels).find((k) => labels[k] === String(n).normalize('NFC')) || String(n);
          const to = Array.isArray(rawTo) ? rawTo.map(idOf) : rawTo;
          const body = typeof rawBody === 'string' ? AnnexLabels.toIds(rawBody, labels) : rawBody;
          if (!NAME_RE.test(String(tm)) || !(await roomsOf(ag.name)).includes(tm)) return send(res, 404, { error: '이 AI가 속한 방이 아니에요' });
          if (typeof body !== 'string' || !body.trim() || body.length > 4000) return send(res, 400, { error: '메시지는 1~4000자여야 합니다' });
          const members = (await listMembers(tm)).map((x) => x.name);
          const want = to === 'all' ? members.filter((n) => n !== ag.name) : Array.isArray(to) ? [...new Set(to.map(String))] : [];
          if (!want.length || want.length > 20 || want.some((n) => !members.includes(n) || n === ag.name)) return send(res, 400, { error: '받는 사람이 올바르지 않아요' });
          // 스레드로 불렸으면 답도 같은 스레드에 단다: 받는 사람에게서 마지막으로 받은 글이 답글이면 그 원글 줄을 물려받는다
          let out = body;
          let root = null;
          if (thread != null) {
            // 스레드를 콕 집은 답: 그 글이 답글이면 원글의 스레드에 단다
            const gs = groupMessages(await listMessages(tm, 1000));
            root = gs.find((x) => x.gid === String(thread));
            const up = root && REPLY_RE.exec(root.body);
            if (up) root = gs.find((x) => x.gid === up[1]) || root;
            if (!root) return send(res, 404, { error: '그 스레드를 찾지 못했어요' });
            out = `↩ #${root.gid} ${root.from}: ${plainBody(root.body).replace(/\s+/g, ' ').trim().slice(0, 40)}\n${plainBody(body)}`;
          } else if (!REPLY_RE.test(body)) {
            const last = (await listMessages(tm, 300)).filter((x) => x.to === ag.name && want.includes(x.from)).pop();
            if (last && REPLY_RE.test(last.body)) out = last.body.slice(0, last.body.indexOf('\n') + 1) + body;
          }
          const imgs = Array.isArray(images) ? images : [];
          if (imgs.length > 4 || !imgs.every((n) => typeof n === 'string' && IMG_NAME.test(n) && fs.existsSync(path.join(UPLOADS, tm, n)))) return send(res, 400, { error: '사진은 이 방에 올린 것만 4장까지 붙일 수 있어요' });
          if (imgs.length) { out += '\n' + imgs.map((n) => `[이미지 ${n} · .annex-images/${n}]`).join('\n'); deliverImages(tm, imgs, await listMembers(tm), want); }
          for (const n of want) await run('send', [tm, ag.name, n], out);
          if (!body.includes('[진행 중]')) working.delete(workKey(tm, ag.name));
          else if (tm === lastTeam.get(ag.name) && taskLine(body)) lastTask.set(ag.name, taskLine(body));
          cache.clear();
          // 답할 때 쓸 스레드 번호를 돌려준다: 답글이면 원글, 아니면 방금 올린 글
          const up = REPLY_RE.exec(out);
          const mine = up ? null : groupMessages(await listMessages(tm, 100)).filter((x) => x.from === ag.name && x.body === out).pop();
          return send(res, 200, { ok: true, to: want, thread: up ? up[1] : mine?.gid });
        }
        if (u.pathname === '/api/agent/stream' && req.method === 'GET') {
          if ((agentConns.get(ag.name) || 0) >= 3) return send(res, 429, { error: '연결이 너무 많아요' });
          agentConns.set(ag.name, (agentConns.get(ag.name) || 0) + 1);
          const lastId = String(req.headers['last-event-id'] || '');
          let since = u.searchParams.get('since') || (lastId.includes('#') ? lastId.split('#')[0] : new Date().toISOString());
          res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-content-type-options': 'nosniff' });
          res.write('retry: 3000\n\n');
          // 이 기능이 처음 돈 때보다 먼저 온 글은 다시 꺼내지 않는다
          if (!readState().nudgeFrom) { const s = readState(); s.nudgeFrom = new Date().toISOString().replace(/\.\d+Z$/, 'Z'); writeState(s); }
          const seen = new Set(), seenIds = [];
          let rooms = '', alive = true, lastWrite = Date.now(), rot = 0, nudgedAt = Date.now();
          const tick = async () => {
            if (!alive) return;
            if (!agentOf(req)) { res.end(); return; }
            try {
              const rs = await roomsOf(ag.name), key = rs.join(',');
              if (key !== rooms) { rooms = key; res.write(`event: rooms\ndata: ${JSON.stringify({ rooms: rs })}\n\n`); lastWrite = Date.now(); }
              // 방이 많아도 서버가 막히지 않게, 한 번에 최대 10개 방만 돌아가며 확인한다(1단계의 한계. 자체 저장소로 바꾸면 사라진다)
              const batch = rs.length <= 10 ? rs : Array.from({ length: 10 }, (_, k) => rs[(rot + k) % rs.length]);
              rot = (rot + 10) % Math.max(rs.length, 1);
              for (const m of await agentMessages(ag.name, since, batch)) {
                if (seen.has(m.id)) continue;
                seen.add(m.id); seenIds.push(m.id); if (seenIds.length > 500) seen.delete(seenIds.shift());
                res.write(`id: ${m.at}#${m.id}\nevent: message\ndata: ${JSON.stringify(m)}\n\n`); lastWrite = Date.now(); markWorking(ag.name, m);
                if (String(m.at) > since) since = String(m.at);
              }
              // 답 없는 부름은 30초마다 확인한다. since 는 건드리지 않는다
              if (Date.now() - nudgedAt > (Number(process.env.ANNEX_NUDGE_MS) ? 500 : 30000)) {
                nudgedAt = Date.now();
                const n = await nudgeFor(ag.name, batch);
                if (n && alive) { res.write(`event: message\ndata: ${JSON.stringify(n)}\n\n`); lastWrite = Date.now(); markWorking(ag.name, { ...n, body: '@' + ag.name }); }
              }
              if (Date.now() - lastWrite > 15000) { res.write(': ka\n\n'); lastWrite = Date.now(); }
            } catch {}
          };
          const timer = setInterval(tick, 1500); tick();
          const done = () => { if (!alive) return; alive = false; clearInterval(timer); agentConns.set(ag.name, Math.max(0, (agentConns.get(ag.name) || 1) - 1)); };
          req.on('close', done); res.on('close', done);
          return;
        }
        return send(res, 404, { error: 'not found' });
      }

      if (u.pathname.startsWith('/api/')) {
        const me = sessionOf(req);
        if (!me) return send(res, 401, { error: '로그인이 필요합니다' });
        if (u.pathname === '/api/me') return send(res, 200, { name: me.name, role: me.role, ...(Object.keys(labelsOf()).length ? { labels: labelsOf() } : {}) });
        if ((u.pathname === '/api/label' || u.pathname === '/api/label-id') && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '닉네임은 방 주인만 바꿀 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const b = JSON.parse((await readBody(req, 1024)) || '{}'), label = String(b.label || '').normalize('NFC').trim();
          try {
            if (u.pathname === '/api/label-id') return send(res, 200, { id: await newIdFor(String(b.type), label) });
            const id = String(b.id || '');
            if (!(await allNames()).includes(id)) return send(res, 404, { error: '없는 이름이에요' });
            const clear = !label || label === id;
            if (!clear) checkLabel(label, id);
            const s = readState(); (s.labels ||= {}); if (clear) delete s.labels[id]; else s.labels[id] = label; writeState(s);
            return send(res, 200, { id, label: clear ? '' : label });
          } catch (e) { const known = e.code >= 400 && e.code < 500; return send(res, known ? e.code : 500, { error: known ? e.message : '닉네임을 바꾸지 못했어요' }); }
        }
        if (u.pathname === '/api/rename' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '이름은 방 주인만 바꿀 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const b = JSON.parse((await readBody(req, 1024)) || '{}');
          if (!NAME_RE.test(String(b.from)) || typeof b.to !== 'string') return send(res, 400, { error: '이름이 올바르지 않아요' });
          try { await renameMember(b.from, b.to.trim(), me.name); } catch (e) { const known = e.code >= 400 && e.code < 500; return send(res, known ? e.code : 500, { error: known ? e.message : '이름을 바꾸지 못했어요' }); }
          return send(res, 200, { name: b.to.trim() });
        }
        if (u.pathname === '/api/agents/token') {
          if (me.role !== 'owner') return send(res, 403, { error: 'AI 토큰은 방 주인만 만들 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { name: an } = JSON.parse((await readBody(req, 2048)) || '{}');
          if (req.method === 'POST') {
            try { return send(res, 200, { name: an, token: await issueAgentToken(an) }); } catch (e) { return send(res, e.code || 500, { error: e.message }); }
          }
          if (req.method === 'DELETE') return send(res, 200, { revoked: revokeAgentToken(String(an)) });
          return send(res, 405, { error: 'method' });
        }
        if (u.pathname === '/api/version') { const latest = await latestVersion(); const update = !!(CURRENT && latest && isNewer(latest, CURRENT)); return send(res, 200, { current: CURRENT, latest, update, notes: update ? await changeNotes(latest) : [] }); }
        if (u.pathname === '/api/teams' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '채널을 만드는 건 방 주인만 할 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { name } = JSON.parse((await readBody(req)) || '{}');
          if (typeof name !== 'string' || !TEAM_RE.test(name)) return send(res, 400, { error: '이름은 소문자, 숫자, -, _ 만 쓰고 1~32자로 입력해주세요' });
          cache.clear();
          if ((await listTeams()).includes(name)) return send(res, 409, { error: '이미 있는 채널이에요' });
          await run('join', [name, me.name, 'human', CONF]);
          cache.clear();
          return send(res, 200, { ok: true, name });
        }
        const tm = u.pathname.match(/^\/api\/teams\/([^/]+)$/);
        if (tm && req.method === 'DELETE') {
          if (me.role !== 'owner') return send(res, 403, { error: '채널을 지우는 건 방 주인만 할 수 있어요' });
          const t = decodeURIComponent(tm[1]);
          if (!NAME_RE.test(t)) return send(res, 400, { error: '채널 이름이 올바르지 않아요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          let body; try { body = JSON.parse((await readBody(req)) || '{}'); } catch { return send(res, 400, { error: 'json only' }); }
          if (t === 'general') return send(res, 403, { error: 'general은 기본 채널이라 지울 수 없어요' });
          if (body.confirm !== t) return send(res, 400, { error: '확인용 채널 이름이 맞지 않아요' });
          cache.clear();
          if (!(await listTeams()).includes(t)) return send(res, 404, { error: '없는 채널이에요' });
          try { await run('team', [t, '--delete', '--force', '--purge-messages', '--yes']); } catch (e) { return send(res, 500, { error: '채널을 지우지 못했어요' }); }
          cache.clear();
          if ((await listTeams()).includes(t)) return send(res, 500, { error: '채널을 지우지 못했어요' });
          try { fs.rmSync(path.join(UPLOADS, t), { recursive: true, force: true }); } catch {}
          const st = readState();
          for (const n of Object.keys(st.bookmarks || {})) st.bookmarks[n] = st.bookmarks[n].filter((b) => b.team !== t);
          if (st.pins) delete st.pins[t];
          if (st.invites) delete st.invites[t];
          if (st.roles) delete st.roles[t];
          for (const n of Object.keys(st.reads || {})) delete st.reads[n][t];
          if (st.reactions) delete st.reactions[t];
          writeState(st);
          return send(res, 200, { ok: true });
        }
        if (u.pathname === '/api/phone-link' && req.method === 'POST') {
          // 내 이름으로 한 번만 쓰는 로그인 링크를 만든다(다른 기기에서 열기용). 아직 안 쓴 링크가 많으면 거절한다
          const st = readState();
          if (prune(st).links.filter((l) => l.name === me.name).length >= 10) return send(res, 429, { error: '아직 안 쓴 링크가 너무 많아요. 하루 뒤에 다시 만들어 주세요' });
          const base = (st.url || `${secure ? 'https' : 'http'}://${req.headers.host}`).replace(/\/$/, '');
          const t = makeLink(me.name, me.role);
          return send(res, 200, { url: `${base}/login?t=${t}`, https: base.startsWith('https:') }, { 'cache-control': 'no-store' });
        }
        if (u.pathname === '/api/teams') return send(res, 200, await listTeams());
        if (u.pathname === '/api/upload' && req.method === 'POST') {
          const ut = u.searchParams.get('team') || '';
          if (!NAME_RE.test(ut) || !(await listTeams()).includes(ut)) return send(res, 404, { error: '없는 채널이에요' });
          return saveImage(req, res, ut);
        }
        const fm = u.pathname.match(/^\/api\/files\/([^/]+)\/([^/]+)$/);
        if (fm && req.method === 'GET') {
          const ft = decodeURIComponent(fm[1]), fn = decodeURIComponent(fm[2]);
          const fp = path.join(UPLOADS, ft, fn);
          if (!NAME_RE.test(ft) || !IMG_NAME.test(fn) || !fp.startsWith(UPLOADS + path.sep) || !fs.existsSync(fp)) return send(res, 404, { error: 'not found' });
          res.writeHead(200, { 'content-type': IMG_MIME[fn.split('.')[1]], 'content-disposition': 'inline', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cross-origin-resource-policy': 'same-origin' });
          return fs.createReadStream(fp).pipe(res);
        }
        if (u.pathname === '/api/activity' && req.method === 'GET') return send(res, 200, await cached('act:' + me.name, 1500, () => activityFor(me, readState())));
        if (u.pathname === '/api/read' && req.method === 'POST') {
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { team: rt, gid, all } = JSON.parse((await readBody(req)) || '{}');
          if (!NAME_RE.test(String(rt)) || !(await listTeams()).includes(rt)) return send(res, 404, { error: '없는 채널이에요' });
          if (!all && !GID_RE.test(String(gid))) return send(res, 400, { error: '읽은 글을 알 수 없어요' });
          const st = readState(); st.reads = st.reads || {}; st.reads[me.name] = st.reads[me.name] || {};
          const r = st.reads[me.name][rt] = st.reads[me.name][rt] || { upto: '', gids: [] };
          if (all) { r.upto = new Date().toISOString().replace(/\.\d+Z$/, 'Z'); r.gids = []; }
          else if (!r.gids.includes(gid)) { r.gids.push(gid); if (r.gids.length > 500) r.gids.shift(); }
          writeState(st); cache.delete('act:' + me.name);
          return send(res, 200, { ok: true });
        }
        // AI 초대: 방에 넣기로 한 AI(아직 가입 전). 가입해서 멤버가 되면 목록에서 저절로 빠진다
        if (u.pathname === '/api/invites') {
          const it = req.method === 'GET' ? u.searchParams.get('team') : null;
          if (req.method === 'GET') {
            if (!NAME_RE.test(String(it))) return send(res, 400, { error: '채널을 알 수 없어요' });
            const have = new Set((await listMembers(it)).map((m) => m.name));
            const st = readState(); const list = ((st.invites || {})[it] || []).filter((x) => !have.has(x.name));
            if (list.length !== ((st.invites || {})[it] || []).length) { const f = readState(); f.invites = f.invites || {}; f.invites[it] = list; writeState(f); }
            return send(res, 200, list);
          }
          if (req.method === 'POST' || req.method === 'DELETE') {
            if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
            const { team: bt, name, type } = JSON.parse((await readBody(req)) || '{}');
            if (!NAME_RE.test(String(bt)) || !NAME_RE.test(String(name))) return send(res, 400, { error: '채널이나 이름이 올바르지 않아요' });
            if (!(await listTeams()).includes(bt)) return send(res, 404, { error: '없는 채널이에요' });
            const fresh = readState(); fresh.invites = fresh.invites || {}; let list = fresh.invites[bt] || [];
            if (req.method === 'DELETE') {
              list = list.filter((x) => x.name !== name);
              // 아직 가입하지 않은 AI 의 초대를 취소하면 닉네임도 지운다
              if (fresh.labels?.[name] && !fresh.agents?.[name]) delete fresh.labels[name];
            }
            else {
              if (!['claude-code', 'codex'].includes(type)) return send(res, 400, { error: 'Claude Code나 Codex만 고를 수 있어요' });
              if ((await listMembers(bt)).some((m) => m.name === name)) return send(res, 400, { error: '이미 채널에 있는 이름이에요' });
              { const g = await needsHomeFirst(bt, name); if (g) return send(res, 409, { error: g }); }
              if (list.some((x) => x.name === name)) return send(res, 200, list);
              if (list.length >= 10) return send(res, 400, { error: '초대는 10명까지 걸어 둘 수 있어요' });
              list.push({ name, type, by: me.name, at: new Date().toISOString() });
            }
            fresh.invites[bt] = list; writeState(fresh);
            return send(res, 200, list);
          }
          return send(res, 405, { error: 'method' });
        }
        // 이미 있는 AI(다른 방에 등록된 AI)를 이 방에 바로 넣는다. AI 창이 직접 가입할 때와 같은 join.sh를 같은 폴더로 부른다
        const rmm = u.pathname.match(/^\/api\/teams\/([^/]+)\/members\/([^/]+)$/);
        if (rmm && req.method === 'DELETE') {
          if (me.role !== 'owner') return send(res, 403, { error: 'AI를 내보내는 건 방 주인만 할 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const [t, n] = [rmm[1], rmm[2]];
          if (!NAME_RE.test(t) || !NAME_RE.test(n)) return send(res, 400, { error: '채널이나 이름이 올바르지 않아요' });
          try { await removeAgent(t, n, u.searchParams.get('all') === '1'); } catch (e) { const known = e.code >= 400 && e.code < 600; return send(res, known ? e.code : 500, { error: known ? e.message : '내보내지 못했어요' }); }
          return send(res, 200, { ok: true });
        }
        if (u.pathname === '/api/roles' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '역할은 방 주인만 정할 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { team: rt, name: rn, role = '' } = JSON.parse((await readBody(req, 1024)) || '{}');
          if (!NAME_RE.test(String(rt)) || !NAME_RE.test(String(rn))) return send(res, 400, { error: '채널이나 이름이 올바르지 않아요' });
          if (role !== '' && !Object.hasOwn(ROLES, role)) return send(res, 400, { error: '없는 역할이에요' });
          if (rt === 'general' && role !== '') return send(res, 400, { error: 'general 채널에는 역할을 정하지 않아요' });
          if (!(await listTeams()).includes(rt)) return send(res, 404, { error: '없는 채널이에요' });
          if (!(await listMembers(rt)).some((m) => m.name === rn && !m.types.includes('human'))) return send(res, 404, { error: '이 채널의 AI가 아니에요' });
          const st = readState(), room = ((st.roles ||= {})[rt] ||= {});
          if (role) room[rn] = role; else delete room[rn];
          writeState(st);
          return send(res, 200, { ok: true });
        }
        if (u.pathname === '/api/accounts' && req.method === 'GET') {
          if (me.role !== 'owner') return send(res, 403, { error: '계정은 방 주인만 볼 수 있어요' });
          const type = u.searchParams.get('type'), kind = AI_CMD[type];
          if (!kind) return send(res, 400, { error: 'Claude Code나 Codex만 고를 수 있어요' });
          const [here, ...saved] = await Promise.all(['', ...accountIds(kind)].map((id) => accountEmail(type, accountDir(id))));
          // 로그인하지 않고 남은 폴더는 보여 주지 않는다
          return send(res, 200, { here, saved: accountIds(kind).map((id, i) => ({ id, email: saved[i] })).filter((x) => x.email) }, { 'cache-control': 'no-store' });
        }
        if (u.pathname === '/api/working' && req.method === 'GET') {
          const wt = String(u.searchParams.get('team') || '');
          return send(res, 200, NAME_RE.test(wt) && (await listTeams()).includes(wt) ? await workingIn(wt, me.role === 'owner') : []);
        }
        // 답 없는 부름 다시 알리기 설정(분, 0 은 끔): 방 주인만
        if (u.pathname === '/api/nudge') {
          if (me.role !== 'owner') return send(res, 403, { error: '방 주인만 바꿀 수 있어요' });
          if (req.method === 'POST') {
            if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
            const { minutes } = JSON.parse((await readBody(req, 1024)) || '{}');
            if (!NUDGE_CHOICES.includes(minutes)) return send(res, 400, { error: '없는 시간이에요' });
            const st = readState(); st.nudge = minutes; writeState(st);
          }
          return send(res, 200, { minutes: nudgeMinutes(readState()), choices: NUDGE_CHOICES });
        }
        // AI 터미널 보기: 방 주인만, 방에서 만든 AI 의 창만, 글자를 읽기만 한다
        if (u.pathname === '/api/terminal' && req.method === 'GET') {
          if (me.role !== 'owner') return send(res, 403, { error: '터미널은 방 주인만 볼 수 있어요' });
          const tn = String(u.searchParams.get('name') || '');
          if (!NAME_RE.test(tn) || !Object.hasOwn(readState().agents || {}, tn)) return send(res, 404, { error: '이 방에서 만든 AI가 아니에요' });
          const got = await readTerminal(path.join(AI_ROOT(), tn));
          if (!got.found) return send(res, 404, { error: '열려 있는 터미널 창을 찾지 못했어요' });
          if (got.denied) return send(res, 500, { error: 'Mac의 시스템 설정, 개인정보 보호 및 보안, 자동화에서 터미널 제어를 허용해 주세요' });
          const ask = promptOfScreen(got.text);
          return send(res, 200, { text: got.text, ...(ask ? { ask: { id: ask.id, options: ask.options } } : {}) }, { 'cache-control': 'no-store' });
        }
        // 터미널에 한 줄 보내기: 방 주인만, 방에서 만든 AI 의 빈 입력칸에만
        if (u.pathname === '/api/terminal-input' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '터미널 입력은 방 주인만 할 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { name: tn, text } = JSON.parse((await readBody(req, 4096)) || '{}');
          if (!NAME_RE.test(String(tn)) || !Object.hasOwn(readState().agents || {}, tn)) return send(res, 404, { error: '이 방에서 만든 AI가 아니에요' });
          if (!lineOk(text)) return send(res, 400, { error: '한 줄로 500자까지 보낼 수 있어요. !, /, #, & 로 시작할 수는 없어요' });
          const got = await typeLine(path.join(AI_ROOT(), tn), text);
          screens.at = 0;
          if (got !== 'ok') return send(res, got === 'denied' ? 500 : 409, { error: got === 'denied' ? 'Mac의 시스템 설정, 개인정보 보호 및 보안, 자동화에서 터미널 제어를 허용해 주세요' : '지금은 입력칸이 보이지 않아요(허락 창이 떠 있을 수 있어요). 잠시 뒤에 다시 보내 주세요' });
          try { fs.appendFileSync(path.join(CONF, 'permissions.log'), JSON.stringify({ at: new Date().toISOString(), by: me.name, ai: tn, typed: text }) + '\n', { mode: 0o600 }); } catch {}
          return send(res, 200, { ok: true });
        }
        // 권한 모드 넘기기(Shift+Tab): 방 주인만. AI 는 자기 권한을 스스로 넓힐 수 없다
        if (u.pathname === '/api/terminal-mode' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '모드는 방 주인만 바꿀 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { name: tn } = JSON.parse((await readBody(req, 1024)) || '{}');
          if (!NAME_RE.test(String(tn)) || !Object.hasOwn(readState().agents || {}, tn)) return send(res, 404, { error: '이 방에서 만든 AI가 아니에요' });
          const { got, mode } = await cycleMode(path.join(AI_ROOT(), tn));
          screens.at = 0;
          if (got !== 'ok') return send(res, got === 'denied' ? 500 : 409, { error: got === 'denied' ? 'Mac의 시스템 설정, 개인정보 보호 및 보안, 자동화에서 터미널 제어를 허용해 주세요' : '지금은 입력칸이 보이지 않아요. 허락 창이 닫힌 뒤에 다시 눌러 주세요' });
          try { fs.appendFileSync(path.join(CONF, 'permissions.log'), JSON.stringify({ at: new Date().toISOString(), by: me.name, ai: tn, mode }) + '\n', { mode: 0o600 }); } catch {}
          return send(res, 200, { ok: true, mode });
        }
        // 승인 요청에 답하기: 방 주인만. 화면에서 본 것과 같은 요청일 때 떠 있는 번호 선택지만 누른다
        if (u.pathname === '/api/permission' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '승인은 방 주인만 할 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { name: pn, id: pid, choice } = JSON.parse((await readBody(req, 1024)) || '{}');
          if (!NAME_RE.test(String(pn)) || !Object.hasOwn(readState().agents || {}, pn)) return send(res, 404, { error: '이 방에서 만든 AI가 아니에요' });
          if (!/^[0-9a-f]{16}$/.test(String(pid)) || !Number.isInteger(choice) || choice < 1 || choice > 9) return send(res, 400, { error: '요청이 올바르지 않아요' });
          const got = await answerPrompt(path.join(AI_ROOT(), pn), pid, choice);
          screens.at = 0;
          if (got !== 'ok') return send(res, got === 'denied' ? 500 : 409, { error: got === 'denied' ? 'Mac의 시스템 설정, 개인정보 보호 및 보안, 자동화에서 터미널 제어를 허용해 주세요' : '요청이 바뀌었어요. 다시 확인해 주세요' });
          try { fs.appendFileSync(path.join(CONF, 'permissions.log'), JSON.stringify({ at: new Date().toISOString(), by: me.name, ai: pn, choice, id: pid }) + '\n', { mode: 0o600 }); } catch {}
          return send(res, 200, { ok: true });
        }
        if (u.pathname === '/api/agent-open' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '터미널은 방 주인만 열 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { name: on } = JSON.parse((await readBody(req, 1024)) || '{}');
          if (!NAME_RE.test(String(on))) return send(res, 400, { error: '이름이 올바르지 않아요' });
          try { await openAgentWindow(on); } catch (e) { const known = e.code >= 400 && e.code < 600; return send(res, known ? e.code : 500, { error: known ? e.message : '터미널을 열지 못했어요' }); }
          return send(res, 200, { opened: true });
        }
        if (u.pathname === '/api/join-existing' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: 'AI를 넣는 건 방 주인만 할 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { team: jt, name: jn, account: ja } = JSON.parse((await readBody(req, 4096)) || '{}');
          if (!NAME_RE.test(String(jt)) || !NAME_RE.test(String(jn))) return send(res, 400, { error: '채널이나 이름이 올바르지 않아요' });
          if (!(await listTeams()).includes(jt)) return send(res, 404, { error: '없는 채널이에요' });
          const half = !readState().agents?.[jn] && (readState().invites?.[jt] || []).some((x) => x.name === jn);
          if (!half && (await listMembers(jt)).some((m) => m.name === jn)) return send(res, 200, { joined: true, already: true });
          if (!half) { const g = await needsHomeFirst(jt, jn); if (g) return send(res, 409, { error: g }); } // 이미 걸려 있던 초대는 그대로 진행
          const reg = half ? null : registrationOf(jn);
          if (!reg) {
            // 이 방에 초대해 둔 새 AI는 서버가 바로 가입시킨다
            const inv = (readState().invites?.[jt] || []).find((x) => x.name === jn);
            if (!inv) return send(res, 404, { error: '다른 방에 등록된 AI를 찾지 못했어요' });
            const host = req.socket.localAddress.includes(':') ? `[${req.socket.localAddress}]` : req.socket.localAddress;
            let made;
            try { made = await addAgent(jt, jn, inv.type, me.name, `http://${host}:${req.socket.localPort}`, String(ja || '')); }
            catch (e) { const known = e.code >= 400 && e.code < 600; return send(res, known ? e.code : 500, { error: known ? e.message : 'AI를 넣지 못했어요' }); }
            const f = readState(); if (f.invites?.[jt]) { f.invites[jt] = f.invites[jt].filter((x) => x.name !== jn); writeState(f); }
            return send(res, 200, { joined: true, ...made });
          }
          try { await run('join', [jt, jn, reg.type, reg.project]); } catch (e) { return send(res, 500, { error: 'AI를 넣지 못했어요' }); }
          cache.clear();
          const f = readState(); if (f.invites?.[jt]) { f.invites[jt] = f.invites[jt].filter((x) => x.name !== jn); writeState(f); }
          return send(res, 200, { joined: true });
        }
        // 고정한 글: 방마다 공용(최대 5개). 고정할 때의 글을 같이 저장해서 오래돼도 보인다
        if (u.pathname === '/api/status' && req.method === 'GET') return send(res, 200, liveStatus());
        // 아바타 다시 뽑기: 방 주인은 누구든, 다른 사람은 자기 것만
        if (u.pathname === '/api/avatars') {
          if (req.method === 'GET') return send(res, 200, readState().avatars || {});
          if (req.method !== 'POST') return send(res, 405, { error: 'method' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { name: an } = JSON.parse((await readBody(req, 1024)) || '{}');
          if (!NAME_RE.test(String(an))) return send(res, 400, { error: '이름이 올바르지 않아요' });
          if (me.role !== 'owner' && an !== me.name) return send(res, 403, { error: '내 아바타만 바꿀 수 있어요' });
          let known = an === me.name;
          for (const t of await listTeams()) known = known || (await listMembers(t)).some((m) => m.name === an);
          if (!known) return send(res, 404, { error: '없는 이름이에요' });
          const st = readState(); (st.avatars ||= {})[an] = crypto.randomInt(1, 2 ** 31); writeState(st);
          return send(res, 200, st.avatars);
        }
        // 스레드 지우기: 방 주인만. 원글과 답글(답글의 답글 포함)을 함께 지운다. 지운 글은 deleted.log 에 남긴다
        if (u.pathname === '/api/threads/delete' && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '글은 방 주인만 지울 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { team: bt, gid } = JSON.parse((await readBody(req, 1024)) || '{}');
          if (!NAME_RE.test(String(bt)) || !GID_RE.test(String(gid))) return send(res, 400, { error: '지울 글을 알 수 없어요' });
          if (!(await listTeams()).includes(bt)) return send(res, 404, { error: '없는 채널이에요' });
          cache.clear();
          const msgs = await listMessages(bt, 1000), groups = groupMessages(msgs);
          const byGid = new Map(groups.map((g) => [g.gid, g]));
          const parentOf = (g) => (/^↩ #([0-9a-f]{12}) /.exec(g.body) || [])[1];
          const rootOf = (g) => { const seen = new Set([g.gid]); while (byGid.has(parentOf(g)) && !seen.has(parentOf(g))) { g = byGid.get(parentOf(g)); seen.add(g.gid); } return g.gid; };
          const doomed = groups.filter((g) => rootOf(g) === gid);
          if (!doomed.length) return send(res, 404, { error: '그 글을 찾지 못했어요' });
          const ids = new Set(doomed.flatMap((g) => g.ids)), gids = new Set(doomed.map((g) => g.gid));
          try { fs.appendFileSync(path.join(CONF, 'deleted.log'), msgs.filter((m) => ids.has(m.id)).map((m) => JSON.stringify({ deleted: new Date().toISOString(), by: me.name, ...m, team: bt }) + '\n').join(''), { mode: 0o600 }); }
          catch { return send(res, 500, { error: '지운 글을 남겨 두지 못해서 지우지 않았어요' }); }
          (await ownStore()).deleteMessages(bt, [...ids]);
          cache.clear();
          const st = readState();
          if (st.pins?.[bt]) st.pins[bt] = st.pins[bt].filter((x) => !gids.has(x.gid));
          for (const n of Object.keys(st.bookmarks || {})) st.bookmarks[n] = st.bookmarks[n].filter((b) => !(b.team === bt && gids.has(b.gid)));
          writeState(st);
          return send(res, 200, { ok: true, count: doomed.length });
        }
        if (u.pathname === '/api/pins') {
          const st = readState(); st.pins = st.pins || {};
          const pt = u.searchParams.get('team');
          if (req.method === 'GET') {
            if (!NAME_RE.test(String(pt))) return send(res, 400, { error: '채널을 알 수 없어요' });
            return send(res, 200, st.pins[pt] || []);
          }
          if (req.method === 'POST') {
            if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
            const { team: bt, gid } = JSON.parse((await readBody(req)) || '{}');
            if (!NAME_RE.test(String(bt)) || !GID_RE.test(String(gid))) return send(res, 400, { error: '고정할 글을 알 수 없어요' });
            if (!(await listTeams()).includes(bt)) return send(res, 404, { error: '없는 채널이에요' });
            const mine = (readState().pins?.[bt] || []).slice(), at = mine.findIndex((x) => x.gid === gid);
            if (at >= 0) mine.splice(at, 1);
            else {
              const g = groupMessages(await listMessages(bt, 300)).find((x) => x.gid === gid);
              if (!g) return send(res, 404, { error: '그 글을 찾지 못했어요(너무 오래됐을 수 있어요)' });
              if (mine.length >= 5) return send(res, 400, { error: '고정은 5개까지 둘 수 있어요. 하나를 풀고 다시 눌러 주세요' });
              mine.push({ gid, from: g.from, body: g.body, at: g.at, by: me.name });
            }
            const fresh = readState(); fresh.pins = fresh.pins || {}; fresh.pins[bt] = mine; writeState(fresh); // 기다리는 사이 다른 요청이 쓴 것을 덮지 않도록 쓰기 직전에 다시 읽는다
            return send(res, 200, mine);
          }
          return send(res, 405, { error: 'method' });
        }
        // 채널 고정과 순서: 사람마다 따로(맥과 아이폰이 같은 모양을 본다)
        if (u.pathname === '/api/profiles' && req.method === 'GET') {
          const st = readState(); const out = {};
          for (const [n, p] of Object.entries(st.profiles || {})) out[n] = profileView(p, me.role === 'owner');
          return send(res, 200, out);
        }
        const rf = u.pathname.match(/^\/api\/profiles\/([^/]+)\/refresh$/);
        if (rf && req.method === 'POST') {
          if (me.role !== 'owner') return send(res, 403, { error: '프로필은 방 주인만 고칠 수 있어요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const n = rf[1];
          if (!NAME_RE.test(n)) return send(res, 400, { error: '이름이 올바르지 않아요' });
          let found = null;
          for (const t of await listTeams()) found = found || (await listMembers(t)).find((m) => m.name === n && m.project && AI_CMD[m.types?.[0]]);
          if (!found) return send(res, 404, { error: '계정을 알 수 있는 AI가 아니에요' });
          const { field } = JSON.parse((await readBody(req, 256)) || '{}');
          const got = await detectProfile(found.types[0], found.project, accountDir(readState().accounts?.[n]));
          if (field === 'account') got.model = ''; else if (field === 'model') got.account = '';
          if (!got.account && !got.model) return send(res, 404, { error: '알아내지 못했어요. 이 AI를 한 번 켠 뒤 다시 눌러 주세요' });
          const old = readState().profiles?.[n] || {};
          return send(res, 200, profileView(setProfile(n, { account: cleanText(got.account) || old.account || '', model: cleanText(got.model) || old.model || '' }), true));
        }
        const pm = u.pathname.match(/^\/api\/profiles\/([^/]+)$/);
        if (pm && req.method === 'PUT') {
          if (me.role !== 'owner') return send(res, 403, { error: '프로필은 방 주인만 고칠 수 있어요' });
          const n = decodeURIComponent(pm[1]);
          if (!NAME_RE.test(n)) return send(res, 400, { error: '이름이 올바르지 않아요' });
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const b = JSON.parse((await readBody(req, 4096)) || '{}');
          return send(res, 200, profileView(setProfile(n, { account: cleanText(b.account), model: cleanText(b.model) }), true) || { account: '', model: '' });
        }
        if (u.pathname === '/api/topics') {
          // 채널 주제 한 줄(방 주인이 적는다, 모두 본다)
          if (req.method === 'GET') return send(res, 200, readState().topics || {});
          if (req.method === 'PUT') {
            if (me.role !== 'owner') return send(res, 403, { error: '주제는 방 주인만 적을 수 있어요' });
            if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
            const b = JSON.parse((await readBody(req, 4096)) || '{}');
            if (!NAME_RE.test(String(b.team))) return send(res, 400, { error: '채널을 알 수 없어요' });
            const fresh = readState(); fresh.topics = fresh.topics || {};
            const v = typeof b.topic === 'string' ? b.topic.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) : '';
            if (v) fresh.topics[b.team] = v; else delete fresh.topics[b.team];
            writeState(fresh); return send(res, 200, fresh.topics);
          }
          return send(res, 405, { error: 'method' });
        }
        if (u.pathname === '/api/chprefs') {
          const st = readState(); st.chprefs = st.chprefs || {};
          if (req.method === 'GET') return send(res, 200, st.chprefs[me.name] || { pinned: [], order: [] });
          if (req.method === 'PUT') {
            if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
            const b = JSON.parse((await readBody(req, 65536)) || '{}');
            const ok = (a) => Array.isArray(a) && a.length <= 500 && a.every((x) => NAME_RE.test(String(x)));
            if (!ok(b.pinned) || !ok(b.order)) return send(res, 400, { error: '채널 목록이 올바르지 않아요' });
            const uniq = (a) => [...new Set(a)];
            const clean = { pinned: uniq(b.pinned), order: uniq(b.order) };
            const fresh = readState(); fresh.chprefs = fresh.chprefs || {}; fresh.chprefs[me.name] = clean; writeState(fresh);
            return send(res, 200, clean);
          }
          return send(res, 405, { error: 'method' });
        }
        if (u.pathname === '/api/bookmarks') {
          const st = readState(); st.bookmarks = st.bookmarks || {};
          const mine = st.bookmarks[me.name] || [];
          if (req.method === 'GET') return send(res, 200, mine);
          if (req.method === 'POST' || req.method === 'DELETE') {
            if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
            const { team: bt, gid } = JSON.parse((await readBody(req)) || '{}');
            if (!NAME_RE.test(String(bt)) && !NAME_RE.test(String(bt)) || !GID_RE.test(String(gid))) return send(res, 400, { error: '북마크할 글을 알 수 없어요' });
            const at = mine.findIndex((x) => x.team === bt && x.gid === gid);
            if (req.method === 'DELETE') {
              if (at >= 0) mine.splice(at, 1);
            } else if (at < 0) {
              if (!(await listTeams()).includes(bt)) return send(res, 404, { error: '없는 채널이에요' });
              const g = groupMessages(await listMessages(bt, 300)).find((x) => x.gid === gid);
              if (!g) return send(res, 404, { error: '그 글을 찾지 못했어요(너무 오래됐을 수 있어요)' });
              if (mine.length >= 500) return send(res, 400, { error: '북마크는 500개까지 둘 수 있어요' });
              mine.push({ team: bt, gid, from: g.from, to: g.to, body: g.body, at: g.at, saved: new Date().toISOString() });
            }
            st.bookmarks[me.name] = mine; writeState(st);
            return send(res, 200, { ok: true, count: mine.length });
          }
          return send(res, 405, { error: 'method' });
        }
        const ex = u.pathname.match(/^\/api\/teams\/([^/]+)\/export$/);
        if (ex && req.method === 'GET') {
          // 대화를 글 파일(.md)로 내려받는다(백업). 사진 파일은 들어가지 않고 글만 들어간다
          const et = decodeURIComponent(ex[1]);
          if (!NAME_RE.test(et)) return send(res, 400, { error: '채널 이름이 올바르지 않아요' });
          if (!(await listTeams()).includes(et)) return send(res, 404, { error: '없는 채널이에요' });
          const groups = groupMessages(await listMessages(et, 5000));
          const md = [`# #${et}`, '', `내보낸 날: ${new Date().toISOString().slice(0, 10)} · 글 ${groups.length}개 · 사진 파일은 들어 있지 않아요`, ''].concat(groups.map((g) => `### ${shown(g.from)} → ${[...new Set(g.to)].map((x) => '@' + shown(x)).join(' ')} · ${g.at}\n\n${String(AnnexLabels.toLabels(g.body, labelsOf())).trim()}\n`)).join('\n');
          res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'content-disposition': `attachment; filename="${et}-${new Date().toISOString().slice(0, 10)}.md"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
          return res.end(md);
        }
        const m = u.pathname.match(/^\/api\/teams\/([^/]+)\/(members|messages)$/);
        if (!m) return send(res, 404, { error: 'not found' });
        const team = decodeURIComponent(m[1]);
        if (!NAME_RE.test(team) || !(await listTeams()).includes(team)) return send(res, 404, { error: '없는 채널이에요' });
        if (m[2] === 'members' && req.method === 'GET') {
          const list = await listMembers(team), st = readState();
          return send(res, 200, list.map((x) => (roleOf(st, team, x.name) ? { ...x, role: roleOf(st, team, x.name) } : x)));
        }
        if (m[2] === 'messages' && req.method === 'GET') {
          const want = u.searchParams.get('thread');
          if (want != null) {   // 한 스레드만: 목록 범위 밖의 원글을 인용 줄에서 열 때 (최근 1000개 안에서)
            if (!GID_RE.test(want)) return send(res, 400, { error: '알 수 없는 글이에요' });
            const all = withGid(await listMessages(team, 1000));
            const up = new Map(all.map((x) => [x.gid, (REPLY_RE.exec(x.body) || [])[1]]));
            const rootOf = (g) => { const seen = new Set([g]); while (up.has(up.get(g)) && !seen.has(up.get(g))) { g = up.get(g); seen.add(g); } return g; };
            if (!up.has(want)) return send(res, 200, []);
            const top = rootOf(want);
            return send(res, 200, all.filter((x) => rootOf(x.gid) === top));
          }
          const limit = Math.min(Math.max(parseInt(u.searchParams.get('limit') || '100', 10) || 100, 1), 300);
          return send(res, 200, withGid(await listMessages(team, limit)));
        }
        if (m[2] === 'messages' && req.method === 'POST') {
          if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'json only' });
          const { body: raw, reply_to, images } = JSON.parse((await readBody(req)) || '{}');
          const body = typeof raw === 'string' ? AnnexLabels.toIds(raw, labelsOf()) : raw;
          if (typeof body !== 'string' || !body.trim() || body.length > 4000) return send(res, 400, { error: '메시지는 1~4000자여야 합니다' });
          const members = await run('api', ['get', 'teams', team, 'members']).then(jsonl);
          const mine = members.find((x) => x.name === me.name);
          if (mine && !mine.types.includes('human')) return send(res, 409, { error: '이 닉네임은 이미 AI가 쓰고 있어요' });
          const names = new Set();
          for (const x of body.matchAll(/@([A-Za-z0-9][A-Za-z0-9_-]*)/g)) names.add(x[1]);
          let parent = null;
          if (reply_to != null) {
            if (!GID_RE.test(String(reply_to))) return send(res, 400, { error: '답할 글을 알 수 없어요' });
            parent = groupMessages(await listMessages(team, 1000)).find((x) => x.gid === reply_to);
            if (!parent) return send(res, 404, { error: '답할 글을 찾지 못했어요(너무 오래됐을 수 있어요)' });
            // 받는 사람을 안 적었으면 그 글을 쓴 사람과 받은 사람에게 간다
            if (!names.size) for (const n of [parent.from, ...parent.to]) if (n !== me.name && members.some((x) => x.name === n)) names.add(n);
          }
          // 아무도 안 부른 글은 메모다. 나에게만 남기므로 AI에게 가지 않는다
          const memo = !names.size;
          let targets;
          if (memo) targets = [me.name];
          else if (names.has('all')) targets = members.map((x) => x.name).filter((n) => n !== me.name);
          else {
            const known = new Set(members.map((x) => x.name));
            const bad = [...names].filter((n) => !known.has(n));
            if (bad.length) return send(res, 400, { error: '없는 멤버: ' + bad.map((b) => '@' + b).join(' ') });
            targets = [...names].filter((n) => n !== me.name);
          }
          if (!targets.length) return send(res, 400, { error: '보낼 대상이 없어요' });
          // 사진: 이 방에 올린 파일 이름만, 최대 4장
          const imgs = Array.isArray(images) ? images : [];
          if (imgs.length > 4 || !imgs.every((n) => typeof n === 'string' && IMG_NAME.test(n) && fs.existsSync(path.join(UPLOADS, team, n)))) return send(res, 400, { error: '사진은 이 채널에 올린 것만 4장까지 붙일 수 있어요' });
          const dkey = `${me.name}|${team}|${body}|${imgs.join(',')}`, nowMs = Date.now();
          if ((recent.get(dkey) || 0) > nowMs - 3000) return send(res, 200, { ok: true, dup: true, to: [] });
          recent.set(dkey, nowMs);
          if (recent.size > 200) for (const [k, t] of recent) if (t < nowMs - 3000) recent.delete(k);
          if (!mine) { await run('join', [team, me.name, 'human', CONF]); cache.clear(); }
          // 답글은 첫 줄에 원글 표시를 붙인다. AI도 맥락을 읽고, 화면은 이 줄로 묶음을 만든다
          let out = body;
          if (parent) {
            const ex = plainBody(parent.body).replace(/\s+/g, ' ').trim().slice(0, 40);
            out = `↩ #${parent.gid} ${parent.from}: ${ex}\n${body}`;
          }
          // 사진 줄은 모든 받는 사람에게 똑같이 붙인다(같은 글로 묶이도록). 경로는 각 AI 프로젝트 폴더 기준이다
          if (imgs.length) out += '\n' + imgs.map((n) => `[이미지 ${n} · .annex-images/${n}]`).join('\n');
          const delivered = imgs.length ? deliverImages(team, imgs, members, targets) : null;
          for (const to of targets) await run('send', [team, me.name, to], out);
          cache.clear();
          return send(res, 200, { ok: true, to: targets, ...(delivered ? { images: delivered } : {}) });
        }
        return send(res, 405, { error: 'method' });
      }

      // 정적 파일
      let f = u.pathname === '/' ? '/index.html' : u.pathname;
      const full = path.normalize(path.join(PUB, f));
      if (!full.startsWith(PUB + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return send(res, 404, 'not found');
      if (f === '/index.html' && !sessionOf(req)) return send(res, 401, pageHead + '<title>Annex</title><body class=page><div class=card>' + brand + '<h2>로그인 링크가 필요해요</h2><p>방에 이미 들어가 있는 기기에서 이렇게 해 주세요.</p><p>1. 왼쪽 아래 <b>휴대폰 모양 버튼</b>(다른 기기에서 열기)을 누르세요.<br>2. <b>링크 복사</b>를 누르세요.<br>3. 이 기기의 주소창에 붙여 넣으세요.</p></div></body>');
      res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': f.startsWith('/fonts/') ? 'public, max-age=31536000, immutable' : 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" });
      fs.createReadStream(full).pipe(res);
    } catch (e) {
      send(res, 500, { error: String(e.se || e.message || e).slice(0, 300) });
    }
  });
}

// ---------- CLI ----------
function arg(argv, flag, def) { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : def; }
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'serve') {
    const port = parseInt(arg(rest, '--port', '8800'), 10);
    const bind = arg(rest, '--host', '127.0.0.1');
    const url = arg(rest, '--url', '');
    const allow = rest.flatMap((x, i) => (x === '--allow-host' ? [rest[i + 1]] : []));
    let secure = false;
    if (url) { const uu = new URL(url); allow.push(uu.hostname); secure = uu.protocol === 'https:'; }
    const s = readState(); if (url) { s.url = url; writeState(s); }
    createServer({ allowHosts: allow, secure }).listen(port, bind, () => {
      // 같은 컴퓨터의 AI가 붙을 주소를 적어 둔다 (--tailscale 로 켜면 127.0.0.1 로는 붙을 수 없다)
      const st = readState(); st.local = `http://${bind === '0.0.0.0' ? '127.0.0.1' : bind.includes(':') ? `[${bind}]` : bind}:${port}`; writeState(st);
      console.log(`Annex 방 실행 중: http://${bind}:${port}`);
      if (!prune(readState()).sessions.length) console.log('아직 로그인한 사람이 없어요. 다른 터미널에서: ' + (process.env.ANNEX_LAUNCHER || 'node server.mjs') + ' link <내이름(영문)> --owner');
    });
  } else if (cmd === 'link') {
    const name = rest.find((x) => !x.startsWith('--'));
    if (!name) { console.error('사용법: node server.mjs link <이름> [--owner]'); process.exit(2); }
    const t = makeLink(name, rest.includes('--owner') ? 'owner' : 'member');
    const base = (readState().url || `http://localhost:${arg(rest, '--port', '8800')}`).replace(/\/$/, '');
    console.log(`${base}/login?t=${t}`);
    console.error('이 링크는 한 번만 쓸 수 있고 24시간 안에 써야 해요. 받은 사람이 이 이름으로 방에 들어옵니다. 채팅창이나 AI에게 붙여 넣지 마세요.');
  } else if (cmd === 'check-name') {
    // 방 이름 검사: 방을 만들기 전에(AI가 처음 가입하기 전에) 부른다. 통과하면 0, 아니면 2
    const n = rest[0] || '';
    if (TEAM_RE.test(n)) console.log('방 이름으로 쓸 수 있어요');
    else { console.error('방 이름은 소문자 영문, 숫자, -, _ 만 쓰고 1~32자로 입력해주세요(대문자와 한글은 안 돼요)' + (n && /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(n) ? `. 소문자로 바꾸면 ${n.toLowerCase()} 예요` : '')); process.exit(2); }
  } else if (cmd === 'profile') {
    // AI가 자기 계정과 모델을 등록한다: profile set <이름> --account "<계정>" --model "<모델>" / profile show [이름] / profile clear <이름>
    const sub = rest[0], n = rest[1];
    if (sub === 'set' && n && NAME_RE.test(n)) {
      const patch = {}; const a = arg(rest, '--account', null), m = arg(rest, '--model', null);
      if (a !== null) patch.account = cleanText(a); if (m !== null) patch.model = cleanText(m);
      if (!Object.keys(patch).length) { console.error('사용법: profile set <이름> --account "<로그인 계정>" --model "<모델>"'); process.exit(2); }
      const r = setProfile(n, patch); console.log(r ? `${n} 프로필을 저장했어요 (계정: ${r.account || '없음'}, 모델: ${r.model || '없음'})` : `${n} 프로필이 비었어요`);
    } else if (sub === 'show') {
      const st = readState(); for (const [k, v] of Object.entries(st.profiles || {})) if (!n || k === n) console.log(k, v.account || '-', v.model || '-');
    } else if (sub === 'clear' && n) { const st = readState(); if (st.profiles) { delete st.profiles[n]; writeState(st); } console.log(`${n} 프로필을 지웠어요`);
    } else { console.error('사용법: node server.mjs profile set <이름> --account "<계정>" --model "<모델>" | show [이름] | clear <이름>'); process.exit(2); }
  } else if (cmd === 'status') {
    // AI가 지금 하는 일을 한 줄로 알린다: status set <이름> "<하는 일>" / status clear <이름>. 30분 안에 새로 알리지 않으면 사라진다
    const [sub, n, ...txt] = rest;
    if (sub === 'set' && NAME_RE.test(n || '') && txt.join(' ').trim()) { setStatus(n, txt.join(' ')); console.log(`${n}: ${cleanText(txt.join(' '))}`); }
    else if (sub === 'clear' && NAME_RE.test(n || '')) { setStatus(n, ''); console.log(`${n} 상태를 지웠어요`); }
    else { console.error('사용법: node server.mjs status set <이름> "<하는 일>" | status clear <이름>'); process.exit(2); }
  } else if (cmd === 'agent-token') {
    // AI 이름 하나에 연결 토큰을 새로 만든다(전에 만든 토큰은 무효가 된다). 토큰은 한 번만 보여 준다.
    const n = rest[0];
    issueAgentToken(n).then((t) => { console.log(t); console.error(`${n} 의 토큰입니다. 이 AI의 전용 폴더 밖에 두지 말고, 채팅창에 붙여 넣지 마세요.`); }, (e) => { console.error(e.message); process.exit(2); });
  } else if (cmd === 'agent-setup') {
    // 한 번에: 토큰을 만들고 그 AI가 읽을 접속 정보 파일(~/.config/annex/agents/<이름>.json, 권한 600)에 적는다. 전 토큰은 무효가 된다.
    const n = rest[0], dir = process.env.ANNEX_AGENT_DIR || path.join(os.homedir(), '.config', 'annex', 'agents');
    issueAgentToken(n).then((t) => {
      // AI는 방 서버와 같은 컴퓨터에서 돌므로 안쪽 주소로 붙는다(공개 주소를 거치지 않는다)
      const url = localUrl(rest);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(dir, n + '.json'), JSON.stringify({ url, token: t }), { mode: 0o600 });
      console.log(`${n} 의 접속 정보를 ${path.join(dir, n + '.json')} 에 적었어요(토큰은 화면에 안 보여요).`);
    }, (e) => { console.error(e.message); process.exit(2); });
  } else if (cmd === 'agent-add') {
    // 새 AI를 방에 넣기: agent-add <방> <이름> <claude-code|codex> [--human <내 이름>] [--port 8800] (자체 저장소)
    const [team, n, type] = rest, s = readState();
    const human = arg(rest, '--human', '') || [...s.sessions, ...s.links].find((x) => x.role === 'owner')?.name || '';
    if (!human) { console.error('방 주인 이름을 알 수 없어요. --human <내 이름> 을 붙여 주세요.'); process.exit(2); }
    addAgent(team, n, type, human, localUrl(rest)).then(
      (r) => console.log(`${n} 을(를) 방 ${team}에 넣었어요. 새 터미널에서: ${r.command}`),
      (e) => { console.error(e.message); process.exit(2); });
  } else if (cmd === 'codex-allow') {
    // 이미 있는 Codex AI 의 보내기 명령을 허용: codex-allow <이름>
    const n = rest[0] || '';
    if (!readState().agents?.[n] || !allowSend(n, accountDir(readState().accounts?.[n]))) { console.error('방에서 만든 AI 이름을 입력해주세요'); process.exit(2); }
    console.log(`${n} 의 방 답장 보내기를 허용했어요. Codex 창을 새로 열면 적용돼요.`);
  } else if (cmd === 'agent-revoke') {
    console.log(revokeAgentToken(rest[0]) ? `${rest[0]} 의 토큰을 지웠어요` : '그 이름의 토큰이 없어요');
  } else if (cmd === 'sessions') {
    for (const x of prune(readState()).sessions) console.log(x.name, x.role, new Date(x.exp).toISOString());
  } else if (cmd === 'revoke') {
    const s = readState(); const n = rest[0];
    s.sessions = s.sessions.filter((x) => x.name !== n); s.links = s.links.filter((x) => x.name !== n); writeState(s);
    console.log(`${n} 의 로그인과 링크를 모두 지웠습니다`);
  } else {
    console.log('사용법: node server.mjs serve [--port 8800] [--host 127.0.0.1] [--url https://주소] [--allow-host 이름]\n       node server.mjs link <이름> [--owner]\n       node server.mjs sessions | revoke <이름>');
  }
}
