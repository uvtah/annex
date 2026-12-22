#!/usr/bin/env python3
"""Annex 훅: 상황을 보고 맞는 스킬을 먼저 제안하게 한다.

세 가지 일을 한다.
1) 대화를 시작할 때(SessionStart, 기본 켜짐): 상황별 제안 안내를 Claude에게 준다. 이 폴더의 상태
   (프로젝트인데 두뇌가 없는지)를 보고, 처음 한 번은 "설정 시작"을, 2주마다 "모델 점검"을 알린다.
2) 사용자 말에서 상황 알아채기(기본 꺼짐): "스킬 추천", "새 모델" 같은 말을 보면 맞는 스킬을 알린다.
3) 막힘 알림(기본 꺼짐): 같은 오류, 같은 파일 수정, 답답한 말, 같은 요청이 반복되면 알린다.
- 2)와 3)은 사용자 말을 읽으므로 설정 폴더(ANNEX_CONFIG_DIR, CLAUDE_CONFIG_DIR 또는 ~/.claude)에
  `annex-watch` 파일(예전 이름 `annex-stuck-hint`도 됨)이 있을 때만 일한다. 시험용: 환경변수 ANNEX_WATCH=1.
- 1)과 2)의 제안은 `annex-quiet` 파일이 있으면 모두 멈춘다.
- 저장하는 것: 횟수, 조각 값(글을 잘게 쪼개 4자리로 줄인 값), 폴더 경로의 해시뿐이다. 대화 글, 파일 내용, 오류 글은 저장하지 않는다.
  조각 값으로 원문을 쉽게 되살릴 수는 없지만, 특정 문구를 말했는지 짐작하는 것까지 막지는 못한다.
  그래서 횟수 파일은 나만 읽게(0600) 임시 폴더에 3일만 둔다.
- 설정 폴더에 만드는 것: 빈 표시 파일 `annex-hello`, `annex-model-check`, 그리고 경로 해시 목록 `annex-seen`뿐이다.
- 네트워크를 쓰지 않고, 사용자의 파일을 고치지 않는다. 어떤 오류가 나도 조용히 끝낸다(종료 코드 0).
"""
import hashlib
import json
import os
import re
import sys
import tempfile
import time

# ── 기준값(여기만 고치면 된다) ──────────────────────────
SAME_ERROR_LIMIT = 3       # 같은 도구에서 같은 오류가 이만큼 나오면 신호
SAME_FILE_LIMIT = 6        # 한 파일을 이만큼 고치면 신호
FRUSTRATED_LIMIT = 2       # 답답함이 보이는 말이 최근 6번 중 이만큼이면 신호
REPEAT_SIMILARITY = 0.8    # 직전 요청과 이만큼 비슷하면 "같은 요청 반복"
COOLDOWN_SECONDS = 600     # 막힘 알림을 한 번 보낸 뒤 쉬는 시간
MAX_NUDGES_PER_SESSION = 3
HINT_COOLDOWN_SECONDS = 300  # 상황 알림 사이의 쉬는 시간
MAX_HINTS_PER_SESSION = 4
LONG_PROMPT = 300          # 이보다 긴 글은 붙여 넣은 자료로 보고 건너뜀
KEEP_DAYS = 3              # 오래된 횟수 파일은 지운다
MODEL_CHECK_DAYS = 14
SEEN_LIMIT = 300

STRONG = ["막혔", "막혀", "모르겠", "어려워", "어렵다", "stuck", "i'm lost"]
SOFT = ["안 돼", "안돼", "안 되", "안되", "또 ", "또야", "왜 안", "왜 이래", "계속 안", "아직도",
        "여전히", "똑같", "이상해", "그게 아니라", "아니 그게", "다시 해", "still not",
        "doesn't work", "not working", "same error"]

# 사용자 말에서 알아챌 상황 → 제안할 스킬 (정확하지 않으므로 한 줄 제안만 한다)
SITUATIONS = [
    ("annex-onboarding", "Annex 방(AI 여러 개가 한 채팅방)을 직접 만들거나 아이폰에서 열려는 상황", "annex-onboarding",
     r"annex ?방|annex ?온보딩|agmsg|AI ?방.{0,8}(만들|열|시작|온보딩|상태|켜)|방 ?서버.{0,8}(켜|열|만들)|방에.{0,6}(코덱스|codex|claude|클로드).{0,6}(넣|가입)"),
    ("invite", "이미 열린 emma 방에 AI를 넣거나 대기시키려는 상황", "invite",
     r"emma.{0,20}(들어가|초대|가입|대기|토큰)|(단톡방|AI 방|방에).{0,10}(초대|들어가|가입|대기)|(emma|방).{0,15}(토큰|링크)|(등록|가입) ?토큰|(휴대폰|폰|아이폰|사파리|모바일).{0,12}(방|emma)|(방|emma).{0,12}(휴대폰|폰에서|아이폰|사파리|모바일)"),
    ("team-room", "AI 여러 개를 한 방에 모아 쓰려는 상황", "team-room",
     r"emma (방|서버|채팅)|emma admin|단톡방|여러 (AI|에이전트)|(AI|에이전트).{0,6}(여러 개|같이|함께).{0,12}(방|채팅)|@all"),
    ("brain", "새 프로젝트를 시작하거나 같은 설명을 반복하는 상황", "brain",
     r"새 프로젝트|프로젝트(를)? (시작|만들)|처음부터 (다시 )?설명|(또|매번) 설명|자료(를)? 정리해"),
    ("weekly", "도구나 스킬을 찾거나 새 모델이 궁금한 상황", "weekly",
     r"(스킬|플러그인|도구).{0,10}(추천|찾아|있을까|뭐가 있)|새 모델|모델.{0,6}(나왔|출시|업데이트)|(opus|sonnet|haiku|fable).{0,12}(나왔|바뀌|업데이트)"),
    ("setup", "설정을 바꾸거나 처음 맞추려는 상황", "setup",
     r"모델(을)? (바꾸|나눠|설정)|설정(을)? (바꾸|해 줘|하고 싶)|세팅"),
    ("claude-onboarding", "처음 써 보는 상황", "claude-onboarding",
     r"처음이야|처음 써|처음 쓰|어떻게 (써|쓰는|사용)|사용법|배우고 싶"),
]

MAP_MSG = (
    "[Annex] 이 사용자의 작업을 돕는 Annex 스킬이 있어요. 당신은 상황에 맞는 스킬을 먼저 한 줄로 제안하는 큐레이터 역할도 합니다. "
    "상황과 스킬: 새 프로젝트를 시작하거나 같은 설명을 반복 → brain / 막혔거나 같은 시도가 두 번 실패 → unstick / "
    "도구나 스킬을 찾거나 새 모델 이야기 → weekly / 설정이 안 됐거나 모델 점검 → setup / 처음 써 봄 → claude-onboarding / "
    "AI 여러 개를 한 방에 모으거나 emma 방을 처음 만듦 → team-room / 직접 만든 Annex 방(Tailscale, agmsg)을 만들거나 열거나 AI를 넣음 → annex-onboarding / 이미 열린 방에 AI를 초대, 가입, 대기시키거나 토큰이 필요함 → invite. "
    "사용자는 스킬 이름이나 명령어를 몰라도 되니, 하고 싶은 일을 말하면 맞는 스킬을 쓰세요. "
    "규칙: 사용자의 요청을 먼저 처리하고 제안은 끝에 한 줄로, 제안만 하고 실행은 허락받은 뒤에, 같은 제안은 한 번만, 거절하면 다시 하지 않기.")
HELLO_MSG = (
    "[Annex] 새로 설치됐고 설정을 아직 안 한 것 같아요. 답 끝에 한 줄로 '설정 시작이라고 하면 모델 나눠 쓰기 같은 설정을 "
    "하나씩 물어보고 적용해 드려요. 처음이면 온보딩 시작도 있어요'라고 알리세요. 한 번만 말하고, 거절하거나 무시하면 다시 말하지 않습니다. "
    "이 안내를 끄려면 설정 폴더에 annex-quiet 파일을 만들면 된다고 덧붙이세요.")
MODEL_MSG = (
    "[Annex] 모델과 Claude Code 버전을 확인할 시기예요(2주마다). 답 끝에 한 줄로 "
    "'모델 점검해 줘라고 하면 새 모델과 새 버전이 있는지 확인해 드려요'라고만 알리세요. 한 번만 말합니다.")
SETUP_MARKS = ("Annex 먼저 제안", "프로젝트 시작 기본값")
PROJECT_FILES = (".git", "package.json", "pyproject.toml", "Cargo.toml", "go.mod", "Package.swift")


def config_dir():
    return (os.environ.get("ANNEX_CONFIG_DIR") or os.environ.get("CLAUDE_CONFIG_DIR")
            or os.path.expanduser("~/.claude"))


def annex_home():
    return os.environ.get("ANNEX_HOME") or os.path.expanduser("~/Annex")


def state_dir():
    d = os.environ.get("ANNEX_SIGNALS_STATE_DIR") or os.path.join(
        tempfile.gettempdir(), "annex-signals-%s" % os.getuid())
    os.makedirs(d, mode=0o700, exist_ok=True)
    info = os.lstat(d)  # 링크이거나 남의 폴더면 쓰지 않는다
    if os.path.islink(d) or info.st_uid != os.getuid():
        raise RuntimeError("unsafe state dir")
    return d


def short_hash(text):
    return hashlib.sha1(text.encode("utf-8", "ignore")).hexdigest()[:10]


def bigrams(text):
    t = re.sub(r"[\s\W_]+", "", text.lower())
    # 글자 두 개씩 끊어 4자리 값으로 줄인다. 값이 서로 겹쳐서 원래 문장을 쉽게 되살릴 수 없고, 비슷한지만 잴 수 있다.
    return {short_hash(t[i:i + 2])[:4] for i in range(max(len(t) - 1, 0))}


def similarity(a, b):
    if not a or not b:
        return 0.0
    return len(a & b) / float(len(a | b))


def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save(path, data):
    tmp = "%s.%d.tmp" % (path, os.getpid())
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.replace(tmp, path)  # 한 번에 바꿔 끼워서 동시에 써도 깨지지 않는다


def clean_old(d):
    limit = time.time() - KEEP_DAYS * 86400
    for name in os.listdir(d):
        p = os.path.join(d, name)
        try:
            if os.path.isfile(p) and os.path.getmtime(p) < limit:
                os.remove(p)
        except OSError:
            pass


def touch(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "a"):
        pass


def quiet():
    return os.path.exists(os.path.join(config_dir(), "annex-quiet"))


def watching():
    if os.environ.get("ANNEX_WATCH") == "1" or os.environ.get("ANNEX_STUCK_HINT") == "1":
        return True
    cfg = config_dir()
    return any(os.path.exists(os.path.join(cfg, n)) for n in ("annex-watch", "annex-stuck-hint"))


# ── 이미 알린 것 기억(경로 해시만) ──────────────────────────
def seen(key):
    """처음이면 False를 돌려주고 기록한다. 이미 있으면 True."""
    path = os.path.join(config_dir(), "annex-seen")
    h = short_hash(key)
    try:
        with open(path, encoding="utf-8") as f:
            items = f.read().split()
    except OSError:
        items = []
    if h in items:
        return True
    items = (items + [h])[-SEEN_LIMIT:]
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(items) + "\n")
    return False


def folder_facts(cwd):
    """이 폴더의 상태를 보고 Claude에게 알릴 말을 돌려준다(파일 있는지만 본다)."""
    out = []
    if not cwd or not os.path.isdir(cwd):
        return out
    if os.path.realpath(cwd) == os.path.realpath(os.path.expanduser("~")):
        return out
    if any(os.path.exists(os.path.join(cwd, n)) for n in PROJECT_FILES):
        linked = False
        try:
            with open(os.path.join(cwd, "CLAUDE.md"), encoding="utf-8") as f:
                linked = "wiki/index.md" in f.read(200000)
        except OSError:
            pass
        if not linked and not seen("brain:%s" % cwd):
            out.append("이 폴더는 프로젝트로 보이지만 프로젝트 두뇌가 연결돼 있지 않아요. 답 끝에 한 줄로 '이 프로젝트에 두뇌(자료 정리 위키)를 만들까요? 프로젝트 시작이라고 하면 만들어요'라고 물어보세요. 이번 대화에서 한 번만 말합니다.")
    return out


def session_start(ev):
    if quiet():
        return None
    cfg = config_dir()
    parts = [MAP_MSG]
    hello = os.path.join(cfg, "annex-hello")
    check = os.path.join(cfg, "annex-model-check")
    done = False
    try:
        with open(os.path.join(cfg, "CLAUDE.md"), encoding="utf-8") as f:
            text = f.read()
        done = any(m in text for m in SETUP_MARKS)
    except Exception:
        pass
    if not os.path.exists(hello):
        touch(hello)
        touch(check)
        if not done:
            parts.append(HELLO_MSG)
    elif done and (not os.path.exists(check)
                   or time.time() - os.path.getmtime(check) > MODEL_CHECK_DAYS * 86400):
        touch(check)
        os.utime(check, None)
        parts.append(MODEL_MSG)
    parts.extend(folder_facts(ev.get("cwd") or ""))
    return "\n".join(parts)


def message(reason):
    home = annex_home()
    lookups = ["① 이 프로젝트 두뇌의 wiki/concepts/추천-스킬.md"]
    index = os.path.join(home, "wiki", "concepts", "막힘-스킬-목록.md")
    if os.path.exists(index):
        lookups.append("② " + index)
    return (
        "[Annex 막힘 알림] 막힌 것 같아요: %s. "
        "지금 하던 시도를 그대로 되풀이하지 말고 방법을 바꾸세요. "
        "그다음 %s에서 지금 막힌 순간에 맞는 스킬이 있으면 **하나만** 한 줄로 제안하세요"
        "(이름, 왜 맞는지, 위험). 이미 거절한 스킬은 말하지 않고, 설치는 사용자가 정합니다. "
        "맞는 스킬이 없으면 스킬 이야기는 하지 말고 방법만 바꾸세요. "
        "사용자에게는 '막힘 알림이 켜져 있어서 알려 드려요'라고 한 줄만 덧붙이세요."
    ) % (reason, " 와 ".join(lookups))


def hint_message(label, skill):
    return ("[Annex 상황 알림] 사용자 말에서 '%s'으로 보여요. 요청을 먼저 처리한 뒤 답 끝에 한 줄로 `%s` 스킬을 제안하세요"
            "(제안만 하고 실행은 허락받은 뒤에, 한 번만, 상황이 아니면 무시). " % (label, skill))


def check_situation(prompt, st):
    if quiet() or len(prompt) > LONG_PROMPT:
        return None
    given = st.setdefault("hints", [])
    if len(given) >= MAX_HINTS_PER_SESSION or time.time() - st.get("last_hint", 0) < HINT_COOLDOWN_SECONDS:
        return None
    for key, label, skill, pattern in SITUATIONS:
        if key not in given and re.search(pattern, prompt, re.I):
            given.append(key)
            st["last_hint"] = time.time()
            return hint_message(label, skill)
    return None


def check_prompt(ev, st):
    prompt = ev.get("prompt") or ""
    st["prompts"] = st.get("prompts", 0) + 1
    if len(prompt) > LONG_PROMPT or not prompt.strip():
        return None
    low = prompt.lower()
    # 같은 요청 반복
    grams = bigrams(prompt)
    last = st.get("last_grams", [])
    reason = None
    if len(grams) >= 6:
        for old in last:
            if similarity(grams, set(old)) >= REPEAT_SIMILARITY:
                reason = "같은 요청을 다시 하셨어요"
                break
    st["last_grams"] = (last + [sorted(grams)])[-3:]
    # 답답함이 보이는 말
    strong = any(k in low for k in STRONG)
    soft = any(k in low for k in SOFT)
    if strong or soft:
        st.setdefault("frus", []).append(st["prompts"])
    st["frus"] = [n for n in st.get("frus", []) if n > st["prompts"] - 6]
    if not reason:
        if strong:
            reason = "막혔다는 말씀이 있어요"
        elif len(st["frus"]) >= FRUSTRATED_LIMIT:
            reason = "답답함이 보이는 말이 이어지고 있어요"
    return reason


def check_failure(ev, st):
    err = (ev.get("error") or "").strip().splitlines()
    first = (err[-1] if err else "")[:120]
    key = str(ev.get("tool_name", "?"))[:60] + ":" + short_hash(re.sub(r"\d+", "#", first))
    fails = st.setdefault("fail", {})
    fails[key] = fails.get(key, 0) + 1
    if fails[key] >= SAME_ERROR_LIMIT:
        fails[key] = 0
        return "같은 오류가 %d번 나왔어요" % SAME_ERROR_LIMIT
    return None


def check_edit(ev, st):
    path = (ev.get("tool_input") or {}).get("file_path") or ""
    if not path:
        return None
    key = short_hash(path)
    files = st.setdefault("files", {})
    files[key] = files.get(key, 0) + 1
    if files[key] >= SAME_FILE_LIMIT:
        files[key] = 0
        return "같은 파일을 %d번 넘게 고쳤어요" % SAME_FILE_LIMIT
    return None


def emit(name, text):
    sys.stdout.write(json.dumps({"hookSpecificOutput": {
        "hookEventName": name, "additionalContext": text}}, ensure_ascii=False))
    sys.stdout.flush()


def main():
    try:
        ev = json.loads(sys.stdin.read(1000000), strict=False)
        name = ev.get("hook_event_name", "")
        if name == "SessionStart":
            msg = session_start(ev)
            if msg:
                emit(name, msg)
            return
        if not watching():
            return  # 사용자 말을 읽는 기능은 꺼져 있음(기본)
        sid = re.sub(r"[^A-Za-z0-9_-]", "", ev.get("session_id", "") or "x")[:64]
        d = state_dir()
        path = os.path.join(d, sid + ".json")
        st = load(path)
        if name == "UserPromptSubmit":
            reason = check_prompt(ev, st)
        elif name == "PostToolUseFailure":
            reason = check_failure(ev, st)
        elif name == "PostToolUse":
            reason = check_edit(ev, st)
        else:
            reason = None
        out = None
        now = time.time()
        if (reason and st.get("nudges", 0) < MAX_NUDGES_PER_SESSION
                and now - st.get("last_nudge", 0) >= COOLDOWN_SECONDS):
            st["nudges"] = st.get("nudges", 0) + 1
            st["last_nudge"] = now
            out = message(reason)
        elif name == "UserPromptSubmit":
            out = check_situation(ev.get("prompt") or "", st)
        save(path, st)
        if out:
            emit(name, out)
        try:
            clean_old(d)
        except Exception:
            pass
    except Exception:
        pass  # 어떤 경우에도 작업을 막지 않는다


if __name__ == "__main__":
    main()
    sys.exit(0)
