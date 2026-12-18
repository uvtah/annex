#!/bin/bash
# team-room 사전 점검 (맥 기준)
# 읽기만 한다. 설치하거나 바꾸지 않고, 토큰 같은 비밀값은 출력하지 않는다.

row() { printf '| %s | %s | %s |\n' "$1" "$2" "$3"; }

echo "| 항목 | 상태 | 다음에 할 일 |"
echo "|---|---|---|"

# 운영체제
if [ "$(uname)" = "Darwin" ]; then
  row "맥" "확인됨" "-"
else
  row "맥" "맥이 아님" "이 점검은 맥 기준이라 다른 환경은 직접 확인이 필요합니다"
fi

# Claude Code
if command -v claude >/dev/null 2>&1; then
  row "Claude Code" "확인됨" "-"
else
  row "Claude Code" "없음" "먼저 Claude Code를 설치합니다"
fi

# 홈브류 (제미나이 도구 설치에 필요)
if command -v brew >/dev/null 2>&1; then
  row "홈브류" "확인됨" "-"
else
  row "홈브류" "없음" "제미나이를 넣을 때만 필요합니다"
fi

# ngrok 설치와 계정 등록
if command -v ngrok >/dev/null 2>&1; then
  row "ngrok 설치" "확인됨" "-"
  cfg=""
  for f in "$HOME/Library/Application Support/ngrok/ngrok.yml" "$HOME/.config/ngrok/ngrok.yml"; do
    [ -f "$f" ] && cfg="$f"
  done
  if [ -n "$cfg" ] && grep -q "authtoken" "$cfg" 2>/dev/null; then
    row "ngrok 계정 등록" "확인됨" "-"
  else
    row "ngrok 계정 등록" "아직" "ngrok에 가입하고 인증 토큰을 등록합니다"
  fi
else
  row "ngrok 설치" "없음" "설치합니다. 홈브류가 있으면 brew install ngrok"
  row "ngrok 계정 등록" "아직" "설치 뒤 ngrok에 가입하고 인증 토큰을 등록합니다"
fi

# emma 설치
if [ -x "$HOME/.local/bin/emma" ]; then
  row "emma 설치" "확인됨" "-"
else
  row "emma 설치" "없음" "설치 스크립트를 먼저 읽고, 사용자가 정한 뒤에 설치합니다"
fi

# 제미나이(선택)
if command -v agy >/dev/null 2>&1; then
  row "제미나이(agy)" "확인됨" "-"
else
  row "제미나이(agy)" "없음(선택)" "제미나이를 멤버로 넣을 때만 설치합니다"
fi

# 지금 켜져 있는지
if pgrep -x ngrok >/dev/null 2>&1; then
  row "터널(ngrok) 실행 중" "켜져 있음" "-"
else
  row "터널(ngrok) 실행 중" "꺼져 있음" "방을 열 때 켭니다"
fi
if pgrep -f "emma serve" >/dev/null 2>&1; then
  row "방 서버(emma) 실행 중" "켜져 있음" "-"
else
  row "방 서버(emma) 실행 중" "꺼져 있음" "방을 열 때 켭니다"
fi

# 컴퓨터가 잠들지 않는지
if command -v pmset >/dev/null 2>&1; then
  mins=$(pmset -g 2>/dev/null | awk '$1=="sleep"{print $2; exit}')
  if [ "$mins" = "0" ]; then
    row "컴퓨터 잠자기" "안 잠" "-"
  elif [ -n "$mins" ]; then
    row "컴퓨터 잠자기" "${mins}분 뒤 잠" "방을 쓰는 동안 잠들면 방이 닫힙니다. 에너지 설정에서 자동 잠자기 방지를 켭니다"
  else
    row "컴퓨터 잠자기" "확인 못함" "시스템 설정의 에너지 항목을 직접 봅니다"
  fi
fi
