// 방에서 만든 AI 의 터미널 화면 글자를 읽어 온다. 보기만 하고, 키 입력이나 명령은 보내지 않는다.
// Mac 의 터미널 앱만 된다. AI 폴더에서 돌고 있는 claude, codex 의 tty 를 찾아, 그 tty 를 쓰는 창의 글자를 가져온다
import { execFile } from 'node:child_process';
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
export async function readTerminal(folder) {
  const tty = (await ttysOf([folder])).get(folder);
  if (!tty) return { found: false };
  const r = await run(process.env.ANNEX_OSASCRIPT || 'osascript', [...SCRIPT.flatMap((l) => ['-e', l]), tty]);
  if (!r.ok) return { found: true, denied: true };
  return { found: true, text: r.out.replace(/\s+$/, '').split('\n').slice(-300).join('\n') };
}

// 화면 끝부분으로 상태를 본다. Claude Code 와 Codex 모두 일하는 동안 아래에 "esc to interrupt" 를 보여 주고,
// 허락을 물을 때는 질문과 "1. Yes" 선택지를 보여 준다
export function stateOfScreen(text) {
  const lines = String(text).split('\n').map((l) => l.trimEnd()).filter(Boolean);
  const tail = lines.slice(-20).join('\n');
  if (/(Do you want to|Would you like to) /.test(tail) && /^\W*1\.\s*Yes/m.test(tail)) return 'permission';
  return /esc to interrupt/i.test(lines.slice(-10).join('\n')) ? 'working' : 'idle';
}
const TAILS = ['on run argv', 'if application "Terminal" is not running then return ""', 'set out to ""', 'tell application "Terminal"', 'repeat with w in windows',
  'repeat with i from 1 to count of tabs of w', 'set t to tab i of w', 'if argv contains (tty of t) then', 'set h to history of t', 'set p to paragraphs of h', 'set n to count of p', 'set s to n - 60', 'if s < 1 then set s to 1',
  'set out to out & "@@TTY " & (tty of t) & linefeed', 'repeat with k from s to n', 'set out to out & (item k of p) & linefeed', 'end repeat', 'end if', 'end repeat', 'end repeat', 'end tell', 'return out', 'end run'];
// 폴더 목록 → { 폴더: 'working' | 'permission' | 'idle' }. 화면을 읽지 못한 폴더는 빠진다
export async function terminalStates(folders) {
  const ttys = await ttysOf(folders), out = new Map();
  if (!ttys.size) return out;
  const r = await run(process.env.ANNEX_OSASCRIPT || 'osascript', [...TAILS.flatMap((l) => ['-e', l]), ...ttys.values()]);
  if (!r.ok) return out;
  const screens = new Map(r.out.split('@@TTY ').slice(1).map((b) => [b.slice(0, b.indexOf('\n')), b.slice(b.indexOf('\n') + 1)]));
  for (const [folder, tty] of ttys) if (screens.has(tty)) out.set(folder, stateOfScreen(screens.get(tty)));
  return out;
}
