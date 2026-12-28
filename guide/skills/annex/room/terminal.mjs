// 방에서 만든 AI 의 터미널 화면 글자를 읽어 온다. 보기만 하고, 키 입력이나 명령은 보내지 않는다.
// Mac 의 터미널 앱만 된다. AI 폴더에서 돌고 있는 claude, codex 의 tty 를 찾아, 그 tty 를 쓰는 창의 글자를 가져온다
import { execFile } from 'node:child_process';
import fs from 'node:fs';

const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (e, out) => resolve({ ok: !e, out: String(out || '') })));
const AI_PROC = /(^|\/)(claude|codex)(\s|$)|agent\.mjs --name \S+ codex(\s|$)/;
async function ttyOf(folder) {
  let real; try { real = fs.realpathSync(folder); } catch { return ''; }
  const ttys = new Map();
  for (const line of (await run('ps', ['-axo', 'pid=,tty=,command='])).out.split('\n')) {
    const m = /^\s*(\d+)\s+(ttys\d+)\s+(.*)$/.exec(line);
    if (m && AI_PROC.test(m[3])) ttys.set(m[1], m[2]);
  }
  if (!ttys.size) return '';
  let pid = '';
  for (const l of (await run('lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', [...ttys.keys()].join(',')])).out.split('\n')) {
    if (l[0] === 'p') pid = l.slice(1);
    else if (l === 'n' + real && ttys.has(pid)) return '/dev/' + ttys.get(pid);
  }
  return '';
}
// contents 는 AppleScript 가 다른 뜻으로 읽어서 history(지난 글까지)를 받아 끝 300줄만 쓴다
const SCRIPT = ['on run argv', 'if application "Terminal" is not running then return ""', 'tell application "Terminal"', 'repeat with w in windows', 'repeat with t in tabs of w',
  'if tty of t is (item 1 of argv) then return history of t', 'end repeat', 'end repeat', 'end tell', 'return ""', 'end run'];
export async function readTerminal(folder) {
  const tty = await ttyOf(folder);
  if (!tty) return { found: false };
  const r = await run(process.env.ANNEX_OSASCRIPT || 'osascript', [...SCRIPT.flatMap((l) => ['-e', l]), tty]);
  if (!r.ok) return { found: true, denied: true };
  return { found: true, text: r.out.replace(/\s+$/, '').split('\n').slice(-300).join('\n') };
}
