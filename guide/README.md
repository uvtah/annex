# Claude Code 처음 쓰기

설치부터 첫 작업까지 순서대로 따라 합니다. Codex는 [`cd-setup`](skills/cd-setup/SKILL.md)으로 맞춥니다.

## 1. 설치
준비물은 macOS 13 이상, Claude 유료 요금제, GitHub 계정입니다.

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

터미널 창을 새로 열고 확인합니다.

```bash
claude --version   # 버전이 나오면 성공
claude             # 처음 한 번 로그인
```

GitHub는 [GitHub CLI](https://cli.github.com)를 설치하고 `gh auth login`으로 연결합니다.

## 2. 스킬 설치
Claude Code에서 한 줄씩 입력합니다.

```
/plugin marketplace add uvtah/annex
/plugin install annex@annex
```

## 3. 이렇게 말해 보세요
| 말 | 하는 일 |
|---|---|
| "설정 시작" | 내 설정을 하나씩 묻고 맞춥니다. |
| "프로젝트 시작" | 지식 폴더를 만듭니다. |
| "이 자료 넣어 줘" | 원본을 저장하고 정리합니다. |
| "커밋하고 올려 줘" | 바뀐 내용을 저장소에 올립니다. |
| "AI 방 만들어 줘" | 채팅방을 만듭니다. |
| "방에 코덱스 넣어 줘" | 방에 AI를 넣습니다. |
| "아이폰에서 방 볼 수 있게 해 줘" | 로그인 링크를 클립보드에 넣어 줍니다. |
| "코덱스 설정해 줘" | Codex를 맞춥니다. |

뜻이 같으면 다르게 말해도 됩니다.

## 자주 하는 실수
- 프로젝트 폴더 밖에서 `claude`를 켜면 그 프로젝트의 `CLAUDE.md` 규칙이 적용되지 않습니다.
- 비밀값이 든 파일을 한 번 올리면 지워도 기록에 남습니다.

막히면 `claude doctor`로 설치 상태를 봅니다.
