// AI 의 계정과 모델을 이 컴퓨터에서 알아낸다. 로그인 토큰 파일은 열지 않는다
//   계정: claude auth status, codex app-server 의 account/read (프로그램이 알려 주는 값)
//   모델: 그 AI 폴더에서 마지막으로 쓴 대화 기록에 적힌 모델 이름
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const HOME = os.homedir();
// 로그인할 때 켜진 서버는 PATH 가 짧아서 흔한 설치 위치를 함께 찾는다
function findBin(name, over) {
  if (over) return over;
  const dirs = [...String(process.env.PATH || '').split(path.delimiter), path.join(HOME, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  return dirs.map((d) => path.join(d, name)).find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || name;
}
const childEnv = (more) => ({ ...process.env, ...more, PATH: [process.env.PATH, path.join(HOME, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(path.delimiter) });
const claudeAccount = (dir) => new Promise((resolve) => execFile(findBin('claude', process.env.ANNEX_CLAUDE_BIN), ['auth', 'status'], { timeout: 15000, cwd: HOME, env: childEnv(dir ? { CLAUDE_CONFIG_DIR: dir } : {}) }, (e, so) => {
  try { resolve(String(JSON.parse(so).email || '')); } catch { resolve(''); }
}));
function codexAccount(dir) {
  return new Promise((resolve) => {
    let done = false, buf = '';
    const p = spawn(findBin('codex', process.env.ANNEX_CODEX_BIN), ['app-server'], { cwd: HOME, env: childEnv(dir ? { CODEX_HOME: dir } : {}), stdio: ['pipe', 'pipe', 'ignore'] });
    const end = (v) => { if (done) return; done = true; clearTimeout(timer); p.kill(); resolve(v); };
    const timer = setTimeout(() => end(''), 15000);
    const send = (o) => p.stdin.write(JSON.stringify(o) + '\n');
    p.on('error', () => end('')); p.on('exit', () => end('')); p.stdin.on('error', () => {});
    p.stdout.on('data', (d) => {
      buf += d;
      const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) {
        let o; try { o = JSON.parse(l); } catch { continue; }
        if (o.id === 1) { send({ method: 'initialized' }); send({ id: 2, method: 'account/read', params: {} }); }
        if (o.id === 2) end(String(o.result?.account?.email || ''));
      }
    });
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'annex', version: '1' } } });
  });
}
const jsonLines = (file) => fs.readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
const newest = (files) => files.map((f) => { try { return [f, fs.statSync(f).mtimeMs]; } catch { return [f, 0]; } }).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
const list = (dir) => { try { return fs.readdirSync(dir).map((n) => path.join(dir, n)); } catch { return []; } };
function claudeModel(folder, home) {
  const dir = path.join(home || process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude'), 'projects', folder.replace(/[^A-Za-z0-9]/g, '-'));
  for (const f of newest(list(dir).filter((x) => x.endsWith('.jsonl'))).slice(0, 5)) {
    const m = jsonLines(f).map((o) => o.message?.model).filter((x) => x && !x.startsWith('<')).pop();
    if (m) return m;
  }
  return '';
}
function codexModel(folder, home) {
  const root = path.join(home || process.env.CODEX_HOME || path.join(HOME, '.codex'), 'sessions');
  const files = list(root).flatMap(list).flatMap(list).flatMap(list).filter((x) => x.endsWith('.jsonl'));
  for (const f of newest(files).slice(0, 60)) {
    const rows = jsonLines(f);
    if (rows[0]?.payload?.cwd !== folder) continue;
    const m = rows.filter((o) => o.type === 'turn_context').map((o) => o.payload?.model).filter(Boolean).pop();
    if (m) return m;
  }
  return '';
}
export const accountEmail = (type, dir) => (type === 'codex' ? codexAccount(dir) : claudeAccount(dir));
export async function detectProfile(type, folder, dir = '') {
  let real = folder; try { real = fs.realpathSync(folder); } catch {}
  if (type === 'codex') return { account: await codexAccount(dir), model: codexModel(real, dir) };
  return { account: await claudeAccount(dir), model: claudeModel(real, dir) };
}
