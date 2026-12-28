#!/bin/bash
# annex 준비 점검 (맥 기준)
# 사용법: check.sh
# 읽기만 한다. 설치하거나 바꾸지 않고, 링크와 토큰 같은 비밀값은 출력하지 않는다.

NEXT=""
row() { printf '| %s | %s | %s |\n' "$1" "$2" "$3"; }
# 항목 이름, 통과(0) 또는 실패(1), 통과 문구, 실패 문구, 할 일
item() {
  if [ "$2" = "0" ]; then row "$1" "$3" "-"
  else row "$1" "$4" "$5"; [ -z "$NEXT" ] && NEXT="$1: $5"; fi
}
has() { command -v "$1" >/dev/null 2>&1; }

SCRIPTS="${AGMSG_SCRIPTS:-$HOME/.agents/skills/agmsg/scripts}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOMDIR=""
[ -f "$HERE/room/server.mjs" ] && ROOMDIR="$HERE/room"

# agmsg 없이 쓰는 방(자체 저장소)인지
OWN=0; [ -f "${ANNEX_ROOM_HOME:-$HOME/.config/annex/room}/store-own" ] || [ "${ANNEX_STORE:-}" = "own" ] && OWN=1

echo "| 항목 | 상태 | 다음에 할 일 |"
echo "|---|---|---|"

[ "$(uname)" = "Darwin" ]; item "맥" $? "확인됨" "맥이 아님" "이 점검은 맥 기준입니다. 다른 환경은 직접 확인합니다"

if has node; then
  major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)
  [ "${major:-0}" -ge 22 ]; item "Node 22 이상" $? "확인됨 (v$major)" "v${major:-?}" "Node 22 이상을 설치합니다. 설치는 사용자가 정한 뒤에 합니다"
else
  item "Node 22 이상" 1 "" "없음" "Node 22 이상을 설치합니다. 설치는 사용자가 정한 뒤에 합니다"
fi
if [ "$OWN" = 0 ]; then has sqlite3; item "sqlite3" $? "확인됨" "없음" "sqlite3가 필요합니다. 맥에는 보통 들어 있습니다"; fi
has git; item "git" $? "확인됨" "없음" "git을 설치합니다"

if [ "$OWN" = 1 ]; then row "저장 방식" "자체 저장소 (agmsg 필요 없음)" "-"
elif [ -f "$SCRIPTS/send.sh" ]; then row "저장 방식" "agmsg (전에 쓰던 방식)" "새 방이면 server.mjs store own"
else row "저장 방식" "자체 저장소 (agmsg 필요 없음)" "-"; OWN=1
fi
[ -n "$ROOMDIR" ]; item "Annex 방 코드" $? "확인됨 ($ROOMDIR)" "없음" "Annex 플러그인을 다시 설치합니다(방 코드는 스킬 안에 들어 있습니다)"

TS=""
for t in tailscale /Applications/Tailscale.app/Contents/MacOS/Tailscale; do
  if has "$t" || [ -x "$t" ]; then TS="$t"; break; fi
done
if [ -n "$TS" ]; then
  IP=$("$TS" ip -4 2>/dev/null | head -1)
  [ -n "$IP" ]; item "Tailscale 연결" $? "확인됨 ($IP)" "꺼짐이나 로그인 안 됨" "Tailscale 앱을 열고 같은 계정으로 로그인합니다"
else
  item "Tailscale 연결" 1 "" "없음" "(아이폰 등에서도 쓸 때만) SKILL의 Tailscale 준비를 한 단계씩 합니다"
fi

pgrep -f "room/server.mjs" >/dev/null 2>&1; item "방 서버" $? "돌고 있음" "꺼져 있음" "방 서버를 켭니다"

if [ "$OWN" = 0 ] && [ -f "$SCRIPTS/api.sh" ] && has sqlite3; then
  teams=$(bash "$SCRIPTS/api.sh" get teams 2>/dev/null | wc -l | tr -d ' ')
  [ "${teams:-0}" -gt 0 ]; item "방(팀)" $? "${teams}개" "없음" "AI를 처음 가입시키면 방이 만들어집니다"
fi

if has pmset; then
  mins=$(pmset -g 2>/dev/null | awk '$1=="sleep"{print $2; exit}')
  [ "$mins" = "0" ]; item "컴퓨터 잠자기 방지" $? "안 잠" "${mins:-?}분 뒤 잠" "잠들면 방과 AI가 멈춥니다. 에너지 설정에서 자동 잠자기 방지를 켭니다"
fi

echo
if [ -n "$NEXT" ]; then echo "다음에 할 일 → $NEXT"; else echo "다음에 할 일 → 준비가 끝났습니다. AI를 방에 넣거나 방을 열어 봅니다"; fi
