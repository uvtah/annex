#!/bin/bash
# 맥의 터미널에 새 창을 열어 Annex 관련 명령을 실행한다. 임의의 명령은 실행하지 않고 아래 두 가지만 된다.
#   open-window.sh server [--tailscale]        방 서버를 새 창에서 켠다
#   open-window.sh ai <claude|codex> <이름>     ~/ai-room/<이름> 폴더에서 AI를 새 창으로 연다
# 처음에는 맥이 "터미널을 제어하도록 허용할까요?"라고 묻는다. 허용하지 않으면 창이 열리지 않는다.
set -euo pipefail
OSA="${ANNEX_OSASCRIPT:-osascript}"
if [ -z "${ANNEX_OSASCRIPT:-}" ] && [ "$(uname)" != "Darwin" ]; then echo "맥에서만 쓸 수 있습니다." >&2; exit 1; fi
case "${1:-}" in
  server)
    FLAG=""; TITLE="Annex 서버"
    if [ "${2:-}" = "--tailscale" ]; then FLAG=" --tailscale"; elif [ -n "${2:-}" ]; then echo "사용법: open-window.sh server [--tailscale]" >&2; exit 2; fi
    CMD="~/.config/annex/start-room.sh${FLAG}" ;;
  ai)
    KIND="${2:-}"; NAME="${3:-}"
    case "$KIND" in claude|codex) ;; *) echo "AI 종류는 claude 또는 codex입니다." >&2; exit 2 ;; esac
    [[ "$NAME" =~ ^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$ ]] || { echo "이름은 영문, 숫자, -, _ 만 쓸 수 있습니다." >&2; exit 2; }
    DIR="~/ai-room/${NAME}"
    if [ -n "${ANNEX_AI_DIR:-}" ]; then DIR="$(printf '%q' "$ANNEX_AI_DIR/$NAME")"; fi
    [ -d "${ANNEX_AI_DIR:-$HOME/ai-room}/$NAME" ] || { echo "${ANNEX_AI_DIR:-$HOME/ai-room}/$NAME 폴더가 없습니다. 먼저 규칙 파일을 만드세요." >&2; exit 1; }
    CMD="cd ${DIR} && ${KIND}"; TITLE="Annex ${KIND} ${NAME}"
    # agmsg 없이 쓰는 방의 Claude 는 켜자마자 감시기를 켜게 한다
    if [ "$KIND" = claude ] && [ -f "$HOME/.config/annex/room/store-own" ] && [ -f "$HOME/.config/annex/agents/${NAME}.json" ]; then
      CMD="cd ${DIR} && claude \"감시기를 켜 줘\""
    fi
    # agmsg 없이 쓰는 방의 Codex 는 전달기와 함께 켠다
    if [ "$KIND" = codex ] && [ -f "$HOME/.config/annex/room/store-own" ] && [ -f "$HOME/.config/annex/agents/${NAME}.json" ]; then
      CMD="cd ${DIR} && ~/.config/annex/start-room.sh agent ${NAME} codex"
    fi ;;
  *) echo "사용법: open-window.sh server [--tailscale] | ai <claude|codex> <이름>" >&2; exit 2 ;;
esac
echo "새 창을 엽니다: $TITLE" >&2
# exec: 시간이 넘어 이 스크립트를 끄면 osascript 도 같이 꺼지게 한다
exec "$OSA" -e 'on run argv' \
       -e 'tell application "Terminal"' \
       -e 'activate' \
       -e 'set t to do script (item 1 of argv)' \
       -e 'set custom title of t to (item 2 of argv)' \
       -e 'end tell' \
       -e 'end run' "$CMD" "$TITLE"
