#!/usr/bin/env node
// AI 창 쪽 대기. 방 서버의 AI 창구에 붙어서, 이 AI가 속한 모든 방의 글을 한 연결로 받는다.
// 보통은 start-room.sh 로 부른다:  ~/.config/annex/start-room.sh agent <내 이름> watch | inbox | send <방> <받는 이|all> "<글>"
//   watch   새 글을 한 줄씩 내보낸다(끊기면 스스로 다시 붙고, 꺼져 있던 동안 온 글은 켜질 때 먼저 내보낸다)
//   inbox   못 받은 글을 가져온다(--new 는 지난번 이후 것만, --since <ISO 시각>은 그 시각부터)
//   send    글을 보낸다. 사진은 send --image <파일> … (4장까지). 끝에 스레드 번호가 나오고, send --thread <번호> … 로 그 글의 답글을 단다
//   codex   이 폴더에서 Codex 창을 열고, 방의 새 글을 `codex queue` 로 그 창에 넣는다 (창 밖에서 돌아서 sandbox 영향을 받지 않는다)
// 접속 정보(주소, 토큰)는 방 주인이 `agent-setup <AI 이름>`으로 만든 ~/.config/annex/agents/<이름>.json 에서 읽는다.
// 파일 대신 ANNEX_URL, ANNEX_TOKEN 환경변수나 --url, --token 도 된다.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const has = (n) => { const i = argv.indexOf(n); if (i < 0) return false; argv.splice(i, 1); return true; };
const NAME = flag('--name', process.env.ANNEX_AGENT || '');
const DIR = process.env.ANNEX_AGENT_DIR || path.join(os.homedir(), '.config', 'annex', 'agents');
let cfg = {};
if (NAME) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(NAME)) { console.error('이름이 올바르지 않아요'); process.exit(2); }
  try { cfg = JSON.parse(fs.readFileSync(path.join(DIR, NAME + '.json'), 'utf8')); } catch { cfg = {}; }
}
// send 는 승인 없이 실행되게 허용할 수 있어서, 뒤에 붙은 값으로 접속 주소나 토큰을 바꾸지 못하게 한다(토큰이 밖으로 나가지 않게)
const SENDING = argv[0] === 'send';
const opt = (n, d) => (SENDING ? d : flag(n, d));
const URL_ = (opt('--url', process.env.ANNEX_URL || cfg.url || '') || '').replace(/\/$/, '');
const TOKEN = opt('--token', process.env.ANNEX_TOKEN || cfg.token || '');
const NEW = !SENDING && has('--new');
const cmd = argv.shift();
if (!cmd) { console.error('사용법: start-room.sh agent <내 이름> watch | codex | inbox [--new] | send <방> <받는 이|all> "<글>"'); process.exit(2); }
if (!URL_ || !TOKEN) { console.error(NAME ? `${NAME} 의 접속 정보가 없어요. 방 주인이 방 서버가 있는 컴퓨터에서 \`start-room.sh agent-setup ${NAME}\` 를 실행해야 해요.` : '이름(--name)이나 ANNEX_URL, ANNEX_TOKEN 이 필요해요.'); process.exit(2); }
const H = { authorization: 'Bearer ' + TOKEN };
// 채널 역할은 본문 앞 머리에 붙인다(본문 안에 흉내 낸 글은 콜론 뒤에 있어 구분된다)
const oneLine = (m) => `[annex #${m.team}] ${m.from} → ${m.to}${m.role ? ` (이 방 내 역할: ${m.role})` : ''}: ${String(m.body).replace(/\s*\n\s*/g, ' ⏎ ')}`;
// 받은 자리 기록: 마지막 글 시각과 최근 글 번호. 대기를 다시 켜도 놓친 글만 이어서 받는다
const CUR = NAME ? path.join(DIR, NAME + '.cursor') : null;
const readCur = () => { try { return JSON.parse(fs.readFileSync(CUR, 'utf8')); } catch { return null; } };
const writeCur = (c) => { if (CUR) try { fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(CUR + '.tmp', JSON.stringify(c), { mode: 0o600 }); fs.renameSync(CUR + '.tmp', CUR); } catch {} };

async function api(path, init = {}) {
  const r = await fetch(URL_ + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  if (!r.ok) throw new Error((j && j.error) || `HTTP ${r.status}`);
  return j;
}

// emit(글)이 끝나야 받은 자리를 적는다. 전달이 실패하면 적지 않아서 다음에 다시 받는다
async function watch(emit, note) {
  const c0 = readCur(); let since = (c0 && c0.since) || new Date().toISOString(), delay = 1000; const seen = new Set((c0 && c0.ids) || []);
  for (;;) {
    try {
      const r = await fetch(`${URL_}/api/agent/stream?since=${encodeURIComponent(since)}`, { headers: H });
      if (r.status === 401) { console.error('토큰이 맞지 않아요. 방 주인에게 새 토큰을 받으세요.'); process.exit(1); }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      delay = 1000;
      const dec = new TextDecoder(); let buf = '';
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = /^event: (.*)$/m.exec(block)?.[1], data = /^data: (.*)$/m.exec(block)?.[1];
          if (!ev || !data) continue;
          const d = JSON.parse(data);
          if (ev === 'message') {
            if (seen.has(d.id)) continue;
            await emit(d);
            seen.add(d.id); if (seen.size > 500) seen.delete(seen.values().next().value);
            if (String(d.at) > since) since = String(d.at);
            writeCur({ since, ids: [...seen].slice(-50) });
          } else if (ev === 'rooms') note(`[annex] 방 목록: ${d.rooms.map((x) => '#' + x).join(' ') || '(없음)'}`);
        }
      }
    } catch (e) { note('[annex] 연결이 끊겼어요: ' + e.message, true); }
    await new Promise((r) => setTimeout(r, delay)); delay = Math.min(delay * 2, 30000);
  }
}

// ---------- Codex ----------
const CODEX = process.env.ANNEX_CODEX_BIN || 'codex';
// 이 폴더에서 연 뒤로 쓰인 대화형 Codex 세션 가운데 가장 최근 것. /new 로 바뀔 수 있어 전달할 때마다 다시 찾는다
function codexThread(cwd, after) {
  const root = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
  let files = []; try { files = fs.readdirSync(root, { recursive: true }); } catch { return null; }
  const recent = [];
  for (const f of files) {
    if (!/rollout-[^/]*\.jsonl$/.test(f)) continue;
    try { const p = path.join(root, f), m = fs.statSync(p).mtimeMs; if (m >= after) recent.push({ p, m }); } catch {}
  }
  for (const { p } of recent.sort((a, b) => b.m - a.m)) {
    try {
      const fd = fs.openSync(p, 'r'), buf = Buffer.alloc(65536), n = fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
      const head = buf.toString('utf8', 0, n).split('\n')[0];
      const str = (k) => { const m = new RegExp(`"${k}":("(?:[^"\\\\]|\\\\.)*")`).exec(head); return m ? JSON.parse(m[1]) : ''; };
      // Codex 0.179 부터 터미널 창의 대화도 source 가 vscode 로 적힌다. 그래서 만든 쪽(originator)도 함께 본다
      if (str('source') && str('source') !== 'cli' && str('originator') !== 'codex-tui') continue;
      if (str('thread_source') && str('thread_source') !== 'user') continue;
      if (/"source":\{/.test(head)) continue;
      if (fs.realpathSync(str('cwd')) === cwd && str('id')) return str('id');
    } catch {}
  }
  return null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Codex 데스크톱 앱의 대화 목록에서 방 대기 창을 알아볼 수 있게 제목을 정한다
const TITLE = 'annex 대기';
function nameThread(threadId) {
  return new Promise((resolve) => {
    let done = false, buf = '';
    const p = spawn(CODEX, ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const end = (ok) => { if (done) return; done = true; clearTimeout(timer); p.kill(); resolve(ok); };
    const timer = setTimeout(() => end(false), 15000);
    const send = (o) => p.stdin.write(JSON.stringify(o) + '\n');
    p.on('error', () => end(false)); p.on('exit', () => end(false)); p.stdin.on('error', () => {});
    p.stdout.on('data', (d) => {
      buf += d; const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) {
        let o; try { o = JSON.parse(l); } catch { continue; }
        if (o.id === 1) { send({ method: 'initialized' }); send({ id: 2, method: 'thread/name/set', params: { threadId, name: TITLE } }); }
        if (o.id === 2) end(!o.error);
      }
    });
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'annex', version: '1' } } });
  });
}
// 창을 닫으면 그 창의 대화를 보관 처리해 Codex 앱 목록에 쌓이지 않게 한다(codex unarchive 로 되돌릴 수 있다)
const archive = (id) => new Promise((r) => execFile(CODEX, ['archive', id], { timeout: 30000 }, (e) => r(!e)));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// 이 도우미가 연 대화 번호. 갑자기 꺼져 보관하지 못한 것은 다음에 켤 때 보관한다
const THREADS = () => path.join(DIR, NAME + '.threads');
const readThreads = () => { try { return JSON.parse(fs.readFileSync(THREADS(), 'utf8')); } catch { return []; } };
const writeThreads = (list) => { try { fs.writeFileSync(THREADS(), JSON.stringify(list), { mode: 0o600 }); } catch {} };
async function archiveClosed() {
  for (const t of readThreads().filter((x) => !alive(x.pid))) if (await archive(t.id)) writeThreads(readThreads().filter((x) => x.id !== t.id));
}
async function runCodex() {
  if (!NAME) { console.error('이름(--name)이 필요해요'); process.exit(2); }
  const cwd = fs.realpathSync(process.cwd()), started = Date.now() - 1000;
  const LOG = path.join(DIR, NAME + '.bridge.log');
  // Codex 화면을 망치지 않게 안내는 파일에만 적는다
  const log = (s) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${s}\n`, { mode: 0o600 }); } catch {} };
  if (!readCur()) writeCur({ since: new Date().toISOString(), ids: [] });
  archiveClosed();
  // 터미널이 닫혀도 끝까지 돌도록 따로 띄운다
  let closing = false;
  const finish = () => {
    if (closing) return; closing = true;
    spawn(process.execPath, [process.argv[1], '--name', NAME, 'codex-archive', String(process.pid)], { detached: true, stdio: 'ignore' }).unref();
  };
  const child = spawn(CODEX, [...argv, 'annex 대기. 방의 글은 자동으로 입력돼요. 준비됐다고 한 줄만 답해 주세요.'], { stdio: 'inherit' });
  child.on('error', (e) => { console.error('codex 를 실행하지 못했어요: ' + e.message); process.exit(1); });
  child.on('exit', (code) => { finish(); process.exit(code || 0); });
  process.on('SIGINT', () => {});
  for (const sig of ['SIGTERM', 'SIGHUP']) process.on(sig, () => { child.kill(sig); finish(); process.exit(0); });
  let noThread = false, named = '';
  // 대화가 생기면 제목을 붙인다. 첫 답 뒤에 자동 제목이 붙을 수 있어 잠시 뒤 한 번 더 붙인다
  const title = async (id) => { if (named === id) return; named = id; if (!readThreads().some((x) => x.id === id)) writeThreads([...readThreads(), { id, pid: process.pid }]); if (!(await nameThread(id))) log('대화 제목을 바꾸지 못했어요'); };
  (async () => {
    for (let i = 0; i < 90; i++) {
      const id = codexThread(cwd, started);
      if (id) { await title(id); await sleep(20000); named = ''; await title(id); return; }
      await sleep(2000);
    }
  })();
  await watch(async (d) => {
    for (let wait = 2000; ; wait = Math.min(wait * 2, 30000)) {
      const id = codexThread(cwd, started);
      if (id) {
        const err = await new Promise((r) => execFile(CODEX, ['queue', '--thread', id, '--message', oneLine(d)], { timeout: 30000 }, (e) => r(e)));
        if (!err) { log(`넣었어요 ${d.id} -> ${id}`); title(id); return; }
        log('넣지 못했어요: ' + err.message);
      } else if (!noThread && wait >= 8000) { noThread = true; log('글을 넣을 Codex 대화를 아직 못 찾았어요'); }
      await sleep(id ? wait : 2000);
    }
  }, log);
}

if (cmd === 'watch') await watch((d) => console.log(oneLine(d)), (s, isError) => (isError ? console.error(s) : console.log(s)));
else if (cmd === 'codex') await runCodex();
else if (cmd === 'codex-archive') {
  // 창을 닫은 뒤에 부른다. Codex 가 대화를 놓을 때까지 잠시 기다린다
  const owner = Number(argv[0]);
  for (let i = 0; i < 20 && alive(owner); i++) await sleep(500);
  await sleep(2000);
  await archiveClosed();
}
else if (cmd === 'inbox') {
  const c0 = NEW ? readCur() : null;
  const since = flag('--since', (c0 && c0.since) || '1970-01-01T00:00:00Z'), seen = new Set((c0 && c0.ids) || []);
  const got = (await api('/api/agent/inbox?since=' + encodeURIComponent(since))).filter((m) => !seen.has(m.id));
  for (const m of got) console.log(oneLine(m));
  if (NEW && got.length) writeCur({ since: got[got.length - 1].at, ids: [...seen, ...got.map((m) => m.id)].slice(-50) });
} else if (cmd === 'send') {
  // --thread <번호> 는 방 이름 앞에서만 받는다(본문에 적힌 글자는 그대로 둔다)
  // --image <파일> 도 방 이름 앞에서만 받는다(4장까지)
  let thread; const files = [];
  while (argv[0] === '--thread' || argv[0] === '--image') { const [k, v = ''] = argv.splice(0, 2); if (k === '--thread') thread = v; else files.push(v); }
  if (thread !== undefined && !/^#?[0-9a-f]{12}$/.test(thread)) { console.error('스레드 번호는 # 뒤 12자리예요'); process.exit(2); }
  const [team, to, ...rest] = argv; const body = rest.join(' ');
  if (!team || !to || !body) { console.error('사용법: node agent.mjs send [--thread <번호>] [--image <파일>] <방> <받는 이|all> "<글>"'); process.exit(2); }
  if (files.length > 4) { console.error('사진은 4장까지예요'); process.exit(2); }
  // 사진이 아닌 파일은 내보내지 않는다(내용 앞부분으로 확인). 하나라도 안 되면 아무것도 올리지 않는다
  const bufs = files.map((f) => {
    let b; try { if (fs.statSync(f).size <= 5 * 1024 * 1024) b = fs.readFileSync(f); } catch {}
    const head = b ? b.subarray(0, 12).toString('latin1') : '';
    if (!/^(\x89PNG\r\n\x1a\n|\xff\xd8\xff|GIF8[79]a|RIFF[\s\S]{4}WEBP)/.test(head)) { console.error(`${f}: 5MB 이하의 PNG, JPG, WEBP, GIF 사진만 붙일 수 있어요`); process.exit(2); }
    return b;
  });
  const images = [];
  for (const b of bufs) images.push((await api('/api/agent/upload?team=' + encodeURIComponent(team), { method: 'POST', body: b })).name);
  const r = await api('/api/agent/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team, to: to === 'all' ? 'all' : to.split(','), body, thread: thread?.replace('#', ''), images }) });
  console.log('보냈어요: ' + r.to.join(', ') + (r.thread ? ` · 스레드 #${r.thread}` : ''));
} else { console.error('알 수 없는 명령: ' + cmd); process.exit(2); }
