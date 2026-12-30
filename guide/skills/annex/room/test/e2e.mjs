// 임시 HOME 과 임시 저장소로 서버를 시험한다(실제 방과 기록은 건드리지 않는다). 실행: node test/e2e.mjs
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
const SRV = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');

// 실제 방을 절대 쓰지 않는다: HOME 과 방 폴더를 임시로 바꾼다
const fakeHome = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'annex-home-')));
for (const k of Object.keys(process.env)) if (k.startsWith('ANNEX_')) delete process.env[k];
process.env.HOME = fakeHome;
process.on('exit', () => fs.rmSync(fakeHome, { recursive: true, force: true }));
const conf = fs.mkdtempSync(path.join(os.tmpdir(), 'annex-room-'));
const env = { ...process.env, ANNEX_ROOM_HOME: conf, ANNEX_NO_UPDATE_CHECK: '1' };
const ownDb = (await import('../store.mjs')).openStore(path.join(conf, 'store.db'));
env.ANNEX_STORE_FILE = path.join(conf, 'store.db');
const sh = (f, ...a) => {
      if (f === 'join.sh') { ownDb.join(a[0], a[1], a[2], a[3]); return ''; }
      if (f === 'send.sh') { ownDb.send(a[0], a[1], a[2], a[3] === '--body-file' ? fs.readFileSync(a[4], 'utf8') : a[4]); return ''; }
      if (f === 'inbox.sh') return ownDb.messages(a[0], 300).filter((m) => m.to === a[1]).map((m) => `${m.from}: ${m.body}`).join('\n');
      throw new Error('지원 안 함: ' + f);
};
const team = 'e2e' + Date.now().toString(36);
sh('join.sh', team, 'alice', 'claude-code', conf); sh('join.sh', team, 'bob', 'codex', conf);

const port = 18800 + Math.floor(Math.random() * 500);
const srv = spawn('node', [SRV, 'serve', '--port', String(port)], { env, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const base = `http://127.0.0.1:${port}`;
const link = (n, ...x) => execFileSync('node', [SRV, 'link', n, '--port', String(port), ...x], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const login = async (url) => {
  const t = new URL(url).searchParams.get('t');
  const r = await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 't=' + t });
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
};
const J = (cookie) => ({ headers: { cookie, 'content-type': 'application/json' } });
let ok = 0; const pass = (m) => { ok++; console.log('  ✓', m); };

try {
  assert.equal((await fetch(base + '/api/teams')).status, 401); pass('로그인 없이 API 401');
  assert.equal((await fetch(base + '/', { })).status, 401); pass('로그인 없이 화면 401');
  const hostStatus = await new Promise((res) => { const q = http.request({ host: '127.0.0.1', port, path: '/', headers: { host: 'evil.example' } }, (r) => { r.resume(); res(r.statusCode); }); q.end(); });
  assert.equal(hostStatus, 421); pass('낯선 Host 거부(421)');

  const url = link('liam', '--owner');
  assert.match(url, /\/login\?t=/);
  const g = await fetch(url); assert.equal(g.status, 200); assert.equal(g.headers.get('set-cookie'), null); pass('링크 GET은 소비하지 않음(미리보기 안전)');
  const nr = await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'null' }, body: 't=bad' });
  assert.equal(nr.status, 403); assert.notEqual(nr.status, 500); pass('브라우저의 Origin: null 로그인 요청을 오류 없이 처리');
  const a = await login(url); assert.equal(a.status, 303); assert.ok(a.cookie.startsWith('annex_s=')); pass('링크로 로그인');
  assert.equal((await login(url)).status, 403); pass('같은 링크 재사용 거부');
  assert.ok(!fs.readFileSync(path.join(conf, 'state.json'), 'utf8').includes(new URL(url).searchParams.get('t'))); pass('상태 파일에 토큰 원문 없음');
  assert.equal((fs.statSync(path.join(conf, 'state.json')).mode & 0o777), 0o600); pass('상태 파일 권한 600');

  const ver = await (await fetch(base + '/api/version', J(a.cookie))).json(); assert.ok('current' in ver && ver.update === false); pass('버전 확인(검사 끔: 업데이트 없음)');
  assert.equal((await fetch(base + '/api/version')).status, 401); pass('버전 확인도 로그인 필요');
  const me = await (await fetch(base + '/api/me', J(a.cookie))).json(); assert.deepEqual(me, { name: 'liam', role: 'owner' }); pass('내 정보');
  assert.ok((await (await fetch(base + '/api/teams', J(a.cookie))).json()).includes(team)); pass('방 목록');

  let r;
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@ghost 안녕' }) }); assert.equal(r.status, 400); pass('없는 멤버 거부');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@alice 안녕 `$(id)` "따옴표"' }) });
  assert.equal(r.status, 200); pass('@alice 전송');
  const dup = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@alice 안녕 `$(id)` "따옴표"' }) });
  assert.equal((await dup.json()).dup, true); pass('같은 글을 3초 안에 다시 보내면 무시(중복 방지)');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@all 전원 집합' }) });
  assert.deepEqual((await r.json()).to.sort(), ['alice', 'bob']); pass('@all 은 사람 제외 전원에게');

  const inbox = sh('inbox.sh', team, 'alice');
  assert.ok(inbox.includes('`$(id)` "따옴표"')); pass('특수문자 그대로 전달(셸 실행 없음)');
  assert.ok(sh('inbox.sh', team, 'bob').includes('전원 집합')); pass('bob 이 @all 수신');

  const msgs = await (await fetch(`${base}/api/teams/${team}/messages?limit=50`, J(a.cookie))).json();
  assert.equal(msgs.length, 3); assert.ok(msgs.every((m) => m.from === 'liam')); pass('메시지 조회 3건');
  const mem = await (await fetch(`${base}/api/teams/${team}/members`, J(a.cookie))).json();
  assert.ok(mem.find((x) => x.name === 'liam').types.includes('human')); pass('사람 멤버가 사람으로 등록');

  const b = await login(link('alice')); assert.equal(b.status, 303);
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(b.cookie), body: JSON.stringify({ body: '@bob 사칭' }) });
  assert.equal(r.status, 409); pass('AI 이름으로 사람이 들어와 사칭 못 함');

  // 답글 · 북마크 · 방 만들기
  const m2 = await (await fetch(`${base}/api/teams/${team}/messages?limit=50`, J(a.cookie))).json();
  assert.ok(m2.every((m) => /^[0-9a-f]{12}$/.test(m.gid))); pass('글마다 묶음 번호(gid)');
  const gAll = m2.find((m) => m.body === '@all 전원 집합');
  assert.equal(m2.filter((m) => m.gid === gAll.gid).length, 2); pass('같은 글의 사본은 같은 gid');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '네 알겠어요', reply_to: gAll.gid }) });
  assert.equal(r.status, 200); assert.deepEqual((await r.json()).to.sort(), ['alice', 'bob']); pass('답글: @ 없이 보내면 원글 받은 사람에게');
  assert.ok(sh('inbox.sh', team, 'bob').includes(`↩ #${gAll.gid} liam: @all 전원 집합`)); pass('답글 첫 줄에 원글 표시가 붙어 전달');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@bob 따로', reply_to: 'zzzzzzzzzzzz' }) }); assert.equal(r.status, 400); pass('이상한 reply_to 거부');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@bob 따로', reply_to: '000000000000' }) }); assert.equal(r.status, 404); pass('없는 원글 404');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@alice 만', reply_to: gAll.gid }) });
  assert.deepEqual((await r.json()).to, ['alice']); pass('답글에 @를 적으면 그 사람에게만');

  r = await fetch(base + '/api/bookmarks', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, gid: gAll.gid }) }); assert.equal(r.status, 200);
  let bm = await (await fetch(base + '/api/bookmarks', J(a.cookie))).json();
  assert.equal(bm.length, 1); assert.equal(bm[0].body, '@all 전원 집합'); pass('북마크 달기');
  await fetch(base + '/api/bookmarks', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, gid: gAll.gid }) });
  assert.equal((await (await fetch(base + '/api/bookmarks', J(a.cookie))).json()).length, 1); pass('같은 글 두 번 달아도 하나');
  assert.equal((await (await fetch(base + '/api/bookmarks', J(b.cookie))).json()).length, 0); pass('북마크는 사람마다 따로');
  r = await fetch(base + '/api/bookmarks', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, gid: '000000000000' }) }); assert.equal(r.status, 404); pass('없는 글 북마크 거부');
  r = await fetch(base + '/api/bookmarks', { method: 'DELETE', ...J(a.cookie), body: JSON.stringify({ team, gid: gAll.gid }) }); assert.equal(r.status, 200);
  assert.equal((await (await fetch(base + '/api/bookmarks', J(a.cookie))).json()).length, 0); pass('북마크 떼기');

  const nc = 'c' + Date.now().toString(36);
  r = await fetch(base + '/api/teams', { method: 'POST', ...J(b.cookie), body: JSON.stringify({ name: nc }) }); assert.equal(r.status, 403); pass('주인이 아니면 방 만들기 거부');
  r = await fetch(base + '/api/teams', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ name: 'Bad Name!' }) }); assert.equal(r.status, 400); pass('이상한 방 이름 거부');
  r = await fetch(base + '/api/teams', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ name: nc }) }); assert.equal(r.status, 200); pass('방 만들기');
  assert.ok((await (await fetch(base + '/api/teams', J(a.cookie))).json()).includes(nc)); pass('만든 방이 목록에');
  r = await fetch(base + '/api/teams', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ name: nc }) }); assert.equal(r.status, 409); pass('이미 있는 방 이름 거부');
  r = await fetch(base + '/api/teams/' + nc, { method: 'DELETE', ...J(b.cookie), body: JSON.stringify({ confirm: nc }) }); assert.equal(r.status, 403); pass('주인이 아니면 방 삭제 거부');
  r = await fetch(base + '/api/teams/' + nc, { method: 'DELETE', ...J(a.cookie), body: JSON.stringify({ confirm: 'x' }) }); assert.equal(r.status, 400); pass('확인 이름이 틀리면 삭제 거부');
  r = await fetch(base + '/api/teams/' + nc, { method: 'DELETE', ...J(a.cookie), body: JSON.stringify({ confirm: nc }) }); assert.equal(r.status, 200); pass('방 삭제');
  assert.ok(!(await (await fetch(base + '/api/teams', J(a.cookie))).json()).includes(nc)); pass('지운 방이 목록에서 사라짐');
  r = await fetch(base + '/api/teams/' + nc, { method: 'DELETE', ...J(a.cookie), body: JSON.stringify({ confirm: nc }) }); assert.equal(r.status, 404); pass('없는 방 삭제는 404');
  // 휴대폰으로 열기: 내 이름으로 한 번만 쓰는 링크
  r = await fetch(base + '/api/phone-link', { method: 'POST' }); assert.equal(r.status, 401); pass('로그인 없이 휴대폰 링크 거부');
  r = await fetch(base + '/api/phone-link', { method: 'POST', headers: { cookie: a.cookie } }); assert.equal(r.status, 200);
  const pl = await r.json(); assert.match(pl.url, /\/login\?t=[0-9A-Za-z_-]{20,}/); pass('휴대폰 링크 만들기');
  const pj = await login(pl.url); assert.equal(pj.status, 303); assert.ok(pj.cookie.startsWith('annex_s=')); pass('휴대폰 링크로 로그인');
  assert.equal((await login(pl.url)).status === 303, false); pass('휴대폰 링크는 한 번만 쓸 수 있음');
  // 이모지 반응은 뺐다: 새로 기록하는 길이 없다
  r = await fetch(base + '/api/reactions', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, gid: gAll.gid, emoji: '👍' }) }); assert.ok(r.status === 404 || r.status === 405); pass('반응은 기록하지 않는다');

  // 내게 온 글 모아 보기(Activity)와 읽음
  sh('send.sh', team, 'alice', 'liam', '--body-file', (() => { const f = path.join(conf, 'q.txt'); fs.writeFileSync(f, '점심은 어떻게 할까요?'); return f; })());
  sh('send.sh', team, 'bob', 'liam', '--body-file', (() => { const f = path.join(conf, 'n.txt'); fs.writeFileSync(f, '작업 끝났어요'); return f; })());
  let act = await (await fetch(base + '/api/activity', J(a.cookie))).json();
  const mine = act.items.filter((x) => x.team === team);
  assert.equal(mine.length, 2); assert.ok(mine.every((x) => x.unread)); pass('내게 온 글이 모임(안 읽음)');
  const qi = mine.find((x) => x.from === 'alice'); assert.equal(qi.question, true); assert.equal(qi.answered, false);
  assert.equal(mine.find((x) => x.from === 'bob').question, false); pass('? 가 있는 글은 질문');
  const before = act.unread;
  r = await fetch(base + '/api/read', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, gid: qi.gid }) }); assert.equal(r.status, 200);
  act = await (await fetch(base + '/api/activity', J(a.cookie))).json();
  assert.equal(act.unread, before - 1); assert.equal(act.items.find((x) => x.gid === qi.gid).unread, false); pass('연 글은 읽음으로');
  assert.equal(act.questions >= 1, true); pass('읽어도 질문은 답할 때까지 남음');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@alice 국밥이요' }) });
  act = await (await fetch(base + '/api/activity', J(a.cookie))).json();
  assert.equal(act.items.find((x) => x.gid === qi.gid).answered, true); pass('답하면 질문이 닫힘');
  r = await fetch(base + '/api/read', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, all: true }) });
  act = await (await fetch(base + '/api/activity', J(a.cookie))).json();
  assert.equal(act.items.filter((x) => x.team === team && x.unread).length, 0); pass('모두 읽음');
  const bAct = await (await fetch(base + '/api/activity', J(b.cookie))).json();
  assert.ok(!bAct.items.some((x) => x.gid === qi.gid)); pass('활동은 사람마다 따로(남에게 간 글은 안 보임)');
  r = await fetch(base + '/api/read', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team: 'nope-room', gid: qi.gid }) }); assert.equal(r.status, 404); pass('없는 방 읽음 거부');
  assert.equal((await fetch(base + '/api/activity')).status, 401); pass('활동도 로그인 필요');

  // 이미지 첨부
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const up = (cookie, body, t = team) => fetch(`${base}/api/upload?team=${t}`, { method: 'POST', headers: { cookie, 'content-type': 'application/octet-stream' }, body });
  r = await up(a.cookie, PNG); assert.equal(r.status, 200); const imgName = (await r.json()).name;
  assert.match(imgName, /^[0-9a-f]{32}\.png$/); pass('PNG 올리기(서버가 만든 무작위 이름)');
  assert.equal((await up('', PNG)).status, 401); pass('로그인 없이 올리기 거부');
  assert.equal((await up(a.cookie, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).status, 415); pass('SVG 거부');
  assert.equal((await up(a.cookie, Buffer.from('MZ not an image at all'))).status, 415); pass('이미지가 아닌 파일 거부(이름 속임 무시)');
  assert.equal((await up(a.cookie, Buffer.alloc(6 * 1024 * 1024, 1))).status, 413); pass('5MB 넘으면 거부');
  assert.equal((await up(a.cookie, PNG, 'no-such-room')).status, 404); pass('없는 방에는 올리기 거부');
  r = await fetch(`${base}/api/files/${team}/${imgName}`, J(a.cookie)); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png');
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(PNG)); assert.match(r.headers.get('content-security-policy'), /sandbox/); pass('로그인하면 사진이 보임(CSP sandbox)');
  assert.equal((await fetch(`${base}/api/files/${team}/${imgName}`)).status, 401); pass('로그인 없이 사진 열기 거부');
  r = await fetch(`${base}/api/files/${team}/..%2F..%2Fstate.json`, J(a.cookie)); assert.equal(r.status, 404); pass('사진 경로 탈출 거부');
  r = await fetch(`${base}/api/files/${team}/${'0'.repeat(32)}.png`, J(a.cookie)); assert.equal(r.status, 404); pass('없는 사진 404');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@alice 사진 봐 줘', images: ['0'.repeat(32) + '.png'] }) }); assert.equal(r.status, 400); pass('없는 사진 첨부 거부');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@alice 사진 봐 줘', images: [imgName] }) });
  const sent = await r.json(); assert.equal(r.status, 200); assert.deepEqual(sent.images.copied, ['alice']); pass('사진 보내기: AI 폴더로 복사됨');
  assert.ok(fs.existsSync(path.join(conf, '.annex-images', imgName))); pass('받는 AI 프로젝트 폴더에 파일이 있음');
  assert.ok(sh('inbox.sh', team, 'alice').includes(`[이미지 ${imgName} · .annex-images/${imgName}]`)); pass('받는 AI 글에 이미지 줄(상대 경로)');

  r = await fetch(`${base}/api/teams/..%2F..%2Fetc/members`, J(a.cookie)); assert.ok([400, 404].includes(r.status)); pass('경로 탈출 이름 거부');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', headers: { cookie: a.cookie, 'content-type': 'application/json', origin: 'http://evil.example' }, body: JSON.stringify({ body: '@bob x' }) }); assert.equal(r.status, 403); pass('다른 Origin POST 거부');
  r = await fetch(base + '/api/pins', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, gid: gAll.gid }) }); assert.equal(r.status, 200);
  assert.equal((await (await fetch(`${base}/api/pins?team=${team}`, J(b.cookie))).json())[0].gid, gAll.gid); pass('글 고정은 방 모두에게 보임');
  r = await fetch(base + '/api/pins', { method: 'POST', ...J(b.cookie), body: JSON.stringify({ team, gid: gAll.gid }) });
  assert.equal((await r.json()).length, 0); pass('고정을 다시 누르면 풀림');
  r = await fetch(base + '/api/pins', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, gid: 'zzzzzzzzzzzz' }) }); assert.equal(r.status, 400); pass('엉뚱한 글 번호 고정 거부');
  r = await fetch(base + '/api/invites', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team: 'general', name: 'newbot', type: 'codex' }) });
  assert.equal(r.status, 200); assert.equal((await r.json())[0].name, 'newbot'); pass('AI 초대 걸기(새 AI는 general 에서)');
  assert.equal((await (await fetch(`${base}/api/invites?team=general`, J(b.cookie))).json()).length, 1); pass('초대는 방 모두에게 보임');
  r = await fetch(base + '/api/invites', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team: 'general', name: 'bad name', type: 'codex' }) }); assert.equal(r.status, 400);
  r = await fetch(base + '/api/invites', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team: 'general', name: 'x1', type: 'gemini' }) }); assert.equal(r.status, 400); pass('엉뚱한 이름·종류 초대 거부');
  r = await fetch(base + '/api/invites', { method: 'DELETE', ...J(a.cookie), body: JSON.stringify({ team: 'general', name: 'newbot' }) });
  assert.equal((await r.json()).length, 0); pass('초대 취소');
  {
    // 다른 방에 등록된 AI는 초대 없이 바로 들어간다
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'annex-ai-'));
    const other = 'e2eo' + Date.now().toString(36);
    sh('join.sh', other, 'joinbot', 'claude-code', dir2); sh('join.sh', 'general', 'joinbot', 'claude-code', dir2); // 다른 채널에 넣으려면 먼저 general 멤버여야 한다
    await new Promise((x) => setTimeout(x, 1300)); // 서버의 멤버 목록 캐시(1초)
    r = await fetch(base + '/api/join-existing', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, name: 'joinbot' }) });
    assert.equal(r.status, 200);
    assert.ok((await (await fetch(`${base}/api/teams/${team}/members`, J(a.cookie))).json()).some((m) => m.name === 'joinbot')); pass('다른 방의 AI를 바로 넣는다');
    r = await fetch(base + '/api/join-existing', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ team, name: 'nobodyhere' }) }); assert.equal(r.status, 409);
    r = await fetch(base + '/api/join-existing', { method: 'POST', ...J(b.cookie), body: JSON.stringify({ team, name: 'joinbot' }) }); assert.equal(r.status, 403); pass('general 에 없는 이름은 409, 멤버는 403');
  }
  assert.equal(spawnSync('node', [SRV, 'check-name', 'myroom'], { env }).status, 0); assert.equal(spawnSync('node', [SRV, 'check-name', 'MyRoom'], { env }).status, 2); assert.equal(spawnSync('node', [SRV, 'check-name', '한글'], { env }).status, 2); pass('방 이름 검사 명령');
  r = await fetch(base + '/api/chprefs', { method: 'PUT', ...J(a.cookie), body: JSON.stringify({ pinned: ['aaa'], order: ['aaa', 'bbb', 'aaa'] }) });
  assert.equal(r.status, 200); assert.deepEqual((await r.json()).order, ['aaa', 'bbb']); pass('채널 고정·순서 저장(중복 제거)');
  assert.deepEqual((await (await fetch(base + '/api/chprefs', J(b.cookie))).json()), { pinned: [], order: [] }); pass('채널 순서는 사람마다 따로');
  r = await fetch(base + '/api/chprefs', { method: 'PUT', ...J(a.cookie), body: JSON.stringify({ pinned: ['BAD NAME'], order: [] }) }); assert.equal(r.status, 400); pass('엉뚱한 채널 이름 거부');
  // AI 프로필: AI가 CLI로 등록, 주인은 전체, 멤버는 가려서 본다
  assert.equal(spawnSync('node', [SRV, 'profile', 'set', 'helperx', '--account', 'someone@example.com', '--model', 'Opus'], { env }).status, 0); pass('프로필 등록(CLI)');
  assert.equal(spawnSync('node', [SRV, 'profile', 'set', 'bad name', '--account', 'x'], { env }).status, 2); pass('엉뚱한 이름은 CLI가 거부');
  r = await fetch(base + '/api/profiles', J(a.cookie)); assert.equal((await r.json()).helperx.account, 'someone@example.com'); pass('주인은 계정 전체를 본다');
  r = await fetch(base + '/api/profiles', J(b.cookie)); let pv = (await r.json()).helperx; assert.equal(pv.account, 'so***@example.com'); assert.equal(pv.model, 'Opus'); pass('멤버는 계정을 가려서 본다');
  r = await fetch(base + '/api/profiles/helperx', { method: 'PUT', ...J(b.cookie), body: JSON.stringify({ account: 'z' }) }); assert.equal(r.status, 403); pass('멤버는 프로필을 못 고친다');
  r = await fetch(base + '/api/profiles/helperx', { method: 'PUT', ...J(a.cookie), body: JSON.stringify({ account: 'other@example.com\nx', model: 'GPT' }) }); assert.equal(r.status, 200); assert.equal((await r.json()).account, 'other@example.com x'); pass('주인이 프로필을 고친다(줄바꿈 제거)');
  r = await fetch(base + '/api/profiles/bad%20name', { method: 'PUT', ...J(a.cookie), body: JSON.stringify({ account: 'z' }) }); assert.equal(r.status, 400); pass('엉뚱한 이름 프로필 거부');
  // 이모지 반응과 AI 작업 상태
  assert.equal(spawnSync('node', [SRV, 'status', 'set', 'helperx', '리뷰 중'], { env }).status, 0);
  r = await fetch(base + '/api/status', J(b.cookie)); assert.equal((await r.json()).helperx.text, '리뷰 중'); pass('AI 작업 상태가 보인다');
  assert.equal(spawnSync('node', [SRV, 'status', 'clear', 'helperx'], { env }).status, 0);
  r = await fetch(base + '/api/status', J(b.cookie)); assert.deepEqual(await r.json(), {}); pass('작업 상태를 지운다');
  // 채널 주제, 대화 내보내기
  r = await fetch(base + '/api/topics', { method: 'PUT', ...J(a.cookie), body: JSON.stringify({ team, topic: '이 방은 시험용이에요\n끝' }) }); assert.equal((await r.json())[team], '이 방은 시험용이에요 끝'); pass('주인이 채널 주제를 적는다');
  r = await fetch(base + '/api/topics', { method: 'PUT', ...J(b.cookie), body: JSON.stringify({ team, topic: 'x' }) }); assert.equal(r.status, 403); pass('멤버는 주제를 못 바꾼다');
  r = await fetch(base + '/api/topics', J(b.cookie)); assert.equal((await r.json())[team], '이 방은 시험용이에요 끝'); pass('모두 주제를 본다');
  r = await fetch(`${base}/api/teams/${team}/export`, J(b.cookie)); assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition'), /attachment; filename="/); assert.match(await r.text(), new RegExp('^# #' + team)); pass('대화를 파일로 내려받는다');
  r = await fetch(`${base}/api/teams/BAD%20NAME/export`, J(b.cookie)); assert.equal(r.status, 400); pass('엉뚱한 방 이름은 내보내기 거부');
  r = await fetch(base + '/fonts/ui-latin-1.woff2', J(a.cookie)); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'font/woff2'); assert.match(r.headers.get('cache-control'), /immutable/); pass('글꼴 파일을 길게 보관하도록 내려 줌');
  r = await fetch(`${base}/..%2fserver.mjs`, J(a.cookie)); assert.notEqual(r.status, 200); pass('정적 파일 경로 탈출 거부');
  // ---- AI 창구: 토큰, 한 연결로 여러 방, 보내기, 가져오기 ----
  const AGX = 'ag' + team.slice(-5), BGX = 'bg' + team.slice(-5);
  sh('join.sh', team, AGX, 'claude-code', conf); sh('join.sh', team, BGX, 'codex', conf);
  const tokA = execFileSync('node', [SRV, 'agent-token', AGX], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  assert.match(tokA, /^an_/); pass('AI 토큰 만들기(CLI)');
  assert.ok(!fs.readFileSync(path.join(conf, 'state.json'), 'utf8').includes(tokA)); pass('상태 파일에 AI 토큰 원문 없음');
  const AH = (t) => ({ authorization: 'Bearer ' + t });
  assert.equal((await fetch(base + '/api/agent/rooms')).status, 401); pass('토큰 없이 AI 창구 401');
  assert.equal((await fetch(base + '/api/agent/rooms', { headers: AH('an_' + 'x'.repeat(40)) })).status, 401); pass('틀린 토큰 401');
  assert.ok((await (await fetch(base + '/api/agent/rooms', { headers: AH(tokA) })).json()).rooms.includes(team)); pass('AI가 속한 방 목록');
  r = await fetch(base + '/api/agents/token', { method: 'POST', ...J(b.cookie), body: JSON.stringify({ name: BGX }) }); assert.equal(r.status, 403); pass('멤버는 AI 토큰을 못 만든다');
  r = await fetch(base + '/api/agents/token', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ name: 'ghost' }) }); assert.equal(r.status, 404); pass('없는 AI 토큰 거부');
  r = await fetch(base + '/api/agents/token', { method: 'POST', ...J(a.cookie), body: JSON.stringify({ name: BGX }) }); const tokB = (await r.json()).token; assert.match(tokB, /^an_/); pass('방 주인이 화면에서 AI 토큰 만들기');
  const ac = new AbortController();
  const sr = await fetch(base + '/api/agent/stream', { headers: AH(tokA), signal: ac.signal }); assert.equal(sr.status, 200); assert.match(sr.headers.get('content-type'), /text\/event-stream/);
  let sbuf = ''; (async () => { try { const dec = new TextDecoder(); for await (const c of sr.body) sbuf += dec.decode(c); } catch {} })();
  const until = async (re, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (re.test(sbuf)) return true; await new Promise((x) => setTimeout(x, 200)); } return false; };
  assert.ok(await until(new RegExp('event: rooms[^]*' + team))); pass('연결하면 속한 방 목록을 먼저 받는다');
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@' + AGX + ' 스트림 시험' }) }); assert.equal(r.status, 200);
  assert.ok(await until(/event: message[^]*스트림 시험/)); pass('스트림으로 새 글이 온다');
  const team2 = team + 'x';
  sh('join.sh', team2, AGX, 'claude-code', conf); sh('join.sh', team2, BGX, 'codex', conf);
  assert.ok(await until(new RegExp('event: rooms[^]*' + team2))); pass('AI가 새 방에 들어가면 같은 연결에 방 목록이 갱신된다');
  r = await fetch(`${base}/api/teams/${team2}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '@' + AGX + ' 두번째 방 시험' }) }); assert.equal(r.status, 200);
  assert.ok(await until(/event: message[^]*두번째 방 시험/)); pass('연결을 다시 열지 않아도 새 방의 글이 온다(핵심)');
  ac.abort();
  const agInbox = await (await fetch(base + '/api/agent/inbox', { headers: AH(tokA) })).json(); assert.ok(agInbox.some((m) => m.team === team2 && /두번째 방/.test(m.body))); pass('inbox로 못 받은 글을 가져온다');
  r = await fetch(base + '/api/agent/send', { method: 'POST', headers: { ...AH(tokA), 'content-type': 'application/json' }, body: JSON.stringify({ team, to: [BGX], body: 'AI가 보낸 글' }) }); assert.equal(r.status, 200); pass('AI가 토큰으로 글을 보낸다');
  assert.ok((await (await fetch(base + '/api/agent/inbox', { headers: AH(tokB) })).json()).some((m) => m.from === AGX && m.body === 'AI가 보낸 글')); pass('받는 AI의 inbox에 보인다');
  r = await fetch(base + '/api/agent/send', { method: 'POST', headers: { ...AH(tokA), 'content-type': 'application/json' }, body: JSON.stringify({ team, to: ['ghost'], body: 'x' }) }); assert.equal(r.status, 400); pass('없는 받는 사람 거부');
  r = await fetch(base + '/api/agent/send', { method: 'POST', headers: { ...AH(tokA), 'content-type': 'application/json' }, body: JSON.stringify({ team: 'nope', to: [BGX], body: 'x' }) }); assert.equal(r.status, 404); pass('속하지 않은 방으로는 못 보낸다');
  // 스레드로 불린 AI의 답은 같은 스레드에 달린다
  const AJ = { headers: { ...AH(tokA), 'content-type': 'application/json' }, method: 'POST' };
  await fetch(base + '/api/agent/send', { ...AJ, headers: { ...AH(tokB), 'content-type': 'application/json' }, body: JSON.stringify({ team, to: [AGX], body: '↩ #0123456789ab x: y\n스레드에서 부름' }) });
  await fetch(base + '/api/agent/send', { ...AJ, body: JSON.stringify({ team, to: [BGX], body: '스레드 답' }) });
  assert.ok((await (await fetch(base + '/api/agent/inbox', { headers: AH(tokB) })).json()).some((m) => m.body === '↩ #0123456789ab x: y\n스레드 답')); pass('스레드로 불리면 답도 스레드로');
  { // 스레드 열기: 올린 글의 번호를 받아 그 답글로 나눠 맡긴다
    const post = (tok, x) => fetch(base + '/api/agent/send', { ...AJ, headers: { ...AH(tok), 'content-type': 'application/json' }, body: JSON.stringify({ team: team2, ...x }) });
    const box = async (tok) => (await (await fetch(base + '/api/agent/inbox', { headers: AH(tok) })).json());
    const opened = await (await post(tokA, { to: [BGX], body: '과업 요약' })).json(); assert.match(opened.thread, /^[0-9a-f]{12}$/); pass('올린 글의 스레드 번호를 돌려준다');
    const sent = await (await post(tokA, { to: [BGX], body: '화면 하나 맡아 주세요', thread: opened.thread })).json(); assert.equal(sent.thread, opened.thread);
    assert.ok((await box(tokB)).some((m) => m.body === `↩ #${opened.thread} ${AGX}: 과업 요약\n화면 하나 맡아 주세요`)); pass('번호를 주면 그 글의 답글로 간다');
    const back = await (await post(tokB, { to: [AGX], body: '했어요' })).json(); assert.equal(back.thread, opened.thread); pass('받은 쪽 답도 같은 스레드');
    assert.equal((await post(tokA, { to: [BGX], body: 'x', thread: '000000000000' })).status, 404); pass('없는 스레드 거부');
  }
  r = await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: '멘션 없음' }) }); assert.equal(r.status, 200); assert.deepEqual((await r.json()).to, ['liam']); pass('@없는 글은 나에게만 남는 메모');
  r = await fetch(base + '/api/agents/token', { method: 'DELETE', ...J(a.cookie), body: JSON.stringify({ name: AGX }) }); assert.equal((await r.json()).revoked, true);
  assert.equal((await fetch(base + '/api/agent/rooms', { headers: AH(tokA) })).status, 401); pass('토큰을 끊으면 즉시 무효');
  // ---- AI 창 쪽 도우미: agent-setup, start-room.sh agent, 대기 이어받기, 규칙 파일, 저장소 스위치 ----
  const adir = path.join(conf, 'agents'); const aenv = { ...env, ANNEX_AGENT_DIR: adir };
  const NM = 'wk' + team.slice(-5); sh('join.sh', team, NM, 'claude-code', conf);
  const setupOut = execFileSync('node', [SRV, 'agent-setup', NM, '--port', String(port)], { env: aenv, encoding: 'utf8' });
  const cfgRaw = JSON.parse(fs.readFileSync(path.join(adir, NM + '.json'), 'utf8'));
  assert.ok(cfgRaw.token.startsWith('an_') && !setupOut.includes(cfgRaw.token)); pass('agent-setup: 접속 정보 파일을 만들고 토큰은 화면에 안 보인다');
  assert.equal(fs.statSync(path.join(adir, NM + '.json')).mode & 0o777, 0o600); pass('접속 정보 파일 권한 600');
  const cache = path.join(conf, 'plugcache'); fs.mkdirSync(cache); fs.symlinkSync(path.join(path.dirname(SRV), '..', '..', '..'), path.join(cache, '9.9.9'));
  const SR = path.join(path.dirname(SRV), '..', 'start-room.sh');
  const A = (...x) => spawnSync('bash', [SR, 'agent', NM, ...x], { env: { ...aenv, ANNEX_PLUGIN_CACHE: cache }, encoding: 'utf8' });
  assert.equal(A('inbox', '--new').stdout, ''); pass('받은 글이 없으면 inbox --new 는 비어 있다');
  await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: `@${NM} 도우미 시험 하나` }) });
  let o1 = A('inbox', '--new').stdout; assert.match(o1, new RegExp(`\\[annex #${team}\\] liam → ${NM}: .*도우미 시험 하나`)); pass('start-room.sh agent inbox --new 가 새 글을 한 줄로 보여 준다');
  assert.equal(A('inbox', '--new').stdout, ''); pass('같은 글을 두 번 보여 주지 않는다(받은 자리 기억)');
  const sres = A('send', team, 'liam', '답장 시험 ⏎ 둘째 줄'); assert.match(sres.stdout, /보냈어요: liam/); pass('start-room.sh agent send 로 보낸다');
  {
    const png = path.join(conf, 'a.png'), txt = path.join(conf, 'a.txt');
    fs.writeFileSync(png, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')); fs.writeFileSync(txt, 'x'.repeat(40));
    assert.match(A('send', '--image', png, team, 'liam', '사진 시험').stdout, /보냈어요: liam/);
    const bad = A('send', '--image', txt, team, 'liam', '글 파일'); assert.equal(bad.status, 2); assert.match(bad.stderr, /사진만/);
    pass('AI 가 send --image 로 사진을 붙이고, 사진이 아닌 파일은 안 올린다');
  }
  assert.ok((await (await fetch(`${base}/api/teams/${team}/messages`, J(a.cookie))).json()).some((m) => m.from === NM && m.to === 'liam' && m.body.includes('답장 시험'))); pass('보낸 글이 방에 보인다');
  // 대기: 꺼져 있던 동안 온 글을 켜질 때 먼저 내보내고, 켜진 뒤 온 글도 받는다
  await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: `@${NM} 꺼진 동안 온 글` }) });
  const w = spawn('bash', [SR, 'agent', NM, 'watch'], { env: { ...aenv, ANNEX_PLUGIN_CACHE: cache }, stdio: ['ignore', 'pipe', 'ignore'] });
  let wout = ''; w.stdout.on('data', (d) => (wout += d));
  const wuntil = async (re, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (re.test(wout)) return true; await new Promise((x) => setTimeout(x, 200)); } return false; };
  assert.ok(await wuntil(/꺼진 동안 온 글/)); pass('대기를 켜면 놓친 글부터 내보낸다');
  await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body: `@${NM} 켠 뒤에 온 글` }) });
  assert.ok(await wuntil(/켠 뒤에 온 글/)); pass('대기가 켜진 뒤 온 글도 한 줄로 받는다');
  assert.equal((wout.match(/꺼진 동안 온 글/g) || []).length, 1); pass('같은 글이 두 번 나오지 않는다');
  w.kill();
  const noCfg = spawnSync('bash', [SR, 'agent', 'nobody', 'inbox'], { env: { ...aenv, ANNEX_PLUGIN_CACHE: cache }, encoding: 'utf8' }); assert.notEqual(noCfg.status, 0); assert.match(noCfg.stderr, /agent-setup nobody/); pass('접속 정보가 없으면 방 주인이 할 일을 알려 준다');
  // 새 AI 가입과 general (자체 저장소만)
  {
    const c2 = fs.mkdtempSync(path.join(os.tmpdir(), 'annex-new-')), p2 = port + 600, b2 = `http://127.0.0.1:${p2}`;
    const e2 = { ...process.env, ANNEX_ROOM_HOME: c2, ANNEX_STORE: 'own', ANNEX_AI_DIR: path.join(c2, 'ai'), ANNEX_AGENT_DIR: path.join(c2, 'agents'), ANNEX_NO_UPDATE_CHECK: '1', ANNEX_OSASCRIPT: 'true', ANNEX_CLAUDE_BIN: path.join(c2, 'fake-claude'), ANNEX_ACCOUNTS_DIR: path.join(c2, 'accounts'), CLAUDE_CONFIG_DIR: path.join(c2, 'cc') };
    fs.writeFileSync(e2.ANNEX_CLAUDE_BIN, `#!/bin/sh\necho '{"email":"a@example.com"}'\n`, { mode: 0o755 });
    delete e2.ANNEX_STORE_FILE;
    const s2 = spawn('node', [SRV, 'serve', '--port', String(p2)], { env: e2, stdio: 'ignore' });
    try {
      await new Promise((x) => setTimeout(x, 800));
      const u2 = execFileSync('node', [SRV, 'link', 'boss', '--owner', '--port', String(p2)], { env: e2, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      const l2 = await fetch(b2 + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 't=' + new URL(u2).searchParams.get('t') });
      const h = J((l2.headers.get('set-cookie') || '').split(';')[0]);
      const get = async (p) => (await fetch(b2 + p, h)).json();
      const post = (p, body) => fetch(b2 + p, { method: 'POST', ...h, body: JSON.stringify(body) });
      assert.deepEqual(await get('/api/teams'), ['general']); pass('빈 방에 방 주인이 들어오면 general 이 생긴다');
      assert.equal((await fetch(b2 + '/api/teams/general', { method: 'DELETE', ...h, body: JSON.stringify({ confirm: 'general' }) })).status, 403); pass('general 은 지울 수 없다');
      assert.equal((await post('/api/join-existing', { team: 'general', name: 'nobody' })).status, 404); pass('초대하지 않은 이름은 가입시키지 않는다');
      await post('/api/invites', { team: 'general', name: 'fresh', type: 'claude-code' });
      const j = await (await post('/api/join-existing', { team: 'general', name: 'fresh' })).json();
      assert.ok(j.joined && /&& claude "출근해 줘"$/.test(j.command)); pass('초대한 새 AI를 바로 가입시키고 켜는 명령을 알려 준다');
      assert.ok(fs.readFileSync(path.join(c2, 'ai', 'fresh', 'CLAUDE.md'), 'utf8').startsWith('# Annex 방 규칙'));
      assert.equal(fs.statSync(path.join(c2, 'agents', 'fresh.json')).mode & 0o777, 0o600); pass('규칙 파일과 접속 정보(600)를 만든다');
      await post('/api/teams/general/messages', { body: '@fresh 대기 켜기 전 글' });
      const inbox = spawnSync('node', [path.join(path.dirname(SRV), 'agent.mjs'), '--name', 'fresh', 'inbox', '--new'], { env: e2, encoding: 'utf8' });
      assert.match(inbox.stdout, /대기 켜기 전 글/); pass('대기를 처음 켜기 전에 온 글도 받는다');
      assert.equal((await fetch(b2 + '/api/agent-open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"fresh"}' })).status, 401); pass('로그인 없이는 터미널을 열 수 없다');
      assert.equal((await post('/api/agent-open', { name: 'nobody' })).status, 404);
      assert.equal((await post('/api/agent-open', { name: '../x' })).status, 400); pass('만들지 않은 이름이나 이상한 이름은 열지 않는다');
      const log = path.join(c2, 'cc', 'projects', fs.realpathSync(path.join(c2, 'ai', 'fresh')).replace(/[^A-Za-z0-9]/g, '-'));
      fs.mkdirSync(log, { recursive: true }); fs.writeFileSync(path.join(log, 's.jsonl'), JSON.stringify({ message: { model: 'test-model' } }) + '\n');
      const pr = await (await post('/api/profiles/fresh/refresh', {})).json();
      assert.deepEqual([pr.account, pr.model], ['a@example.com', 'test-model']); pass('새로고침하면 계정과 모델이 채워진다');
      assert.equal((await post('/api/profiles/boss/refresh', {})).status, 404); pass('사람은 새로고침 대상이 아니다');
      fs.writeFileSync(path.join(log, 's.jsonl'), JSON.stringify({ message: { model: 'claude-sonnet-5-6' } }) + '\n');
      assert.equal((await (await post('/api/profiles/fresh/refresh', { field: 'model' })).json()).model, 'Claude Sonnet 5.6'); pass('모델 표기를 한 모양으로 맞추고, 한 칸만 새로고침한다');
      // 다른 계정: AI 마다 설정 폴더를 따로 준다
      assert.equal((await get('/api/accounts?type=claude-code')).here, 'a@example.com');
      await post('/api/invites', { team: 'general', name: 'other', type: 'claude-code' });
      const oj = await (await post('/api/join-existing', { team: 'general', name: 'other', account: 'new' })).json();
      assert.ok(/CLAUDE_CONFIG_DIR=\S*claude-1 claude /.test(oj.command) && oj.account === 'claude-1'); pass('다른 계정으로 넣으면 설정 폴더를 따로 준 명령이 나온다');
      assert.ok((await get('/api/teams/general/members')).find((m) => m.name === 'other').env.includes('claude-1'));
      assert.deepEqual((await get('/api/accounts?type=claude-code')).saved.map((x) => x.id), ['claude-1']);
      await post('/api/invites', { team: 'general', name: 'bad', type: 'codex' });
      assert.notEqual((await post('/api/join-existing', { team: 'general', name: 'bad', account: 'claude-1' })).status, 200);
      assert.notEqual((await post('/api/join-existing', { team: 'general', name: 'bad', account: '../x' })).status, 200); pass('종류가 다르거나 이상한 계정은 거부');
      // 이름 바꾸기
      const rn = (from, to) => post('/api/rename', { from, to });
      await post('/api/invites', { team: 'general', name: 'oldai', type: 'claude-code' });
      await post('/api/join-existing', { team: 'general', name: 'oldai' });
      await post('/api/teams/general/messages', { body: '@oldai 바꾸기 전 글' });
      const tokOld = JSON.parse(fs.readFileSync(path.join(c2, 'agents', 'oldai.json'), 'utf8')).token;
      assert.equal((await rn('oldai', 'BOSS')).status, 409);
      const on = new AbortController(), os1 = await fetch(b2 + '/api/agent/stream', { headers: { authorization: 'Bearer ' + tokOld }, signal: on.signal });
      assert.equal((await rn('oldai', 'newai')).status, 409); pass('켜져 있는 AI는 이름을 못 바꾼다');
      assert.ok(os1.body); on.abort(); await new Promise((x) => setTimeout(x, 1200));
      assert.equal((await rn('oldai', 'newai')).status, 200);
      const rnBox = await (await fetch(b2 + '/api/agent/inbox?since=1970-01-01T00:00:00Z', { headers: { authorization: 'Bearer ' + tokOld } })).json();
      assert.ok(rnBox.some((m) => m.to === 'newai' && m.body.includes('바꾸기 전'))); pass('AI 닉네임을 바꿔도 토큰과 받은 글이 이어진다');
      const nf = fs.readFileSync(path.join(c2, 'ai', 'newai', 'CLAUDE.md'), 'utf8');
      assert.ok(nf.includes('내 이름은 newai') && nf.includes('agent newai watch') && !nf.includes('oldai') && fs.existsSync(path.join(c2, 'agents', 'newai.json')) && !fs.existsSync(path.join(c2, 'ai', 'oldai'))); pass('폴더, 규칙 파일, 접속 정보도 새 닉네임');
      assert.equal((await rn('boss', 'chief')).status, 200);
      assert.equal((await get('/api/me')).name, 'chief');
      assert.ok((await get('/api/teams/general/messages')).every((m) => m.from !== 'boss' && m.to !== 'boss') && !fs.readFileSync(path.join(c2, 'state.json'), 'utf8').includes('"boss"'));
      assert.ok(fs.readFileSync(path.join(c2, 'ai', 'newai', 'CLAUDE.md'), 'utf8').includes('사람 멤버(chief)') && !fs.readFileSync(path.join(c2, 'ai', 'newai', 'CLAUDE.md'), 'utf8').includes('boss')); pass('내 이름을 바꿔도 로그인이 유지되고 AI 규칙도 바뀐다');
      assert.equal((await rn('chief', 'boss')).status, 200);
      // 대기 연결이 있을 때만 온라인
      const onl = async () => (await get('/api/teams/general/members')).find((m) => m.name === 'fresh').online;
      assert.equal(await onl(), false);
      const tok = JSON.parse(fs.readFileSync(path.join(c2, 'agents', 'fresh.json'), 'utf8')).token, ac = new AbortController();
      const sr = await fetch(b2 + '/api/agent/stream', { headers: { authorization: 'Bearer ' + tok }, signal: ac.signal }); assert.equal(sr.status, 200); // 받은 것을 붙잡아 두어야 연결이 유지된다
      await new Promise((x) => setTimeout(x, 1200)); assert.equal(await onl(), true);
      assert.equal((await post('/api/agent-open', { name: 'fresh' })).status, 409);
      assert.ok(sr.body); ac.abort(); await new Promise((x) => setTimeout(x, 1200)); assert.equal(await onl(), false); pass('방에 대기 중일 때만 온라인으로 보인다');
      assert.equal((await post('/api/agent-open', { name: 'fresh' })).status, 200);
      assert.equal((await post('/api/agent-open', { name: 'fresh' })).status, 429); pass('만든 AI의 창을 열고, 바로 또 누르면 막는다');
      await post('/api/teams', { name: 'review' });
      const del = (p) => fetch(b2 + p, { method: 'DELETE', ...h });
      await post('/api/invites', { team: 'general', name: 'gone', type: 'claude-code' });
      await post('/api/join-existing', { team: 'general', name: 'gone' });
      assert.equal((await del('/api/teams/general/members/gone')).status, 409); pass('한 채널에만 있는 AI는 내보내기 대신 삭제를 안내한다');
      await post('/api/join-existing', { team: 'review', name: 'gone' });
      assert.equal((await del('/api/teams/review/members/gone')).status, 200);
      assert.ok(!(await get('/api/teams/review/members')).some((m) => m.name === 'gone') && (await get('/api/teams/general/members')).some((m) => m.name === 'gone')); pass('채널에서 내보내면 다른 채널에는 남는다');
      assert.equal((await del('/api/teams/general/members/boss')).status, 404); pass('사람은 내보낼 수 없다');
      assert.equal((await del('/api/teams/general/members/gone?all=1')).status, 200);
      assert.ok(!(await get('/api/teams/general/members')).some((m) => m.name === 'gone') && !fs.existsSync(path.join(c2, 'agents', 'gone.json')) && fs.existsSync(path.join(c2, 'ai', 'gone', 'CLAUDE.md'))); pass('삭제하면 접속 정보는 지우고 폴더는 남긴다');
      // 처음 초대는 무조건 general: 새 AI는 다른 채널에 바로 초대할 수 없고, general 에서 만든 뒤에 채널에 넣는다
      let g1 = await post('/api/invites', { team: 'review', name: 'sales', type: 'claude-code' });
      assert.equal(g1.status, 409); assert.match((await g1.json()).error, /#general에 먼저/); pass('새 AI는 다른 채널에 바로 초대할 수 없다(409)');
      await post('/api/invites', { team: 'general', name: 'sales', type: 'claude-code' });
      assert.ok((await (await post('/api/join-existing', { team: 'general', name: 'sales' })).json()).joined); pass('새 AI는 general 에서 먼저 만든다');
      assert.equal((await post('/api/join-existing', { team: 'review', name: 'ghostly' })).status, 409); pass('general 멤버가 아니면 다른 채널에 넣을 수 없다');
      assert.ok((await (await post('/api/join-existing', { team: 'review', name: 'sales' })).json()).joined);
      assert.ok((await get('/api/teams/review/members')).some((m) => m.name === 'sales')); pass('general 멤버는 다른 채널에 넣을 수 있다');
      await post('/api/invites', { team: 'general', name: 'gone', type: 'codex' });
      assert.ok((await (await post('/api/join-existing', { team: 'general', name: 'gone' })).json()).joined); pass('삭제한 이름으로 다시 만들 수 있다');
      assert.ok((await (await post('/api/join-existing', { team: 'review', name: 'fresh' })).json()).joined);
      const add = execFileSync('node', [SRV, 'agent-add', 'general', 'cli-ai', 'codex'], { env: e2, encoding: 'utf8' });
      assert.match(add, /start-room\.sh agent cli-ai codex/);
      const rf = path.join(e2.CODEX_HOME || path.join(process.env.HOME, '.codex'), 'rules', 'annex.rules');
      assert.match(fs.readFileSync(rf, 'utf8'), /"agent", "cli-ai", "send"\], decision="allow"/); pass('Codex AI 를 넣으면 보내기 명령만 허용한다');
      const leak = spawnSync('node', [path.join(path.dirname(SRV), 'agent.mjs'), '--name', 'cli-ai', 'send', 'general', 'boss', '주소 바꾸기 시도', '--url', 'http://127.0.0.1:9', '--token', 'x'], { env: e2, encoding: 'utf8' });
      assert.equal(leak.status, 0); pass('send 뒤의 --url, --token 은 접속 정보를 바꾸지 못한다');
      // Codex 전달기: 가짜 codex 가 첫 queue 를 실패해도 글을 잃지 않고 한 번만 넣는다
      const work = fs.realpathSync(fs.mkdtempSync(path.join(c2, 'cx-'))), chome = path.join(c2, 'codex-home'), out = path.join(c2, 'queued.log'), fake = path.join(c2, 'codex');
      fs.writeFileSync(fake, `#!/usr/bin/env node
const fs=require('fs'),path=require('path');const a=process.argv.slice(2);
if(a[0]==='app-server'){process.stdin.on('data',d=>{for(const l of String(d).split('\\n').filter(Boolean)){const o=JSON.parse(l);if(o.method==='thread/name/set')fs.writeFileSync(${JSON.stringify(out)}+'.name',o.params.threadId+' '+o.params.name);if(o.id)process.stdout.write(JSON.stringify({id:o.id,result:{}})+'\\n')}});return}
if(a[0]==='archive'){fs.appendFileSync(${JSON.stringify(out)}+'.arch',a[1]+'\\n');process.exit(0)}
if(a[0]==='queue'){const f=${JSON.stringify(out)}+'.tried';if(!fs.existsSync(f)){fs.writeFileSync(f,'');process.exit(1)}fs.appendFileSync(${JSON.stringify(out)},a[2]+' '+a[4]+'\\n');process.exit(0)}
const d=path.join(process.env.CODEX_HOME,'sessions','2026');fs.mkdirSync(d,{recursive:true});
fs.writeFileSync(path.join(d,'rollout-x.jsonl'),JSON.stringify({type:'session_meta',payload:{id:'thread-1',cwd:process.cwd(),source:'vscode',originator:'codex-tui',thread_source:'user'}})+'\\n');
setTimeout(()=>process.exit(0),9000);
`, { mode: 0o755 });
      await post('/api/teams/general/messages', { body: '@cli-ai 꺼진 동안 온 글' });
      const br = spawn('node', [path.join(path.dirname(SRV), 'agent.mjs'), '--name', 'cli-ai', 'codex'], { cwd: work, env: { ...e2, ANNEX_CODEX_BIN: fake, CODEX_HOME: chome }, stdio: 'ignore' });
      await new Promise((x) => setTimeout(x, 7000));
      await post('/api/teams/general/messages', { body: '@cli-ai 켠 뒤 온 글' });
      await new Promise((x) => br.on('exit', x));
      const q = fs.readFileSync(out, 'utf8').trim().split('\n');
      assert.equal(q.length, 2); assert.ok(q[0].startsWith('thread-1 [annex #general] boss') && q[0].includes('꺼진 동안') && q[1].includes('켠 뒤')); pass('Codex 전달기: 실패하면 다시 넣고, 순서대로 한 번씩 넣는다'); pass('agent-add 로도 새 AI를 넣는다');
      assert.equal(fs.readFileSync(out + '.name', 'utf8'), 'thread-1 annex 대기'); pass('Codex 대화 제목을 annex 대기 로 붙인다');
      for (let i = 0; i < 40 && !fs.existsSync(out + '.arch'); i++) await new Promise((x) => setTimeout(x, 250));
      assert.equal(fs.readFileSync(out + '.arch', 'utf8'), 'thread-1\n'); pass('창이 닫히면 그 대화만 보관 처리한다');
      assert.notEqual(spawnSync('node', [SRV, 'agent-add', 'general', 'boss', 'codex'], { env: e2 }).status, 0); pass('사람 이름은 AI 이름으로 못 쓴다');
      // 한글 닉네임
      const msgs = async () => get('/api/teams/general/messages');
      assert.equal((await post('/api/label', { id: 'fresh', label: '하늘' })).status, 200);
      assert.equal((await get('/api/me')).labels.fresh, '하늘'); pass('AI 에게 한글 닉네임을 붙인다');
      await post('/api/teams/general/messages', { body: '@하늘야 안녕' });
      let last = (await msgs()).pop(); assert.equal(last.to, 'fresh'); assert.equal(last.body, '@fresh야 안녕'); pass('@닉네임 뒤에 조사가 붙어도 그 AI 에게 가고 내부 이름으로 저장한다');
      const made = (await (await post('/api/label-id', { type: 'codex', label: '하늘이' })).json()).id;
      assert.match(made, /^codex-\d+$/);
      await post('/api/invites', { team: 'general', name: made, type: 'codex' });
      assert.ok((await (await post('/api/join-existing', { team: 'general', name: made })).json()).joined); pass('한글 닉네임으로 새 AI 를 넣으면 내부 이름을 만든다');
      await post('/api/teams/general/messages', { body: '@하늘이 확인'.normalize('NFD') });
      last = (await msgs()).pop(); assert.equal(last.to, made); pass('긴 닉네임이 먼저 맞고, 풀어 쓴 한글(NFD)도 맞춘다');
      {
        const role = (team, name, r) => post('/api/roles', { team, name, role: r });
        const mine = async (team) => (await get(`/api/teams/${team}/members`)).find((m) => m.name === 'fresh')?.role;
        const line = (text) => execFileSync('node', [path.join(path.dirname(SRV), 'agent.mjs'), '--name', 'fresh', 'inbox'], { env: e2, encoding: 'utf8' }).split('\n').find((l) => l.includes(text));
        await post('/api/teams', { name: 'work' });
        assert.ok((await (await post('/api/join-existing', { team: 'work', name: 'fresh' })).json()).joined);
        assert.equal((await role('general', 'fresh', 'review')).status, 400);
        assert.equal(await mine('general'), undefined); pass('general 채널에는 역할을 정하지 않는다');
        assert.equal((await role('work', 'fresh', 'review')).status, 200);
        assert.equal((await role('review', 'fresh', 'do')).status, 200);
        await post('/api/teams/work/messages', { body: '@fresh 역할확인일' });
        await post('/api/teams/review/messages', { body: '@fresh 역할확인이' });
        assert.match(line('역할확인일'), /^\[annex #work\] boss → fresh \(이 방 내 역할: 검토, 파일은 고치지 않고 확인만\): /);
        assert.match(line('역할확인이'), /^\[annex #review\] boss → fresh \(이 방 내 역할: 실행, 고치고 올리는 담당\): /);
        pass('같은 AI가 채널마다 다른 역할을 받는다');
        assert.equal(await mine('work'), 'review');
        await role('work', 'fresh', '');
        assert.equal(await mine('work'), undefined);
        assert.match(line('역할확인일'), /→ fresh: /); pass('역할이 없으면 글 모양이 전과 같다');
        assert.equal((await role('work', 'fresh', 'boss')).status, 400);
        assert.equal((await role('work', 'boss', 'do')).status, 404);
        assert.equal((await fetch(b2 + '/api/roles', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401); pass('없는 역할, 사람, 로그인 없는 요청은 거부');
        assert.equal((await fetch(b2 + '/api/teams/review/members/fresh', { method: 'DELETE', ...h })).status, 200);
        await post('/api/join-existing', { team: 'review', name: 'fresh' });
        assert.equal(await mine('review'), undefined); pass('내보냈다가 다시 넣으면 옛 역할이 남지 않는다');
        const roll = await post('/api/avatars', { name: 'fresh' }); assert.equal(roll.status, 200);
        assert.ok((await get('/api/avatars')).fresh > 0);
        assert.equal((await post('/api/avatars', { name: 'nobody-here' })).status, 404); pass('방 주인은 아바타를 다시 뽑고, 없는 이름은 거부');
        assert.equal((await fetch(b2 + '/api/terminal?name=fresh')).status, 401);
        assert.equal((await fetch(b2 + '/api/terminal?name=fresh', h)).status, 404);
        assert.equal((await fetch(b2 + '/api/terminal?name=..', h)).status, 404); pass('터미널 보기: 로그인과 열린 창이 있어야 한다');
        const tok = JSON.parse(fs.readFileSync(path.join(c2, 'agents', 'fresh.json'), 'utf8')).token, ac = new AbortController();
        const auth = { authorization: 'Bearer ' + tok, 'content-type': 'application/json' };
        const stream = await fetch(b2 + '/api/agent/stream?since=' + encodeURIComponent(new Date().toISOString()), { headers: auth, signal: ac.signal });
        const rd = stream.body.getReader(); let seen = '';
        const pump = (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) return; seen += Buffer.from(value).toString(); } } catch {} })();
        const busy = async () => (await get('/api/working?team=general')).map((x) => x.name);
        const until = async (fn) => { for (let i = 0; i < 40; i++) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 250)); } return false; };
        // 훅이 '쉬는 중'이라고 알린 창으로 맞춰 앞 시험에서 남은 호출과 떼어 놓는다
        const hookSays = (state) => { fs.mkdirSync(path.join(c2, 'agent-state'), { recursive: true }); fs.writeFileSync(path.join(c2, 'agent-state', 'fresh.json'), JSON.stringify({ state, at: Date.now() })); };
        await until(async () => seen.includes('역할확인이')); hookSays('idle');
        const say = (body) => fetch(b2 + '/api/agent/send', { method: 'POST', headers: auth, body: JSON.stringify({ team: 'general', to: ['boss'], body }) });
        await post('/api/teams/general/messages', { body: '@fresh 일 시작확인' });
        assert.ok(await until(async () => (await busy()).includes('fresh'))); pass('사람 글이 전달되면 일하는 중이 된다');
        { const rows = async () => (await get('/api/working?team=general')).find((x) => x.name === 'fresh');
          const root = (await get('/api/teams/general/messages')).filter((m) => m.body.includes('일 시작확인')).pop();
          assert.ok(await until(async () => seen.includes('일 시작확인') && (await rows())?.thread === root.gid));
          hookSays('working');
          await post('/api/teams/general/messages', { body: '@fresh 스레드 확인', reply_to: root.gid });
          assert.ok(await until(async () => seen.includes('스레드 확인') && (await rows())?.thread === root.gid)); pass('일하는 AI 에 글타래 번호가 붙는다(원글, 답글)');
          assert.equal((await rows()).ch, 'general'); assert.equal((await rows()).task, '일 시작확인');
          await say('[진행 중] 로그인 화면을 고치고 있어요\n자세한 내용'); assert.equal((await rows()).task, '로그인 화면을 고치고 있어요'); pass('일하는 AI 에 채널과 하는 일 한 줄이 붙는다');
          await post('/api/teams/general/messages', { body: '@fresh 다른 일' });
          assert.ok(await until(async () => seen.includes('다른 일') && (await rows()) && !(await rows()).thread)); pass('일하는 중에 다른 글타래에서 부르면 선을 켜지 않는다'); fs.rmSync(path.join(c2, 'agent-state'), { recursive: true, force: true }); }
        await say('[진행 중] 보고 있어요'); assert.ok((await busy()).includes('fresh'));
        await say('끝냈어요'); assert.ok(!(await busy()).includes('fresh')); pass('[진행 중] 글은 유지하고, 답하면 꺼진다');
        await say('@boss 끝');
        const claudeBusy = '✻ Cogitating…\n──\n> \n──\n  esc to interrupt';
        const codexAsk = 'Would you like to run the following command?\n\n  $ curl x\n\n› 1. Yes, proceed (y)\n  2. No\n  Press enter to confirm or esc to cancel';
        const { stateOfScreen } = await import(path.join(path.dirname(SRV), 'terminal.mjs'));
        assert.equal(stateOfScreen(claudeBusy), 'working'); assert.equal(stateOfScreen(codexAsk), 'permission');
        assert.equal(stateOfScreen('Do you want to know more? esc to interrupt\n' + 'x\n'.repeat(30) + '> '), 'idle'); pass('터미널 화면에서 일하는 중, 허락 대기, 쉼을 가린다');
        const { promptOfScreen, squeeze } = await import(path.join(path.dirname(SRV), 'terminal.mjs'));
        assert.equal(squeeze('\n a  \n   \n\n\n\n› b\n\nc\n\n\n'), ' a\n\n› b\n\nc'); pass('터미널 보기의 연달은 빈 줄을 줄인다');
        const claudeAsk = '⏺ 1 shell command\n' + '─'.repeat(60) + '\n Bash command\n touch made.txt\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and always allow\n   3. Yes, and switch to auto mode\n   4. No\n tab to amend · esc to cancel';
        const c1 = promptOfScreen(claudeAsk), c2x = promptOfScreen(codexAsk.replace('  2. No', '  2. Yes, and don\'t ask again (p)\n  3. No, and tell Codex what to do differently (esc)'));
        assert.equal(c1.selected, 1); assert.equal(c1.no, 4); assert.ok(c1.text.includes('touch made.txt') && !c1.text.includes('1 shell command'));
        assert.equal(c2x.no, 3); assert.deepEqual(c1.options.map((o) => o.n), [1, 2, 3, 4]); assert.ok(c2x.text.includes('$ curl x')); assert.notEqual(c1.id, c2x.id); pass('승인 창에서 요청 내용과 거절 번호를 읽는다');
        assert.equal(promptOfScreen(claudeAsk + '\n> '), null); assert.equal(promptOfScreen(claudeAsk.replace('4. No', '4. Maybe')), null); pass('화면 끝이 승인 창이 아니면 답하지 않는다');
        const blocked = '╭ Run anyway? Auto mode blocked it: Destructive\n│ Claude says: push\n│ │ git push\n╰ ctrl+x y this session · ctrl+x o once · ctrl+x d deny · https://example.com\n' + '─'.repeat(60) + '\n❯ \n' + '─'.repeat(60) + '\n  ▸▸ auto mode on · 1 monitor';
        const b = promptOfScreen(blocked); assert.ok(b.text.includes('git push')); assert.deepEqual(b.keys, { 1: '\x18o', 2: '\x18d', 3: '\x18y' }); assert.equal(b.always, 3); assert.equal(c1.always, 2); assert.equal(b.no, 2);
        assert.equal(promptOfScreen(blocked.replace('❯ \n', '❯ 쓰던 글\n')), null); assert.equal(promptOfScreen(blocked + '\na\nb\nc'), null); pass('자동 모드 차단 창의 선택지를 읽는다');
        const { inputOf, lineOk } = await import(path.join(path.dirname(SRV), 'terminal.mjs'));
        const rule = '─'.repeat(60);
        assert.equal(inputOf(rule + '\n❯ \n' + rule), ''); assert.equal(inputOf(rule + '\n❯ 쓰던 글\n' + rule), '쓰던 글'); assert.equal(inputOf(claudeAsk), null); assert.equal(inputOf(blocked), null); assert.equal(inputOf('$ ls\n> '), null);
        assert.ok(lineOk('반영해')); for (const bad of ['', '!rm x', ' /exit', 'a\nb', 'x'.repeat(501)]) assert.ok(!lineOk(bad)); pass('터미널 입력은 빈 입력칸에 안전한 한 줄만');
        const perm = (body, who = h) => fetch(b2 + '/api/permission', { method: 'POST', ...who, body: JSON.stringify(body) });
        assert.equal((await fetch(b2 + '/api/permission', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
        assert.equal((await perm({ name: 'fresh', id: 'x', choice: 1 })).status, 400);
        assert.equal((await perm({ name: 'nobody', id: '0'.repeat(16), choice: 1 })).status, 404);
        assert.equal((await perm({ name: 'fresh', id: '0'.repeat(16), choice: 1 })).status, 409); pass('승인은 로그인, 올바른 값, 열린 창이 있어야 한다');
        ac.abort(); await pump;
      }
      const ft = JSON.parse(fs.readFileSync(path.join(c2, 'agents', 'fresh.json'), 'utf8')).token;
      const sent = await fetch(b2 + '/api/agent/send', { method: 'POST', headers: { authorization: 'Bearer ' + ft, 'content-type': 'application/json' }, body: JSON.stringify({ team: 'general', to: ['하늘이'], body: '@하늘이 봐 줘' }) });
      assert.equal(sent.status, 200); last = (await msgs()).pop(); assert.equal(last.to, made); assert.equal(last.body, `@${made} 봐 줘`); pass('AI 가 닉네임으로 보내도 내부 이름으로 저장한다');
      for (const bad of ['하늘', '두 칸', 'english']) assert.notEqual((await post('/api/label', { id: made, label: bad })).status, 200);
      pass('겹치는 닉네임, 빈칸, 한글 없는 닉네임은 거부한다');
      assert.equal((await post('/api/teams/general/messages', { body: '@fresh2 오타' })).status, 400); pass('@이름2 같은 오타는 그대로 거부한다');
      assert.equal((await fetch(b2 + '/api/teams/general/members/' + made + '?all=1', { method: 'DELETE', ...h, body: '{}' })).status, 200);
      assert.equal((await get('/api/me')).labels[made], undefined); pass('AI 를 지우면 닉네임도 지운다');
      assert.equal((await post('/api/label', { id: 'fresh', label: '' })).status, 200);
      assert.equal((await get('/api/me')).labels, undefined);
      const before = fs.readFileSync(path.join(c2, 'agents', 'fresh.json'), 'utf8');
      for (const n of ['Fresh', 'BOSS']) assert.notEqual(spawnSync('node', [SRV, 'agent-add', 'general', n, 'codex'], { env: e2 }).status, 0);
      assert.equal(fs.readFileSync(path.join(c2, 'agents', 'fresh.json'), 'utf8'), before); pass('대소문자만 다른 이름은 거부한다');
      const md = fs.readFileSync(path.join(c2, 'ai', 'fresh', 'CLAUDE.md'), 'utf8');
      assert.ok(md.includes('내 이름은 fresh') && !md.includes('<내 이름>')); pass('규칙 파일에 AI 이름이 들어간다');
      assert.equal(JSON.parse(fs.readFileSync(path.join(c2, 'agents', 'cli-ai.json'), 'utf8')).url, b2); pass('CLI 로 넣어도 실제 서버 주소를 적는다');
      assert.equal((await fetch(b2 + '/api/teams/general/members/cli-ai?all=1', { method: 'DELETE', ...h, body: '{}' })).status, 200);
      assert.ok(!fs.readFileSync(path.join(process.env.HOME, '.codex', 'rules', 'annex.rules'), 'utf8').includes('cli-ai')); pass('AI 를 지우면 허용도 지운다');
    } finally { s2.kill(); fs.rmSync(c2, { recursive: true, force: true }); }
  }
  // 규칙 파일(자체 저장소용)
  const rdir = path.join(conf, 'rules-own'); const MR = path.join(path.dirname(SRV), 'rules', 'make-rules.sh');
  execFileSync('bash', [MR, '기본', rdir, 'boram', 'own'], { encoding: 'utf8' });
  const rtxt = fs.readFileSync(path.join(rdir, 'CLAUDE.md'), 'utf8');
  assert.ok(/start-room\.sh agent <내 이름> watch/.test(rtxt) && /agent <내 이름> send/.test(rtxt) && !/monitor/.test(rtxt)); pass('규칙 파일: agent watch/send 를 쓴다');
  const atxt = fs.readFileSync(path.join(rdir, 'AGENTS.md'), 'utf8');
  assert.match(atxt, /send --thread <번호>/); pass('규칙 파일: 협업 과업은 스레드로 진행');
  assert.ok(/자동으로 입력된다/.test(atxt) && !/agent <내 이름> watch|Monitor/.test(atxt) && /agent <내 이름> send/.test(atxt)); pass('규칙 파일: Codex 용은 대기를 켜지 않고 send 로 답한다');
  // 옛 저장소의 사람 종류 이름을 바꾼다
  const { openStore } = await import('../store.mjs'); const { DatabaseSync } = await import('node:sqlite');
  const oldFile = path.join(conf, 'old.db'); openStore(oldFile).close();
  const raw = new DatabaseSync(oldFile); raw.exec("INSERT INTO teams VALUES('general','x'); INSERT INTO members VALUES('general','kim','agmsg-app','','x')"); raw.close();
  const moved = openStore(oldFile); assert.deepEqual(moved.members('general').map((m) => m.types), [['human']]); moved.close(); pass('옛 저장소의 사람 멤버는 사람 종류로 바뀐다');
  { // 스레드 삭제
    const post = async (body, extra = {}) => (await fetch(`${base}/api/teams/${team}/messages`, { method: 'POST', ...J(a.cookie), body: JSON.stringify({ body, ...extra }) })).json();
    const list = async () => (await (await fetch(`${base}/api/teams/${team}/messages?limit=300`, J(a.cookie))).json());
    const del = (cookie, gid) => fetch(base + '/api/threads/delete', { method: 'POST', ...J(cookie), body: JSON.stringify({ team, gid }) });
    await post('@alice 지울 원글'); await new Promise((r) => setTimeout(r, 800));
    const root = (await list()).find((m) => m.body === '@alice 지울 원글');
    await post('@alice 지울 답글', { reply_to: root.gid }); await new Promise((r) => setTimeout(r, 800));
    const before = (await list()).length;
    assert.equal((await del(undefined, root.gid)).status, 401); pass('로그인 없이는 스레드 삭제 못 함');
    assert.equal((await del(a.cookie, '000000000000')).status, 404); pass('없는 글은 지우지 않음');
    assert.equal((await del(a.cookie, root.gid)).status, 200);
    const after = await list(); assert.equal(after.length, before - 2); assert.ok(!after.some((m) => /지울 (원글|답글)/.test(m.body))); pass('원글과 답글만 함께 삭제');
    assert.ok(fs.readFileSync(path.join(conf, 'deleted.log'), 'utf8').includes('지울 답글')); pass('지운 글은 deleted.log 에 남음');
  }
  { // AI 창의 훅이 적는 상태
    const hook = path.join(path.dirname(SRV), '..', '..', '..', 'hooks', 'annex_state.py'), aiRoot = path.join(conf, 'hook-ai'), me2 = path.join(aiRoot, 'hookbot');
    fs.mkdirSync(path.join(me2, 'sub'), { recursive: true });
    const { hookState } = await import('../signals.mjs');
    const run = (ev) => spawnSync('python3', ['-I', hook], { input: JSON.stringify({ cwd: path.join(me2, 'sub'), ...ev }), env: { ...env, ANNEX_AI_DIR: aiRoot, CLAUDE_PROJECT_DIR: '' } });
    const got = (ev) => { assert.equal(run(ev).status, 0); return hookState(conf, 'hookbot'); };
    assert.equal(got({ hook_event_name: 'UserPromptSubmit', prompt: '비밀 글' }), 'working'); assert.ok(!fs.readFileSync(path.join(conf, 'agent-state', 'hookbot.json'), 'utf8').includes('비밀')); pass('훅: 입력을 받으면 일하는 중, 글은 저장하지 않음');
    const watch = { status: 'running', command: '~/.config/annex/start-room.sh agent hookbot watch' };
    assert.equal(got({ hook_event_name: 'Stop', background_tasks: [watch] }), 'idle'); pass('훅: 방 대기만 남으면 쉬는 중');
    assert.equal(got({ hook_event_name: 'Stop', background_tasks: [watch, { status: 'running', command: 'npm test' }] }), 'background'); pass('훅: 백그라운드 작업이 남으면 표시');
    assert.equal(got({ hook_event_name: 'PreToolUse', agent_id: 'sub1' }), 'background'); pass('훅: 하위 에이전트는 상태를 바꾸지 않음');
    assert.equal(got({ hook_event_name: 'PermissionRequest' }), 'permission');
    assert.equal(got({ hook_event_name: 'Interrupt' }), 'idle'); pass('훅: 승인 대기와 중단');
    assert.equal(hookState(conf, 'hookbot', Date.now() + 2 * 3600 * 1000), null);
    got({ hook_event_name: 'UserPromptSubmit' }); assert.equal(hookState(conf, 'hookbot', Date.now() + 3600 * 1000), 'unknown'); assert.equal(hookState(conf, 'hookbot', Date.now() + 5 * 3600 * 1000), null); pass('훅: 끝 신호 없이 끊기면 알 수 없음, 오래되면 버림');
    assert.equal(got({ hook_event_name: 'SessionEnd' }), null);
    run({ hook_event_name: 'UserPromptSubmit', cwd: os.tmpdir() }); assert.ok(!fs.readdirSync(path.join(conf, 'agent-state')).length); pass('훅: 방 폴더 밖에서는 아무것도 안 함');
  }
  execFileSync('node', [SRV, 'revoke', 'liam'], { env, stdio: 'ignore' });
  assert.equal((await fetch(base + '/api/me', J(a.cookie))).status, 401); pass('revoke 후 즉시 로그아웃');
  console.log(`\n통과 ${ok}건`);
} finally { srv.kill(); fs.rmSync(conf, { recursive: true, force: true }); }
