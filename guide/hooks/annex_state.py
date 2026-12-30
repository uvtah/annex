#!/usr/bin/env python3
"""Annex 방의 AI 창이 지금 일하는지 방 서버에 알려 주는 훅.

- AI 방 폴더(~/ai-room/<이름>)에서 도는 창만 적는다. 다른 폴더에서는 아무것도 하지 않는다.
- 적는 것은 상태(working, background, permission, idle)와 시각뿐이다. 대화, 명령, 파일 내용은 저장하지 않는다.
- 네트워크를 쓰지 않고, 어떤 오류가 나도 조용히 끝낸다(종료 코드 0).
"""
import json
import os
import re
import sys
import time

WORKING = ("UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure")
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$")


def agent_name(folder):
    root = os.path.realpath(os.environ.get("ANNEX_AI_DIR") or os.path.expanduser("~/ai-room"))
    rel = os.path.relpath(os.path.realpath(folder), root) if folder else ".."
    name = rel.split(os.sep)[0]
    return name if NAME.match(name) else None


def state_of(ev):
    event = ev.get("hook_event_name", "")
    if event in WORKING:
        return "working"
    if event == "PermissionRequest":
        return "permission"
    if event == "Stop":
        # 방 대기(watch)는 늘 떠 있으므로 남은 일로 치지 않는다
        for t in ev.get("background_tasks") or []:
            cmd = str(t.get("command") or "")
            if t.get("status") == "running" and not re.search(r"start-room\.sh agent \S+ watch|agent\.mjs.* watch", cmd):
                return "background"
        return "idle"
    if event in ("Interrupt", "StopFailure", "SessionStart"):
        return "idle"
    return None


def main():
    ev = json.load(sys.stdin)
    if ev.get("agent_id"):  # 하위 에이전트의 일은 본 창의 상태를 바꾸지 않는다
        return
    name = agent_name(os.environ.get("CLAUDE_PROJECT_DIR") or ev.get("cwd"))
    if not name:
        return
    conf = os.environ.get("ANNEX_ROOM_HOME") or os.path.expanduser("~/.config/annex/room")
    folder = os.path.join(conf, "agent-state")
    path = os.path.join(folder, name + ".json")
    if ev.get("hook_event_name") == "SessionEnd":
        if os.path.exists(path):
            os.remove(path)
        return
    state = state_of(ev)
    if not state or not os.path.isdir(conf):
        return
    os.makedirs(folder, mode=0o700, exist_ok=True)
    tmp = "%s.%d" % (path, os.getpid())
    with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        json.dump({"state": state, "at": int(time.time() * 1000)}, f)
    os.replace(tmp, path)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
