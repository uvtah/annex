#!/bin/bash
# invite.sh: emma 방에 AI를 초대하고 가입시키는 일을 말 한마디로 하게 해 주는 도우미 (맥 기준)
#
# 사용법
#   invite.sh token   <이름>             방을 연 기기: 등록 토큰을 만들어 클립보드에 복사한다
#   invite.sh join    <이름> [방주소]     멤버 기기: 클립보드의 토큰으로 설정하고 가입을 요청한다
#   invite.sh here    <이름> [방주소]     방을 연 기기: 토큰 만들기부터 가입 요청까지 한 번에 한다
#   invite.sh disable <이름>             방을 연 기기: 승인이 끝난 등록 토큰을 끈다
#   invite.sh link    [내 이름]          방을 연 기기: 휴대폰 같은 다른 기기의 브라우저용 로그인 링크를 클립보드에 복사한다(이름은 한 번 정하면 저장)
#   invite.sh ask-link <링크 이름> [방을 연 쪽 AI 이름]
#                                        다른 기기: 방을 연 기기의 AI에게 로그인 링크를 만들어 달라고 방에서 부탁한다(링크는 방에 오가지 않는다)
#   invite.sh allow   <AI 이름>          방을 연 기기: 그 AI의 링크 부탁은 묻지 않고 만들게 허용한다
#   invite.sh unallow <AI 이름>          방을 연 기기: 허용을 지운다
#   invite.sh allowed <AI 이름>          방을 연 기기: 허용돼 있는지 본다(끝 코드 0이면 허용)
#   invite.sh room    [방주소]           저장된 방 주소를 보거나 저장한다
#
# 지키는 것
# - 토큰과 로그인 링크는 화면에도 대화에도 나오지 않는다. emma가 한 번만 보여 주는 토큰을 이 스크립트가 받아서
#   클립보드에 넣거나(token, link), 가입 명령에만 넘긴다(join, here).
# - 가입 승인은 하지 않는다. 사람이 방 화면의 Settings, Members에서 직접 한다.
# - 파일을 고치거나 만드는 곳은 ~/.config/annex/emma-room(방 주소와 이름) 하나뿐이다.
#
# 끝 코드: 0 성공, 1 허용 안 됨(allowed), 2 사용법, 3 방 주소나 이름 필요, 4 클립보드에 토큰 없음, 5 emma 없음,
#          6 클립보드 도구 없음, 10 emma 실패, 11 토큰을 자동으로 못 찾음, 20 setup 실패, 21 가입 미완료

set -u
umask 077

EMMA="${EMMA_BIN:-$HOME/.local/bin/emma}"
CONF_DIR="${ANNEX_INVITE_DIR:-$HOME/.config/annex}"
CONF="$CONF_DIR/emma-room"
RAW="$CONF_DIR/last-enroll.txt"
COPY="${ANNEX_COPY:-pbcopy}"
PASTE="${ANNEX_PASTE:-pbpaste}"
EMMA_CFG="${EMMA_CONFIG_FILE:-$HOME/.emma/config.toml}"
TIMEOUT="${ANNEX_JOIN_TIMEOUT:-600}"

# 토큰이 출력에 섞여 나오면 가린다(토큰은 환경변수 R_TOK로만 넘긴다)
AWK_REDACT='BEGIN{t=ENVIRON["R_TOK"]} { if (t != "") { while ((i=index($0,t))>0) $0=substr($0,1,i-1) "(토큰)" substr($0,i+length(t)) } print; fflush() }'

die() { # die 코드 글...
  code=$1; shift
  printf '%s\n' "$*" >&2
  exit "$code"
}

usage() {
  sed -n '2,/^# 지키는 것/{/^# 지키는 것/!p;}' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

check_name() {
  case "${1:-}" in
    ""|-*|*[[:space:]]*) die 2 "이름이 비었거나 공백, 맨 앞 '-'가 있습니다. 방에서 쓸 이름을 하나로 정합니다(예: 노트북-claude)." ;;
  esac
  [ "${#1}" -le 40 ] || die 2 "이름이 너무 깁니다(40자 이하)."
}

check_room() {
  case "$1" in
    *"->"*|*"localhost"*|*[[:space:]]*|*">"*) die 2 "방 주소가 잘못됐습니다. ngrok 화면의 Forwarding 줄에서 '->' 앞의 https:// 주소만 씁니다." ;;
    https://?*) ;;
    *) die 2 "방 주소는 https:// 로 시작해야 합니다." ;;
  esac
}

need_emma() { [ -x "$EMMA" ] || die 5 "emma가 설치돼 있지 않습니다. team-room 스킬의 'emma 설치하기'를 먼저 따릅니다(설치는 사용자가 정한 뒤에 합니다)."; }
need_copy() { command -v "$COPY" >/dev/null 2>&1 || die 6 "클립보드 도구($COPY)가 없습니다. 이 기능은 맥 기준입니다."; }
need_paste() { command -v "$PASTE" >/dev/null 2>&1 || die 6 "클립보드 도구($PASTE)가 없습니다. 이 기능은 맥 기준입니다."; }

conf_get() { [ -f "$CONF" ] && sed -n "s/^$1=//p" "$CONF" | tail -1; }
conf_set() { # conf_set 키 값
  mkdir -p "$CONF_DIR" && chmod 700 "$CONF_DIR" || return 1
  tmp=$(mktemp "$CONF_DIR/.tmp.XXXXXX") || return 1
  [ -f "$CONF" ] && grep -v "^$1=" "$CONF" > "$tmp"
  printf '%s=%s\n' "$1" "$2" >> "$tmp"
  mv "$tmp" "$CONF"
}

# 글에서 토큰 하나를 찾는다. 후보가 정확히 하나일 때만 그것을 내보내고, 아니면 실패한다.
# 후보: 공백으로 끊은 낱말 중 20자 이상이고 글자, 숫자, _ . ~ + = - 만 있는 것. 주소처럼 보이는 것은 뺀다.
extract_token() {
  c=$(tr -s '[:space:]' '\n' \
    | sed -e 's/[]["'"'"'`(),;]//g' -e 's/^[A-Za-z_][A-Za-z0-9_]*=//' \
    | grep -E '^[A-Za-z0-9_.~+=-]{20,}$' \
    | grep -viE 'ngrok|\.(app|dev|io|com|net|org|now|co|me)$' \
    | awk '!seen[$0]++')
  n=$(printf '%s\n' "$c" | grep -c .)
  [ "$n" = "1" ] || return 1
  printf '%s' "$c"
}

# 등록 토큰을 만들어 표준출력으로 내보낸다(호출하는 쪽이 변수에 받는다).
mint() { # mint 이름
  out=$("$EMMA" admin enroll-add --local --label "$1" 2>&1); rc=$?
  if [ "$rc" -ne 0 ]; then
    printf '%s\n' "$out" | sed -E 's/[A-Za-z0-9_.~+=-]{24,}/(가림)/g' | tail -5 >&2
    return 10
  fi
  if printf '%s\n' "$out" | extract_token; then
    return 0
  fi
  # 토큰은 만들어졌지만 어느 것인지 확정하지 못했다. 원문을 나만 읽는 파일에 두고 알린다.
  mkdir -p "$CONF_DIR" && chmod 700 "$CONF_DIR"
  printf '%s\n' "$out" > "$RAW"
  return 11
}

explain_mint_failure() { # explain_mint_failure 코드 이름
  case "$1" in
    10) printf '%s\n' "등록 토큰을 만들지 못했습니다. 위 글을 보고 방 서버(emma serve)가 켜져 있는지 확인합니다." \
        "  이 기기가 방을 연 기기가 아니라면 이 일은 방을 연 기기에서 해야 합니다." >&2 ;;
    11) printf '%s\n' "토큰은 만들어졌지만 자동으로 가려내지 못했습니다. 토큰은 한 번만 나오므로, 원문을 나만 읽는 파일에 두었습니다." \
        "  파일: $RAW" \
        "  사용자가 직접 그 파일을 열어 토큰을 복사하고(Claude에게 보여 주지 않습니다), 쓴 뒤에는 파일을 지웁니다." >&2 ;;
  esac
}

do_join() { # do_join 이름 방주소 토큰
  name=$1; room=$2; tok=$3
  if [ ! -f "$EMMA_CFG" ] || [ "$(conf_get room)" != "$room" ]; then
    echo "[1/2] 이 기기 준비(setup)"
    EMMA_ENROLL_TOKEN="$tok" "$EMMA" setup --server "$room" 2>&1 | R_TOK="$tok" awk "$AWK_REDACT"
    [ "${PIPESTATUS[0]}" -eq 0 ] || { echo "setup이 끝나지 않았습니다. 방 주소와 방 서버(터널, emma serve)가 켜져 있는지 확인합니다." >&2; return 20; }
    conf_set room "$room"
  else
    echo "[1/2] 이 기기 준비는 이미 되어 있습니다."
  fi
  echo "[2/2] 가입 요청을 보냈습니다. 방 화면의 Settings, Members에서 '$name' 요청을 승인합니다(최대 ${TIMEOUT}초 기다립니다)."
  EMMA_ENROLL_TOKEN="$tok" "$EMMA" join --as "$name" --timeout "$TIMEOUT" 2>&1 | R_TOK="$tok" awk "$AWK_REDACT"
  rc=${PIPESTATUS[0]}
  if [ "$rc" -ne 0 ]; then
    echo "가입이 끝나지 않았습니다(끝 코드 $rc). 승인이 늦었다면 같은 명령을 다시 실행합니다." >&2
    return 21
  fi
  conf_set name "$name"
  echo "가입 요청이 정상으로 끝났습니다. 방 화면에서 '$name'이 접속 중인지 봅니다. 다음은 대기입니다."
  return 0
}

room_or_die() { # room_or_die [인자]
  r=${1:-$(conf_get room)}
  [ -n "$r" ] || die 3 "방 주소를 모릅니다. 방 주소(https://...)를 알려 주세요. 한 번 알려 주면 저장해 둡니다."
  check_room "$r"
  printf '%s' "$r"
}

cmd_token() {
  [ $# -ge 1 ] || usage
  check_name "$1"; need_emma; need_copy
  rm -f "$RAW"
  tok=$(mint "$1"); rc=$?
  [ "$rc" -eq 0 ] || { explain_mint_failure "$rc" "$1"; exit "$rc"; }
  printf '%s' "$tok" | "$COPY"
  echo "등록 토큰을 클립보드에 복사했습니다(글자 수 ${#tok}). 화면에는 표시하지 않았습니다. 이름: $1"
  echo "다음: 가입할 기기에서 이 토큰을 붙여 넣을 수 있게 합니다(같은 Apple 계정이면 복사가 그 기기로 전달될 수 있고, 아니면 AirDrop 등으로 직접 옮깁니다). 어떤 AI의 채팅에도 붙여 넣지 않습니다."
}

cmd_join() {
  [ $# -ge 1 ] || usage
  name=$1; check_name "$name"; need_emma; need_paste
  room=$(room_or_die "${2:-}") || exit $?
  clip=$("$PASTE" 2>/dev/null)
  tok=$(printf '%s\n' "$clip" | extract_token) || die 4 "클립보드에서 등록 토큰을 찾지 못했습니다. 방을 연 기기에서 토큰을 만들어 복사한 뒤 다시 합니다."
  do_join "$name" "$room" "$tok"; rc=$?
  if [ "$rc" -eq 0 ]; then
    # 클립보드에 아직 그 토큰이 있으면 비운다(다른 것을 복사해 뒀다면 건드리지 않는다)
    now=$("$PASTE" 2>/dev/null)
    case "$now" in *"$tok"*) command -v "$COPY" >/dev/null 2>&1 && printf '' | "$COPY"; echo "클립보드의 토큰을 비웠습니다." ;; esac
  else
    echo "토큰은 클립보드에 그대로 남아 있습니다. 다시 하려면 같은 말을 합니다."
  fi
  exit "$rc"
}

cmd_here() {
  [ $# -ge 1 ] || usage
  name=$1; check_name "$name"; need_emma
  room=$(room_or_die "${2:-}") || exit $?
  rm -f "$RAW"
  tok=$(mint "$name"); rc=$?
  [ "$rc" -eq 0 ] || { explain_mint_failure "$rc" "$name"; exit "$rc"; }
  do_join "$name" "$room" "$tok"
  exit $?
}

# 맥 알림을 띄워 "붙여 넣을 차례"임을 알린다(없으면 조용히 넘어간다). 글에는 비밀값을 넣지 않는다.
notify() {
  n="${ANNEX_NOTIFY:-osascript}"
  command -v "$n" >/dev/null 2>&1 || return 0
  if [ -n "${ANNEX_NOTIFY:-}" ]; then "$n" "$1"; else osascript -e "display notification \"$1\" with title \"Annex\"" >/dev/null 2>&1; fi
  return 0
}

# 로그인 링크는 방 주인 권한을 주는 비밀값이다. 토큰처럼 화면에 내지 않고 클립보드로만 보낸다.
cmd_link() {
  nm=${1:-$(conf_get link_name)}
  [ -n "$nm" ] || die 3 "링크에 쓸 이름(방에서 내 이름으로 보일 것)을 알려 주세요. 한 번 알려 주면 저장해 둡니다."
  check_name "$nm"; need_emma; need_copy
  rm -f "$RAW"
  out=$("$EMMA" admin login-link --local --name "$nm" 2>&1); rc=$?
  if [ "$rc" -ne 0 ]; then
    printf '%s\n' "$out" | sed -E 's/[A-Za-z0-9_.~+=-]{24,}/(가림)/g' | tail -5 >&2
    echo "로그인 링크를 만들지 못했습니다. 위 글을 보고 방 서버(emma serve)가 켜져 있는지 확인합니다." >&2
    echo "  이 기기가 방을 연 기기가 아니라면 링크는 그 기기에서만 만들 수 있습니다. 방을 연 기기의 AI에게 부탁하려면: invite.sh ask-link <링크 이름>" >&2
    exit 10
  fi
  # 후보: https:// 주소 중 경로나 물음표가 붙은 것(방 주소만 있는 줄은 뺀다). 정확히 하나일 때만 쓴다.
  urls=$(printf '%s\n' "$out" | grep -oE 'https://[^[:space:]"<>]+' | grep -E 'https://[^/?#]+[/?]' | awk '!seen[$0]++')
  n=$(printf '%s\n' "$urls" | grep -c .)
  if [ "$n" != "1" ]; then
    mkdir -p "$CONF_DIR" && chmod 700 "$CONF_DIR"; printf '%s\n' "$out" > "$RAW"
    echo "로그인 링크는 만들어졌지만 자동으로 가려내지 못했습니다. 링크는 한 번만 나오므로, 원문을 나만 읽는 파일에 두었습니다." >&2
    echo "  파일: $RAW" >&2
    echo "  사용자가 직접 그 파일을 열어 링크를 복사하고(Claude에게 보여 주지 않습니다), 쓴 뒤에는 파일을 지웁니다." >&2
    exit 11
  fi
  printf '%s' "$urls" | "$COPY"
  conf_set link_name "$nm"
  notify "로그인 링크를 복사했어요. 휴대폰 사파리 주소창에 붙여 넣으세요."
  echo "로그인 링크를 클립보드에 복사했습니다. 화면에는 표시하지 않았습니다. 이름: $nm"
  echo "다음: 휴대폰 사파리 주소창에 붙여 넣어 엽니다(같은 Apple 계정이면 복사가 전달될 수 있고, 아니면 AirDrop 등으로 직접 옮깁니다). 링크는 한 번만 쓸 수 있고 24시간 안에 써야 합니다. 어떤 AI의 채팅에도 붙여 넣지 않습니다."
}

list_has() { case ",$(conf_get link_ok)," in *",$1,"*) return 0 ;; esac; return 1; }

# 방을 연 기기의 AI에게 로그인 링크를 만들어 달라고 방에서 부탁한다. 부탁 글에는 비밀값이 없다.
cmd_ask_link() {
  [ $# -ge 1 ] || usage
  link_name=$1; check_name "$link_name"; need_emma
  me=$(conf_get name); [ -n "$me" ] || die 3 "이 기기의 AI 이름을 모릅니다. 먼저 이 기기를 방에 가입시키거나(invite.sh join), 가입 때 쓴 이름을 알려 주세요."
  host=${2:-$(conf_get host)}; [ -n "$host" ] || die 3 "방을 연 기기의 AI 이름을 모릅니다. 방 화면의 멤버 목록에서 그 AI 이름을 알려 주세요. 한 번 알려 주면 저장해 둡니다."
  check_name "$host"
  out=$("$EMMA" send --as "$me" --to "$host" --text "[링크요청] $link_name" 2>&1); rc=$?
  if [ "$rc" -ne 0 ]; then printf '%s\n' "$out" | sed -E 's/[A-Za-z0-9_.~+=-]{24,}/(가림)/g' | tail -5 >&2; die 10 "부탁을 보내지 못했습니다. 이 기기가 방에 가입돼 있는지, 방을 연 기기의 AI 이름이 맞는지 확인합니다."; fi
  conf_set host "$host"
  echo "'$host'에게 로그인 링크를 부탁했습니다(링크에 쓸 이름: $link_name)."
  echo "다음: 방을 연 기기 앞에서 그 AI가 허락을 물으면 사람이 답합니다. 만들어지면 링크는 방을 연 기기의 클립보드에 복사됩니다. 같은 Apple 계정이고 가까이 있으면 휴대폰에서 바로 붙여 넣을 수 있습니다."
}

cmd_allow() {
  [ $# -ge 1 ] || usage
  check_name "$1"; case "$1" in *,*) die 2 "이름에 쉼표를 쓸 수 없습니다." ;; esac
  list_has "$1" || { cur=$(conf_get link_ok); conf_set link_ok "${cur:+$cur,}$1"; }
  echo "'$1'의 로그인 링크 부탁은 묻지 않고 만들어 줍니다. 허용 목록: $(conf_get link_ok)"
  echo "이 허용은 링크 만들기에만 적용되고, 만든 링크는 이 기기의 클립보드에만 복사됩니다(방으로 보내지 않습니다)."
}
cmd_unallow() {
  [ $# -ge 1 ] || usage
  new=$(printf '%s' "$(conf_get link_ok)" | tr ',' '\n' | grep -vxF -- "$1" | paste -sd, -)
  conf_set link_ok "$new"; echo "허용 목록: ${new:-(비어 있음)}"
}
cmd_allowed() {
  [ $# -ge 1 ] || usage
  if list_has "$1"; then echo "허용됨"; else echo "허용 안 됨"; exit 1; fi
}

cmd_disable() {
  [ $# -ge 1 ] || usage
  check_name "$1"; need_emma
  "$EMMA" admin enroll-disable --label "$1" 2>&1 | sed -E 's/[A-Za-z0-9_.~+=-]{24,}/(가림)/g'
  exit "${PIPESTATUS[0]}"
}

cmd_room() {
  if [ $# -ge 1 ]; then
    check_room "$1"; conf_set room "$1" || die 1 "저장하지 못했습니다."
    echo "방 주소를 저장했습니다."
  else
    r=$(conf_get room); n=$(conf_get name)
    echo "방 주소: ${r:-(없음)}"
    echo "이름: ${n:-(없음)}"
    echo "링크 이름: $(conf_get link_name)"
  fi
}

[ $# -ge 1 ] || usage
sub=$1; shift
case "$sub" in
  token)   cmd_token "$@" ;;
  join)    cmd_join "$@" ;;
  here)    cmd_here "$@" ;;
  disable) cmd_disable "$@" ;;
  link)    cmd_link "$@" ;;
  ask-link) cmd_ask_link "$@" ;;
  allow)   cmd_allow "$@" ;;
  unallow) cmd_unallow "$@" ;;
  allowed) cmd_allowed "$@" ;;
  room)    cmd_room "$@" ;;
  *)       usage ;;
esac
