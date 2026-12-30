// 답 없는 부름 다시 알리기의 대상 고르기 시험. 실행: node test/nudge.mjs
import assert from 'node:assert/strict';
import { unanswered, nudgeText } from '../nudge.mjs';

const now = Date.parse('2026-01-01T10:00:00Z'), wait = 15 * 60e3;
const at = (min) => new Date(now - min * 60e3).toISOString();
const msg = (id, from, to, min, body = '해 주세요') => ({ id, from, to, at: at(min), body });
const ids = (msgs, done = new Set()) => unanswered({ msgs, name: 'bot', humans: new Set(['liam']), now, wait, done }).map((m) => m.id);

assert.deepEqual(ids([msg('a', 'liam', 'bot', 20)]), ['a'], '답 없는 사람의 부름');
assert.deepEqual(ids([msg('a', 'liam', 'bot', 10)]), [], '아직 시간이 안 됨');
assert.deepEqual(ids([msg('a', 'other', 'bot', 20)]), [], 'AI 끼리의 부름은 제외');
assert.deepEqual(ids([msg('a', 'liam', 'bot', 20), msg('b', 'bot', 'liam', 18, '했어요')]), [], '답함');
assert.deepEqual(ids([msg('a', 'liam', 'bot', 40), msg('b', 'bot', 'liam', 30, '[진행 중] 볼게요')]), ['a'], '진행 중만 남기고 멈춤');
assert.deepEqual(ids([msg('a', 'liam', 'bot', 40), msg('b', 'bot', 'liam', 5, '[진행 중] 보는 중')]), [], '방금 진행 중');
assert.deepEqual(ids([msg('a', 'liam', 'bot', 20)], new Set(['a'])), [], '한 번만');
assert.deepEqual(ids([msg('a', 'liam', 'bot', 7 * 60)]), [], '오래된 글 제외');
const th = '↩ #0123456789ab liam: 원글\n';
assert.deepEqual(ids([msg('a', 'liam', 'bot', 20, th + '여기'), msg('b', 'bot', 'liam', 18, '딴 얘기')]), ['a'], '다른 곳의 답은 스레드 답이 아님');
assert.deepEqual(ids([msg('a', 'liam', 'bot', 20, th + '여기'), msg('b', 'bot', 'liam', 18, th + '네')]), [], '스레드에 답함');
assert.ok(nudgeText([msg('a', 'liam', 'bot', 20, th + '여기')]).startsWith(th), '스레드 머리말 유지');
console.log('다시 알림 고르기 통과');
