// Annex 자체 저장소: 방, 멤버, 글을 한 개의 sqlite 파일(node:sqlite, Node 22 내장)에 둔다. agmsg 없이 방이 돈다.
// 서버는 ANNEX_STORE=own 일 때만 이 저장소를 쓴다(기본은 agmsg). 표는 작게: teams, members, messages.
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const TYPES = new Set(['claude-code', 'codex', 'copilot', 'opencode', 'agmsg-app']);
const fail = (msg) => Object.assign(new Error(msg), { se: msg });

// 시각순으로 정렬되는 UUID(v7 모양). 끝 12자리가 무작위라 화면의 묶음 번호(gid)로 쓰기 좋다.
function newId() {
  const t = Date.now().toString(16).padStart(12, '0'), r = crypto.randomBytes(10).toString('hex');
  return `${t.slice(0, 8)}-${t.slice(8)}-7${r.slice(0, 3)}-${'89ab'[parseInt(r[3], 16) % 4]}${r.slice(4, 7)}-${r.slice(7, 19)}`;
}
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

export function openStore(file) {
  const origEmit = process.emitWarning;
  process.emitWarning = (w, ...a) => (String(w).includes('SQLite') ? undefined : origEmit.call(process, w, ...a)); // 실험 기능 경고만 숨긴다
  const { DatabaseSync } = require('node:sqlite');
  process.emitWarning = origEmit;
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS teams (name TEXT PRIMARY KEY, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS members (team TEXT NOT NULL REFERENCES teams(name) ON DELETE CASCADE, name TEXT NOT NULL, type TEXT NOT NULL, project TEXT NOT NULL DEFAULT '', joined_at TEXT NOT NULL, PRIMARY KEY (team, name, type, project));
    CREATE TABLE IF NOT EXISTS messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, team TEXT NOT NULL REFERENCES teams(name) ON DELETE CASCADE, from_agent TEXT NOT NULL, to_agent TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_msg_team ON messages(team, seq);
    CREATE INDEX IF NOT EXISTS idx_msg_to ON messages(to_agent, seq);`);
  if (file !== ':memory:') try { fs.chmodSync(file, 0o600); } catch {}
  const q = (sql) => db.prepare(sql);
  const s = {
    teams: q('SELECT name FROM teams ORDER BY name'),
    hasTeam: q('SELECT 1 FROM teams WHERE name=?'),
    addTeam: q('INSERT OR IGNORE INTO teams(name,created_at) VALUES(?,?)'),
    members: q('SELECT name,type,project FROM members WHERE team=? ORDER BY name, type'),
    addMember: q('INSERT OR IGNORE INTO members(team,name,type,project,joined_at) VALUES(?,?,?,?,?)'),
    isMember: q('SELECT 1 FROM members WHERE team=? AND name=?'),
    addMsg: q('INSERT INTO messages(id,team,from_agent,to_agent,body,at) VALUES(?,?,?,?,?,?)'),
    last: q('SELECT id,team,from_agent,to_agent,body,at FROM (SELECT * FROM messages WHERE team=? ORDER BY seq DESC LIMIT ?) ORDER BY seq'),
    delTeam: q('DELETE FROM teams WHERE name=?'),
    delMember: q("DELETE FROM members WHERE team=? AND name=? AND type<>'agmsg-app'"),
    roomsOf: q('SELECT DISTINCT team FROM members WHERE name=? ORDER BY team'),
    regs: q("SELECT team,type,project FROM members WHERE name=? AND type IN ('claude-code','codex') AND project<>'' ORDER BY team"),
    inboxOf: q('SELECT id,team,from_agent,to_agent,body,at FROM messages WHERE to_agent=? AND from_agent<>? AND at>=? ORDER BY at, seq LIMIT ?'),
  };
  const tx = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  const msg = (m) => ({ type: 'message_sent', id: m.id, team: m.team, from: m.from_agent, to: m.to_agent, body: m.body, at: m.at });
  return {
    db,
    teams: () => s.teams.all().map((x) => x.name),
    members: (t) => {
      const by = new Map();
      for (const r of s.members.all(t)) { const m = by.get(r.name) || { name: r.name, types: [], project: r.project }; if (!m.types.includes(r.type)) m.types.push(r.type); if (!m.project) m.project = r.project; by.set(r.name, m); }
      return [...by.values()];
    },
    messages: (t, limit = 100) => s.last.all(t, Math.min(Math.max(limit | 0, 1), 1000)).map(msg),
    join(team, name, type, project = '') {
      if (!NAME_RE.test(team)) throw fail('방 이름이 올바르지 않아요');
      if (!NAME_RE.test(name)) throw fail('이름이 올바르지 않아요');
      if (!TYPES.has(type)) throw fail('알 수 없는 종류: ' + type);
      tx(() => { s.addTeam.run(team, nowIso()); s.addMember.run(team, name, type, String(project), nowIso()); });
    },
    send(team, from, to, body) {
      if (!s.hasTeam.get(team)) throw fail('없는 방이에요');
      if (!s.isMember.get(team, from) || !s.isMember.get(team, to)) throw fail('방 멤버가 아니에요');
      if (typeof body !== 'string' || !body.length || body.length > 20000) throw fail('글이 올바르지 않아요');
      const id = newId(); s.addMsg.run(id, team, from, to, body, nowIso()); return id;
    },
    deleteTeam: (team) => { s.delTeam.run(team); },
    removeMember: (team, name) => { s.delMember.run(team, name); },
    // 이름 바꾸기: 멤버와 글의 보낸 이, 받는 이를 한 번에 옮긴다. 작업 폴더를 함께 옮겼으면 project 도 바꾼다
    rename(from, to, folderFrom = '', folderTo = '') {
      if (!NAME_RE.test(to)) throw fail('이름이 올바르지 않아요');
      tx(() => {
        if (folderFrom) q('UPDATE members SET project=? WHERE name=? AND project=?').run(folderTo, from, folderFrom);
        q('UPDATE members SET name=? WHERE name=?').run(to, from);
        q('UPDATE messages SET from_agent=? WHERE from_agent=?').run(to, from);
        q('UPDATE messages SET to_agent=? WHERE to_agent=?').run(to, from);
      });
    },
    backup(file) { fs.rmSync(file, { force: true }); q('VACUUM INTO ?').run(file); fs.chmodSync(file, 0o600); },
    roomsOf: (name) => s.roomsOf.all(name).map((x) => x.team),
    registrationOf: (name) => { for (const r of s.regs.all(name)) { try { if (path.isAbsolute(r.project) && fs.statSync(r.project).isDirectory()) return { type: r.type, project: r.project, team: r.team }; } catch {} } return null; },
    inbox: (name, since, limit = 200) => s.inboxOf.all(name, name, since, limit).map(msg),
    // agmsg 기록을 한 번 옮겨 담는다(이미 있는 글은 건너뜀). 입력은 api.sh가 내는 JSON 줄들.
    importRows({ teams = [], members = {}, messages = {} }) {
      let n = 0;
      tx(() => {
        for (const t of teams) {
          if (!NAME_RE.test(t)) continue; s.addTeam.run(t, nowIso());
          for (const m of members[t] || []) for (const ty of (m.types?.length ? m.types : ['agmsg-app'])) if (NAME_RE.test(m.name) && TYPES.has(ty)) s.addMember.run(t, m.name, ty, String(m.project || ''), nowIso());
          for (const m of messages[t] || []) { if (db.prepare('SELECT 1 FROM messages WHERE id=?').get(m.id)) continue; s.addMsg.run(m.id, t, m.from, m.to, m.body, m.at); n++; }
        }
      });
      return n;
    },
    close: () => db.close(),
  };
}
