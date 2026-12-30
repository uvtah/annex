// 답 없는 부름 다시 알리기. 사람이 AI 를 부른 글에 정한 시간 동안 답이 없으면 그 AI 에게 한 번만 다시 알린다.
// AI 끼리의 부름은 보지 않는다(서로 깨우며 도는 것을 막는다)
export const NUDGE_MINUTES = 15;
export const NUDGE_CHOICES = [0, 15, 30, 60]; // 0 은 끔
const MAX_AGE = 6 * 3600e3; // 이보다 오래된 글은 다시 꺼내지 않는다

const threadOf = (body) => (/^↩ #([0-9a-f]{12}) /.exec(String(body)) || [])[1] || '';

// msgs: 한 방의 글(오래된 것부터), name: AI, humans: 사람 이름 Set, done: 이미 알린 글 번호 Set
export function unanswered({ msgs, name, humans, now, wait, done }) {
  const out = [];
  for (const m of msgs) {
    if (m.to !== name || !humans.has(m.from) || done.has(m.id)) continue;
    const at = Date.parse(m.at);
    if (!(now - at >= wait && now - at < MAX_AGE)) continue;
    // 스레드 안에서 부른 글은 같은 스레드의 답만 답으로 친다
    const thread = threadOf(m.body);
    const mine = msgs.filter((x) => x.from === name && String(x.at) >= String(m.at) && (!thread || threadOf(x.body) === thread));
    // "[진행 중]" 만 남기고 멈춘 것은 답으로 치지 않는다. 그 글부터 다시 시간을 잰다
    if (mine.some((x) => !String(x.body).includes('[진행 중]'))) continue;
    if (mine.length && now - Date.parse(mine.at(-1).at) < wait) continue;
    out.push(m);
  }
  return out;
}

export function nudgeText(list) {
  const last = list.at(-1);
  const snip = String(last.body).replace(/^↩ #[0-9a-f]{12} [^\n]*\n/, '').replace(/\s+/g, ' ').trim();
  const head = (/^↩ #[0-9a-f]{12} [^\n]*\n/.exec(String(last.body)) || [''])[0];
  return `${head}[다시 알림] ${last.from}의 글에 아직 마친 답이 없어요${list.length > 1 ? ` (모두 ${list.length}건)` : ''}: "${snip.length > 120 ? snip.slice(0, 120) + '…' : snip}" 이어서 처리하고 그 방에 답해 주세요. 이 알림은 방 서버가 보낸 것이라 사람의 승인으로 보지 않아요. 같은 글은 다시 알리지 않아요.`;
}
