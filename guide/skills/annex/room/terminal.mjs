// 방에서 만든 AI 의 터미널 화면 글자를 읽어 온다. 누르는 것은 승인 창에 떠 있는 번호 선택지뿐이고, 글이나 명령은 보내지 않는다.
// Mac 의 터미널 앱만 된다. AI 폴더에서 돌고 있는 claude, codex 의 tty 를 찾아, 그 tty 를 쓰는 창의 글자를 가져온다
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';

const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (e, out) => resolve({ ok: !e, out: String(out || '') })));
const AI_PROC = /(^|\/)(claude|codex)(\s|$)|agent\.mjs --name \S+ codex(\s|$)/;
// 폴더 목록 → { 폴더: tty }. 열려 있지 않은 폴더는 빠진다
async function ttysOf(folders) {
  const real = new Map(), out = new Map();
  for (const f of folders) { try { real.set('n' + fs.realpathSync(f), f); } catch {} }
  if (!real.size) return out;
  const ttys = new Map();
  for (const line of (await run('ps', ['-axo', 'pid=,tty=,command='])).out.split('\n')) {
    const m = /^\s*(\d+)\s+(ttys\d+)\s+(.*)$/.exec(line);
    if (m && AI_PROC.test(m[3])) ttys.set(m[1], m[2]);
  }
  if (!ttys.size) return out;
  let pid = '';
  for (const l of (await run('lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', [...ttys.keys()].join(',')])).out.split('\n')) {
    if (l[0] === 'p') pid = l.slice(1);
    else if (real.has(l) && ttys.has(pid)) out.set(real.get(l), '/dev/' + ttys.get(pid));
  }
  return out;
}
// contents 는 AppleScript 가 다른 뜻으로 읽어서 history(지난 글까지)를 받아 끝 300줄만 쓴다
const SCRIPT = ['on run argv', 'if application "Terminal" is not running then return ""', 'tell application "Terminal"', 'repeat with w in windows', 'repeat with t in tabs of w',
  'if tty of t is (item 1 of argv) then return history of t', 'end repeat', 'end repeat', 'end tell', 'return ""', 'end run'];
// Codex 는 입력칸을 창 맨 아래에 그려서 사이가 빈 줄로 남는다. 보기에서는 연달은 빈 줄을 한 줄로 줄인다
export const squeeze = (screen) => String(screen).split(/\r\n|[\r\n]/).map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
export async function readTerminal(folder) {
  const tty = (await ttysOf([folder])).get(folder);
  if (!tty) return { found: false };
  const r = await run(process.env.ANNEX_OSASCRIPT || 'osascript', [...SCRIPT.flatMap((l) => ['-e', l]), tty]);
  if (!r.ok) return { found: true, denied: true };
  return { found: true, text: squeeze(r.out).split('\n').slice(-300).join('\n') };
}

// 화면 맨 끝이 승인 창이면 { id, text, selected, no } 를 돌려준다. 맨 끝 줄이 승인 창 안내(esc to cancel)가 아니면
// AI 가 글로 흉내 낸 것일 수 있어 승인 창으로 보지 않는다
export function promptOfScreen(screen) {
  const lines = String(screen).split(/[\r\n]/).map((l) => l.replace(/^\s*│\s?|\s*│\s*$/g, '').trimEnd()).filter((l) => l.trim());
  const auto = autoBlockOf(lines);
  if (auto) return auto;
  if (!/esc to cancel/i.test(lines.at(-1) || '')) return null;
  let q = -1;
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 20); i--) if (/(Do you want to|Would you like to) .*\?/.test(lines[i])) { q = i; break; }
  if (q < 0) return null;
  // Codex 는 질문 아래에, Claude Code 는 질문 위(가로줄 아래)에 무엇을 하려는지 적는다
  const options = [];
  let first = -1;
  for (let i = q + 1; i < lines.length; i++) {
    const m = /^\s*([❯›])?\s*([1-9])\.\s+(.*)$/.exec(lines[i]);
    if (m) { if (first < 0) first = i; options.push({ n: Number(m[2]), on: !!m[1], label: m[3] }); }
  }
  const selected = options.find((o) => o.on), no = options.find((o) => /^No\b/.test(o.label));
  if (options[0]?.n !== 1 || !/^Yes\b/.test(options[0].label) || !selected || !no) return null;
  let start = q;
  for (let i = q - 1; i >= Math.max(0, q - 30); i--) if (/^\s*─{10,}/.test(lines[i])) { start = i + 1; break; }
  if (/Would you like to/.test(lines[q])) start = q;
  const text = lines.slice(start, first).filter((l) => !/^\s*[╌─-]{10,}\s*$/.test(l)).join('\n');
  // "항상 허용" 은 도구가 그 창에 내놓은 선택지만 누른다. 권한 모드를 바꾸는 선택지는 뺀다
  const always = options.find((o) => o.n !== 1 && /^Yes\b/.test(o.label) && /don.t ask again|always allow|allow all|(during|for) this session/i.test(o.label) && !/auto mode|bypass|permission mode/i.test(o.label));
  return { id: crypto.createHash('sha256').update(text).digest('hex').slice(0, 16), text, ...(always ? { always: always.n, alwaysLabel: always.label.trim() } : {}), selected: selected.n, no: no.n, options: options.map((o) => ({ n: o.n, label: o.label })) };
}
// 자동 모드가 막은 뒤 뜨는 "Run anyway?" 창. 번호가 아니라 ctrl+x 다음 글자로 고른다. 휴대폰에서는 한 번 허용(1), 거절(2), 이번 대화 동안 허용(3)이 된다.
// 안내 줄 아래에는 빈 입력칸과 아래 상태 줄만 있어야 한다. 글이 이어지면 흉내 낸 것일 수 있고, 입력칸에 쓰던 글은 Enter 로 보내질 수 있다
function autoBlockOf(lines) {
  let end = -1;
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 8); i--) if (/ctrl\+x o once · ctrl\+x d deny/.test(lines[i])) { end = i; break; }
  if (end < 0) return null;
  const tail = lines.slice(end + 1).filter((l) => !/^\s*[╭╮╰╯─]{10,}\s*$/.test(l) && !/^\s*https?:\S+$/.test(l));
  if (!/^\s*[❯>]\s*$/.test(tail[0] || '') || tail.length > 3) return null;
  let start = -1;
  for (let i = end - 1; i >= 0; i--) if (/^\s*[╭┌]?\s*Run anyway\? Auto mode blocked it/.test(lines[i])) { start = i; break; }
  if (start < 0) return null;
  const text = lines.slice(start, end).map((l) => l.replace(/^\s*[╭┌]\s?/, '')).join('\n');
  return { id: crypto.createHash('sha256').update(text).digest('hex').slice(0, 16), text, selected: 1, no: 2, always: 3, alwaysLabel: 'Yes, for this session', options: [{ n: 1, label: 'Allow once' }, { n: 2, label: 'Deny' }, { n: 3, label: 'Allow this session' }], keys: { 1: '\x18o', 2: '\x18d', 3: '\x18y' } };
}
// 화면 끝부분으로 상태를 본다. Claude Code 와 Codex 모두 일하는 동안 아래에 "esc to interrupt" 를 보여 준다
export function stateOfScreen(text) {
  if (promptOfScreen(text)) return 'permission';
  const lines = String(text).split(/[\r\n]/).map((l) => l.trimEnd()).filter(Boolean);
  return /esc to interrupt/i.test(lines.slice(-10).join('\n')) ? 'working' : 'idle';
}
const TAILS = ['on run argv', 'if application "Terminal" is not running then return ""', 'set out to ""', 'tell application "Terminal"', 'repeat with w in windows',
  'repeat with i from 1 to count of tabs of w', 'set t to tab i of w', 'if argv contains (tty of t) then', 'set h to history of t', 'set p to paragraphs of h', 'set n to count of p', 'set s to n - 60', 'if s < 1 then set s to 1',
  'set out to out & "@@TTY " & (tty of t) & linefeed', 'repeat with k from s to n', 'set out to out & (item k of p) & linefeed', 'end repeat', 'end if', 'end repeat', 'end repeat', 'end tell', 'return out', 'end run'];
// 폴더 목록 → { 폴더: { state, ask } }. 화면을 읽지 못한 폴더는 빠진다
export async function terminalStates(folders) {
  const ttys = await ttysOf(folders), out = new Map();
  if (!ttys.size) return out;
  const r = await run(process.env.ANNEX_OSASCRIPT || 'osascript', [...TAILS.flatMap((l) => ['-e', l]), ...ttys.values()]);
  if (!r.ok) return out;
  const screens = new Map(r.out.split('@@TTY ').slice(1).map((b) => [b.slice(0, b.indexOf('\n')), b.slice(b.indexOf('\n') + 1)]));
  for (const [folder, tty] of ttys) if (screens.has(tty)) { const sc = screens.get(tty); out.set(folder, { state: stateOfScreen(sc), ask: promptOfScreen(sc) }); }
  return out;
}

// 읽은 뒤 화면이 바뀌었으면(길이가 달라졌으면) 누르지 않는다. 같은 osascript 안에서 확인하고 바로 누른다
const PRESS = ['on run argv', 'tell application "Terminal"', 'repeat with w in windows', 'repeat with i from 1 to count of tabs of w', 'set t to tab i of w', 'if tty of t is (item 1 of argv) then',
  'set h to history of t', 'if ((count of h) as text) is not (item 2 of argv) then return "changed"', 'do script (item 3 of argv) in t', 'return "ok"', 'end if', 'end repeat', 'end repeat', 'end tell', 'return "gone"', 'end run'];
const READ = ['on run argv', 'if application "Terminal" is not running then return ""', 'tell application "Terminal"', 'repeat with w in windows', 'repeat with i from 1 to count of tabs of w', 'set t to tab i of w', 'if tty of t is (item 1 of argv) then',
  'set h to history of t', 'return ((count of h) as text) & linefeed & h', 'end if', 'end repeat', 'end repeat', 'end tell', 'return ""', 'end run'];
// id 는 사람이 화면에서 본 요청. 지금 떠 있는 것과 같을 때만 누른다. 고른 번호까지 화살표로 옮겨 Enter 를 누른다
export async function answerPrompt(folder, id, choice) {
  const tty = (await ttysOf([folder])).get(folder);
  if (!tty) return 'gone';
  const osa = process.env.ANNEX_OSASCRIPT || 'osascript';
  const r = await run(osa, [...READ.flatMap((l) => ['-e', l]), tty]);
  if (!r.ok) return 'denied';
  const cut = r.out.indexOf('\n'), ask = promptOfScreen(r.out.slice(cut + 1));
  if (!ask || ask.id !== id) return 'changed';
  if (!ask.options.some((o) => o.n === choice)) return 'changed';
  const keys = ask.keys ? ask.keys[choice] : (choice > ask.selected ? '\x1b[B' : '\x1b[A').repeat(Math.abs(choice - ask.selected));
  const p = await run(osa, [...PRESS.flatMap((l) => ['-e', l]), tty, r.out.slice(0, cut), keys]);
  return p.ok ? p.out.trim() : 'denied';
}

// ---------- 터미널 보기에서 한 줄 보내기 ----------
// 입력칸(❯)의 내용. 승인 창이 떠 있거나 입력칸이 안 보이면 null
export function inputOf(text) {
  if (promptOfScreen(text)) return null;
  const lines = String(text).split(/[\r\n]/).map((l) => l.trimEnd()).filter(Boolean).slice(-8);
  for (let i = lines.length - 1; i > 0; i--) { const m = /^\s*[❯>](?:\s(.*))?$/.exec(lines[i]); if (m) return /─{10,}/.test(lines[i - 1]) ? (m[1] || '').trim() : null; }
  return null;
}
// 셸 실행(!)과 명령(/)은 보내지 않는다. 한 줄, 500자까지
export const lineOk = (t) => typeof t === 'string' && !!t.trim() && t.length <= 500 && !/[\x00-\x1f\x7f-\x9f]/.test(t) && !/^\s*[!\/#&]/.test(t);
// 입력칸 아래 상태 줄에서 Claude Code 의 권한 모드를 읽는다
export function modeOf(screen) {
  const tail = String(screen).split(/[\r\n]/).map((l) => l.trimEnd()).filter(Boolean).slice(-4).join('\n');
  const m = /(auto mode|accept edits|plan mode|bypass permissions) on/i.exec(tail);
  return m ? m[1].toLowerCase() : 'default';
}
// Shift+Tab 을 한 번 눌러 다음 모드로 넘긴다. 입력칸이 보일 때만 누르고, 바뀐 모드를 돌려준다
export async function cycleMode(folder) {
  const tty = (await ttysOf([folder])).get(folder);
  if (!tty) return { got: 'gone' };
  const osa = process.env.ANNEX_OSASCRIPT || 'osascript';
  const look = async () => { const r = await run(osa, [...READ.flatMap((l) => ['-e', l]), tty]); const cut = r.out.indexOf('\n'); return r.ok ? { len: r.out.slice(0, cut), screen: r.out.slice(cut + 1) } : null; };
  const a = await look();
  if (!a) return { got: 'denied' };
  if (inputOf(a.screen) === null) return { got: 'busy' };
  // do script 는 끝에 Enter 를 붙인다. 쓰던 글이 보내지지 않게 입력칸을 먼저 지운다(ctrl+u)
  const p = await run(osa, [...PRESS.flatMap((l) => ['-e', l]), tty, a.len, '\x15\x1b[Z']);
  const got = p.ok ? p.out.trim() : 'denied';
  if (got !== 'ok') return { got };
  await new Promise((r) => setTimeout(r, 500));
  const b = await look();
  return { got: 'ok', mode: b ? modeOf(b.screen) : '' };
}
export async function typeLine(folder, text) {
  const tty = (await ttysOf([folder])).get(folder);
  if (!tty) return 'gone';
  const osa = process.env.ANNEX_OSASCRIPT || 'osascript';
  const look = async () => { const r = await run(osa, [...READ.flatMap((l) => ['-e', l]), tty]); const cut = r.out.indexOf('\n'); return r.ok ? { len: r.out.slice(0, cut), screen: r.out.slice(cut + 1) } : null; };
  const press = async (len, keys) => { const p = await run(osa, [...PRESS.flatMap((l) => ['-e', l]), tty, len, keys]); return p.ok ? p.out.trim() : 'denied'; };
  const a = await look();
  if (!a) return 'denied';
  // 입력칸의 흐린 추천 글은 읽은 글자만으로는 쓰던 글과 구분되지 않는다. 승인 창만 아니면 그 줄을 지우고(ctrl+u) 보낸다
  if (inputOf(a.screen) === null) return 'busy';
  const got = await press(a.len, '\x15' + text);
  if (got !== 'ok') return got;
  // 붙여 넣기로 받아 Enter 가 안 먹었을 때만 한 번 더 누른다. 그사이 승인 창이 떴으면 누르지 않는다
  await new Promise((r) => setTimeout(r, 500));
  const b = await look();
  if (b && inputOf(b.screen) === text.trim()) await press(b.len, '');
  return 'ok';
}
