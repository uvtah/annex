#!/usr/bin/env node
// AI 창 쪽 감시기. 방 서버의 AI 창구에 붙어서, 이 AI가 속한 모든 방의 글을 한 연결로 받는다.
// 보통은 start-room.sh 로 부른다:  ~/.config/annex/start-room.sh agent <내 이름> watch | inbox | send <방> <받는 이|all> "<글>"
//   watch   새 글을 한 줄씩 내보낸다(끊기면 스스로 다시 붙고, 꺼져 있던 동안 온 글은 켜질 때 먼저 내보낸다)
//   inbox   못 받은 글을 가져온다(--new 는 지난번 이후 것만, --since <ISO 시각>은 그 시각부터)
//   send    글을 보낸다
// 접속 정보(주소, 토큰)는 방 주인이 `agent-setup <AI 이름>`으로 만든 ~/.config/annex/agents/<이름>.json 에서 읽는다.
// 파일 대신 ANNEX_URL, ANNEX_TOKEN 환경변수나 --url, --token 도 된다.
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
const URL_ = (flag('--url', process.env.ANNEX_URL || cfg.url || '') || '').replace(/\/$/, '');
const TOKEN = flag('--token', process.env.ANNEX_TOKEN || cfg.token || '');
const NEW = has('--new');
const cmd = argv.shift();
if (!cmd) { console.error('사용법: start-room.sh agent <내 이름> watch | inbox [--new] | send <방> <받는 이|all> "<글>"'); process.exit(2); }
if (!URL_ || !TOKEN) { console.error(NAME ? `${NAME} 의 접속 정보가 없어요. 방 주인이 방 서버가 있는 컴퓨터에서 \`start-room.sh agent-setup ${NAME}\` 를 실행해야 해요.` : '이름(--name)이나 ANNEX_URL, ANNEX_TOKEN 이 필요해요.'); process.exit(2); }
const H = { authorization: 'Bearer ' + TOKEN };
const oneLine = (m) => `[annex #${m.team}] ${m.from} → ${m.to}: ${String(m.body).replace(/\s*\n\s*/g, ' ⏎ ')}`;
// 받은 자리 기록: 마지막 글 시각과 최근 글 번호. 감시기를 다시 켜도 놓친 글만 이어서 받는다
const CUR = NAME ? path.join(DIR, NAME + '.cursor') : null;
const readCur = () => { try { return JSON.parse(fs.readFileSync(CUR, 'utf8')); } catch { return null; } };
const writeCur = (c) => { if (CUR) try { fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(CUR + '.tmp', JSON.stringify(c), { mode: 0o600 }); fs.renameSync(CUR + '.tmp', CUR); } catch {} };

async function api(path, init = {}) {
  const r = await fetch(URL_ + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  if (!r.ok) throw new Error((j && j.error) || `HTTP ${r.status}`);
  return j;
}

async function watch() {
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
            if (seen.has(d.id)) continue; seen.add(d.id); if (seen.size > 500) seen.delete(seen.values().next().value);
            if (String(d.at) > since) since = String(d.at);
            console.log(oneLine(d)); writeCur({ since, ids: [...seen].slice(-50) });
          } else if (ev === 'rooms') console.log(`[annex] 방 목록: ${d.rooms.map((x) => '#' + x).join(' ') || '(없음)'}`);
        }
      }
    } catch (e) { console.error('[annex] 연결이 끊겼어요: ' + e.message); }
    await new Promise((r) => setTimeout(r, delay)); delay = Math.min(delay * 2, 30000);
  }
}

if (cmd === 'watch') await watch();
else if (cmd === 'inbox') {
  const c0 = NEW ? readCur() : null;
  const since = flag('--since', (c0 && c0.since) || '1970-01-01T00:00:00Z'), seen = new Set((c0 && c0.ids) || []);
  const got = (await api('/api/agent/inbox?since=' + encodeURIComponent(since))).filter((m) => !seen.has(m.id));
  for (const m of got) console.log(oneLine(m));
  if (NEW && got.length) writeCur({ since: got[got.length - 1].at, ids: [...seen, ...got.map((m) => m.id)].slice(-50) });
} else if (cmd === 'send') {
  const [team, to, ...rest] = argv; const body = rest.join(' ');
  if (!team || !to || !body) { console.error('사용법: node agent.mjs send <방> <받는 이|all> "<글>"'); process.exit(2); }
  const r = await api('/api/agent/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team, to: to === 'all' ? 'all' : to.split(','), body }) });
  console.log('보냈어요: ' + r.to.join(', '));
} else { console.error('알 수 없는 명령: ' + cmd); process.exit(2); }
