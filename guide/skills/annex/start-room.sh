#!/bin/bash
# Annex 방 서버를 켠다. 플러그인이 업데이트되어도 같은 명령으로 최신 방 코드를 찾아 켠다.
# 사용법:
#   start-room.sh                  이 컴퓨터에서만 열기
#   start-room.sh --tailscale      Tailscale 주소로 열기 (아이폰 등 내 기기에서 접속)
#   start-room.sh --https          Tailscale https 주소로 열기 (앱처럼 설치하려면 이쪽)
#   start-room.sh link <이름> --owner | pbcopy   로그인 링크 만들기 (화면에 안 보이게)
#   start-room.sh revoke <이름>    그 이름의 로그인 끊기
#   start-room.sh restart [--tailscale|--https]   켜져 있는 방 서버를 끄고 최신 코드로 다시 켜기
#   start-room.sh update [--tailscale|--https]    플러그인을 최신으로 받고 이 파일도 새로 고친 뒤 서버를 다시 켜기
set -euo pipefail
BASE="${ANNEX_PLUGIN_CACHE:-$HOME/.claude/plugins/cache/annex/annex}"
if [ "${1:-}" = "update" ]; then
  shift
  command -v claude >/dev/null 2>&1 || { echo "claude 명령을 찾지 못했습니다. Claude Code가 설치되어 있어야 합니다." >&2; exit 1; }
  echo "플러그인을 최신으로 받습니다..." >&2
  claude plugin marketplace update annex >&2
  claude plugin update annex@annex >&2 || echo "(이미 최신이면 위 안내가 나올 수 있습니다)" >&2
  # 이 도우미 파일도 최신으로 바꾼다(새 파일을 만든 뒤 바꿔 끼우므로 실행 중에도 안전하다)
  NEWER=$(ls -d "$BASE"/*/skills/annex/start-room.sh 2>/dev/null | sort -V | tail -1 || true)
  SELF="$HOME/.config/annex/start-room.sh"
  if [ -n "$NEWER" ] && [ -f "$SELF" ] && ! cmp -s "$NEWER" "$SELF"; then
    cp "$NEWER" "$SELF.new" && chmod +x "$SELF.new" && mv "$SELF.new" "$SELF" && echo "start-room.sh도 새로 고쳤습니다." >&2
  fi
  set -- restart "$@"
fi
SRV=$(ls -d "$BASE"/*/skills/annex/room/server.mjs 2>/dev/null | sort -V | tail -1 || true)
[ -n "$SRV" ] || { echo "Annex 방 코드를 찾지 못했습니다. Annex 플러그인이 설치되어 있는지 확인하세요." >&2; exit 1; }
case "${1:-}" in
  link|revoke|sessions) exec node "$SRV" "$@" ;;
esac
PIDFILE="${ANNEX_PID_FILE:-$HOME/.config/annex/room.pid}"
if [ "${1:-}" = "restart" ]; then
  shift
  # 이 스크립트가 켠 서버만 끈다(pid 파일에 적힌 번호이고 server.mjs 인 경우만)
  OLD=$(cat "$PIDFILE" 2>/dev/null || true)
  if [ -n "$OLD" ] && ps -p "$OLD" -o args= 2>/dev/null | grep -q "server.mjs"; then
    kill "$OLD" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$OLD" 2>/dev/null || break; sleep 0.5; done
    echo "켜져 있던 방 서버를 껐습니다." >&2
  else
    echo "켜져 있는 방 서버를 찾지 못했습니다. 새로 켭니다." >&2
  fi
fi
ARGS=(serve)
find_ts() {
  TS=""
  for t in tailscale /Applications/Tailscale.app/Contents/MacOS/Tailscale; do
    if command -v "$t" >/dev/null 2>&1 || [ -x "$t" ]; then TS="$t"; break; fi
  done
  [ -n "$TS" ] || { echo "Tailscale을 찾지 못했습니다. 앱을 설치하고 로그인하세요." >&2; exit 1; }
}
if [ "${1:-}" = "--https" ]; then
  # 앱처럼 설치하려면 https 주소가 필요하다. Tailscale serve가 내 기기들 안에서만 https로 이어 준다(인터넷 공개 아님)
  find_ts
  DNS=$("$TS" status --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).Self.DNSName.replace(/\.$/,""))}catch{}})' || true)
  [ -n "$DNS" ] || { echo "Tailscale 기기 이름(MagicDNS)을 읽지 못했습니다. Tailscale 관리 화면에서 MagicDNS와 HTTPS 인증서를 켰는지 확인하세요." >&2; exit 1; }
  "$TS" serve --bg --https=443 http://127.0.0.1:8800 >&2 || { echo "tailscale serve를 켜지 못했습니다. 위 안내를 확인하세요(HTTPS 인증서를 켜야 합니다)." >&2; exit 1; }
  echo "https 주소: https://$DNS  (끄려면: $TS serve --https=443 off)" >&2
  ARGS+=(--host 127.0.0.1 --url "https://$DNS")
elif [ "${1:-}" = "--tailscale" ]; then
  find_ts
  IP=$("$TS" ip -4 2>/dev/null | head -1 || true)
  [ -n "$IP" ] || { echo "Tailscale 주소를 읽지 못했습니다. Tailscale 앱이 켜져 있고 로그인되어 있는지 확인하세요." >&2; exit 1; }
  ARGS+=(--host "$IP" --url "http://$IP:8800")
fi
echo "방 코드: $SRV" >&2
mkdir -p "$(dirname "$PIDFILE")"; echo $$ > "$PIDFILE"
export ANNEX_LAUNCHER="~/.config/annex/start-room.sh"
exec node "$SRV" "${ARGS[@]}"
