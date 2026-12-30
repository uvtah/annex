// AI 창의 훅(hooks/annex_state.py)이 적어 둔 상태를 읽는다. 창이 갑자기 꺼진 경우를 위해 오래된 것은 버린다.
import fs from 'node:fs';
import path from 'node:path';

// 일하던 중에 끝났다는 신호 없이 조용해지면 이만큼은 '알 수 없음'으로 둔다(쉬는 중이라고 하지 않는다)
const LOST = 4 * 60 * 60 * 1000;
const TTL = { working: 30 * 60 * 1000, background: 60 * 60 * 1000, permission: 60 * 60 * 1000, idle: 60 * 60 * 1000 };

export function hookState(conf, name, now = Date.now()) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(name)) return null;
  try {
    const { state, at } = JSON.parse(fs.readFileSync(path.join(conf, 'agent-state', name + '.json'), 'utf8'));
    if (!TTL[state]) return null;
    if (now - at < TTL[state]) return state;
    return (state === 'working' || state === 'background') && now - at < LOST ? 'unknown' : null;
  } catch { return null; }
}
