#!/bin/bash
# 제미나이(agy)가 emma 명령을 질문 없이 실행하도록 허용 규칙을 넣는다.
# 사용법:
#   gemini-allow.sh           미리보기만 한다. 아무것도 바꾸지 않는다.
#   gemini-allow.sh --apply   설정 파일을 백업한 뒤 규칙을 더한다. 사용자 허락을 받은 뒤에만 쓴다.
#   gemini-allow.sh --remove  규칙을 지운다. 방을 그만 쓸 때 쓴다.
# 규칙은 emma 명령 전체를 허용하므로, 방에는 내가 승인한 멤버만 둔다.

SETTINGS="$HOME/.gemini/antigravity-cli/settings.json"
MODE="${1:-}"
case "$MODE" in ""|--apply|--remove) ;; *) echo "사용법: gemini-allow.sh [--apply|--remove]"; exit 2;; esac

if [ ! -f "$SETTINGS" ]; then
  echo "설정 파일이 없습니다: $SETTINGS"
  echo "먼저 터미널에서 agy를 한 번 실행해 로그인한 뒤 다시 시도합니다."
  exit 1
fi

SETTINGS="$SETTINGS" MODE="$MODE" python3 -I - <<'EOF'
import json, os, shutil, sys, time

path = os.environ["SETTINGS"]
mode = os.environ["MODE"]
# ~로 쓰든 전체 경로로 쓰든, 인수가 있든 없든, 여러 줄이든 모두 맞춘다
home = os.path.expanduser("~").replace(".", "\\.")
rule = "command(regex:(?:~|" + home + ")/\\.local/bin/emma(?: [\\s\\S]*)?)"
# 앞서 쓰던 규칙들(교체 대상)
old_rules = [
    "command(regex:~/\\.local/bin/emma .+)",
    "command(regex:~/\\.local/bin/emma [\\s\\S]+)",
]

with open(path, encoding="utf-8") as f:
    data = json.load(f)
allow = data.setdefault("permissions", {}).setdefault("allow", [])
has = rule in allow


def save(message):
    backup = path + ".bak-" + time.strftime("%Y%m%d-%H%M%S")
    shutil.copy2(path, backup)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    json.load(open(tmp, encoding="utf-8"))  # 문법 확인
    os.replace(tmp, path)
    print(message, "백업:", backup)


if mode == "":
    print("추가할 규칙:", rule)
    print("현재 상태:", "이미 들어 있습니다. 할 일이 없습니다." if has else "아직 없습니다. --apply로 넣을 수 있습니다.")
elif mode == "--apply":
    if has and not any(r in allow for r in old_rules):
        print("이미 들어 있습니다. 바꾸지 않았습니다.")
    else:
        for r in old_rules:
            if r in allow:
                allow.remove(r)
        if not has:
            allow.append(rule)
        save("규칙을 넣었습니다.")
        print("agy를 닫았다가 다시 열고, 대기 지시를 다시 붙여넣어야 적용됩니다.")
elif mode == "--remove":
    if not has and not any(r in allow for r in old_rules):
        print("지울 규칙이 없습니다.")
    else:
        for r in [rule] + old_rules:
            if r in allow:
                allow.remove(r)
        save("규칙을 지웠습니다.")
EOF
