#!/bin/bash
# Annex 방 서버를 켠다. 플러그인이 업데이트되어도 같은 명령으로 최신 방 코드를 찾아 켠다.
# 사용법:
#   start-room.sh                  이 컴퓨터에서만 열기
#   start-room.sh --tailscale      Tailscale 주소로 열기 (아이폰 등 내 기기에서 접속)
#   start-room.sh link <이름> --owner | pbcopy   로그인 링크 만들기 (화면에 안 보이게)
#   start-room.sh revoke <이름>    그 이름의 로그인 끊기
set -euo pipefail
BASE="${ANNEX_PLUGIN_CACHE:-$HOME/.claude/plugins/cache/annex/annex}"
SRV=$(ls -d "$BASE"/*/skills/annex/room/server.mjs 2>/dev/null | sort -V | tail -1 || true)
[ -n "$SRV" ] || { echo "Annex 방 코드를 찾지 못했습니다. Annex 플러그인이 설치되어 있는지 확인하세요." >&2; exit 1; }
case "${1:-}" in
  link|revoke|sessions) exec node "$SRV" "$@" ;;
esac
ARGS=(serve)
if [ "${1:-}" = "--tailscale" ]; then
  TS=""
  for t in tailscale /Applications/Tailscale.app/Contents/MacOS/Tailscale; do
    if command -v "$t" >/dev/null 2>&1 || [ -x "$t" ]; then TS="$t"; break; fi
  done
  [ -n "$TS" ] || { echo "Tailscale을 찾지 못했습니다. 앱을 설치하고 로그인하세요." >&2; exit 1; }
  IP=$("$TS" ip -4 2>/dev/null | head -1 || true)
  [ -n "$IP" ] || { echo "Tailscale 주소를 읽지 못했습니다. Tailscale 앱이 켜져 있고 로그인되어 있는지 확인하세요." >&2; exit 1; }
  ARGS+=(--host "$IP" --url "http://$IP:8800")
fi
echo "방 코드: $SRV" >&2
export ANNEX_LAUNCHER="~/.config/annex/start-room.sh"
exec node "$SRV" "${ARGS[@]}"
