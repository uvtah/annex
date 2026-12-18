#!/bin/bash
# team-room 준비 점검 (맥 기준)
# 사용법: check.sh [host|member]
#   host   = 방 서버를 여는 기기(기본값)
#   member = 이미 열린 방에 들어가기만 하는 다른 기기
# 읽기만 한다. 설치하거나 바꾸지 않고, 토큰 같은 비밀값은 출력하지 않는다.

ROLE="${1:-host}"
case "$ROLE" in host|member) ;; *) echo "사용법: check.sh [host|member]"; exit 2;; esac

NEXT=""
row() { printf '| %s | %s | %s |\n' "$1" "$2" "$3"; }
# 확인 항목: 이름, 통과(0/1), 통과 문구, 실패 문구, 할 일
item() {
  if [ "$2" = "0" ]; then
    row "$1" "$3" "-"
  else
    row "$1" "$4" "$5"
    [ -z "$NEXT" ] && NEXT="$1: $5"
  fi
}
has() { command -v "$1" >/dev/null 2>&1; }

echo "점검 대상: $ROLE 기기"
echo
echo "| 항목 | 상태 | 다음에 할 일 |"
echo "|---|---|---|"

# 공통
[ "$(uname)" = "Darwin" ]; item "맥" $? "확인됨" "맥이 아님" "이 점검은 맥 기준입니다. 다른 환경은 직접 확인합니다"
has claude; item "Claude Code" $? "확인됨" "없음" "먼저 Claude Code를 설치합니다"

# 컴퓨터가 잠들지 않는지(방을 여는 기기만 중요하다)
if [ "$ROLE" = "host" ] && has pmset; then
  mins=$(pmset -g 2>/dev/null | awk '$1=="sleep"{print $2; exit}')
  if [ "$mins" = "0" ]; then
    item "컴퓨터 잠자기 방지" 0 "안 잠" "" ""
  elif [ -n "$mins" ]; then
    item "컴퓨터 잠자기 방지" 1 "" "${mins}분 뒤 잠" "방을 쓰는 동안 잠들면 방이 닫힙니다. 에너지 설정에서 자동 잠자기 방지를 켭니다"
  else
    item "컴퓨터 잠자기 방지" 1 "" "확인 못함" "시스템 설정의 에너지 항목을 직접 봅니다"
  fi
fi

# 방을 여는 기기에만 필요한 것
if [ "$ROLE" = "host" ]; then
  has ngrok; item "ngrok 설치" $? "확인됨" "없음" "ngrok을 설치합니다. 홈브류가 있으면 brew install ngrok"
  cfg=""
  for f in "$HOME/Library/Application Support/ngrok/ngrok.yml" "$HOME/.config/ngrok/ngrok.yml"; do
    [ -f "$f" ] && cfg="$f"
  done
  if [ -n "$cfg" ] && grep -q "authtoken" "$cfg" 2>/dev/null; then r=0; else r=1; fi
  item "ngrok 계정 등록" $r "확인됨" "아직" "ngrok에 가입하고 인증 토큰을 등록합니다"
fi

# 공통: emma
[ -x "$HOME/.local/bin/emma" ]; item "emma 설치" $? "확인됨" "없음" "설치 스크립트를 먼저 읽고, 사용자가 정한 뒤에 설치합니다"

if [ "$ROLE" = "host" ]; then
  pgrep -x ngrok >/dev/null 2>&1; item "터널(ngrok) 실행 중" $? "켜져 있음" "꺼져 있음" "터널 창에서 ngrok http 10030을 실행합니다"
  pgrep -f "emma serve" >/dev/null 2>&1; item "방 서버(emma) 실행 중" $? "켜져 있음" "꺼져 있음" "서버 창에서 emma serve를 실행합니다"
fi

# 이 기기가 방에 들어갈 준비를 했는지
[ -f "$HOME/.emma/config.toml" ]; item "이 기기의 emma 설정(setup)" $? "끝남" "아직" "emma setup --server <방 주소>를 실행합니다"

# 제미나이(선택)
if has agy; then
  row "제미나이(agy)" "확인됨" "-"
  S="$HOME/.gemini/antigravity-cli/settings.json"
  if [ -f "$S" ] && grep -q 'regex:~/\\\\.local/bin/emma' "$S" 2>/dev/null; then r=0; else r=1; fi
  item "제미나이 emma 허용 규칙" $r "들어 있음" "아직" "gemini-allow.sh로 규칙을 넣습니다(허락을 받은 뒤)"
else
  row "제미나이(agy)" "없음(선택)" "제미나이를 멤버로 넣을 때만 설치합니다"
fi

echo
if [ -z "$NEXT" ]; then
  echo "지금 막힌 항목이 없습니다. 방에 가입 요청을 보내거나 시험하는 단계로 넘어갑니다."
else
  echo "다음에 할 일: $NEXT"
fi
