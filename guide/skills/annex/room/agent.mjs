#!/usr/bin/env node
// AI 창 쪽 감시기. 방 서버의 AI 창구에 붙어서, 이 AI가 속한 모든 방의 글을 한 연결로 받는다.
// 사용법:
//   ANNEX_URL=http://127.0.0.1:8800 ANNEX_TOKEN=<토큰> node agent.mjs watch      새 글을 한 줄씩 내보낸다(끊기면 스스로 다시 붙는다)
//   node agent.mjs inbox [--since <ISO 시각>]                                   못 받은 글을 가져온다
//   node agent.mjs send <방> <받는 이|all> "<글>"                                 글을 보낸다
// 토큰은 방 주인이 `node server.mjs agent-token <AI 이름>`으로 만든다. 환경변수 대신 --url, --token도 된다.
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const URL_ = (flag('--url', process.env.ANNEX_URL || '') || '').replace(/\/$/, '');
const TOKEN = flag('--token', process.env.ANNEX_TOKEN || '');
const cmd = argv.shift();
if (!URL_ || !TOKEN || !cmd) { console.error('사용법: ANNEX_URL=... ANNEX_TOKEN=... node agent.mjs watch | inbox | send <방> <받는 이|all> "<글>"'); process.exit(2); }
const H = { authorization: 'Bearer ' + TOKEN };
const oneLine = (m) => `[annex #${m.team}] ${m.from} → ${m.to}: ${String(m.body).replace(/\s*\n\s*/g, ' ⏎ ')}`;

async function api(path, init = {}) {
  const r = await fetch(URL_ + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  if (!r.ok) throw new Error((j && j.error) || `HTTP ${r.status}`);
  return j;
}

async function watch() {
  let since = new Date().toISOString(), delay = 1000; const seen = new Set();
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
            console.log(oneLine(d));
          } else if (ev === 'rooms') console.log(`[annex] 방 목록: ${d.rooms.map((x) => '#' + x).join(' ') || '(없음)'}`);
        }
      }
    } catch (e) { console.error('[annex] 연결이 끊겼어요: ' + e.message); }
    await new Promise((r) => setTimeout(r, delay)); delay = Math.min(delay * 2, 30000);
  }
}

if (cmd === 'watch') await watch();
else if (cmd === 'inbox') {
  const since = flag('--since', '1970-01-01T00:00:00Z');
  for (const m of await api('/api/agent/inbox?since=' + encodeURIComponent(since))) console.log(oneLine(m));
} else if (cmd === 'send') {
  const [team, to, ...rest] = argv; const body = rest.join(' ');
  if (!team || !to || !body) { console.error('사용법: node agent.mjs send <방> <받는 이|all> "<글>"'); process.exit(2); }
  const r = await api('/api/agent/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team, to: to === 'all' ? 'all' : to.split(','), body }) });
  console.log('보냈어요: ' + r.to.join(', '));
} else { console.error('알 수 없는 명령: ' + cmd); process.exit(2); }
