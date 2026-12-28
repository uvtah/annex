// Codex AI 가 방에 답장할 때마다 승인을 묻지 않게, 그 AI의 "보내기" 명령 하나만 허용해 둔다.
// 저장 위치는 그 AI가 쓰는 Codex 설정 폴더의 rules/annex.rules. 받기, 켜기 같은 다른 명령은 허용하지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const fileOf = (codexHome) => path.join(codexHome || process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'rules', 'annex.rules');
const lineOf = (name) => `prefix_rule(pattern=[[${JSON.stringify(path.join(os.homedir(), '.config', 'annex', 'start-room.sh'))}, "~/.config/annex/start-room.sh"], "agent", "${name}", "send"], decision="allow")`;

function rewrite(codexHome, name, add) {
  if (!NAME_RE.test(name)) return false;
  const file = fileOf(codexHome);
  let old = ''; try { old = fs.readFileSync(file, 'utf8'); } catch { if (!add) return false; }
  const keep = old.split('\n').filter((l) => l && !l.includes(`"agent", "${name}", "send"]`));
  if (add) keep.push(lineOf(name));
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, keep.join('\n') + (keep.length ? '\n' : ''), { mode: 0o600 });
  return true;
}
export const allowSend = (name, codexHome) => rewrite(codexHome, name, true);
export const dropSend = (name, codexHome) => rewrite(codexHome, name, false);
