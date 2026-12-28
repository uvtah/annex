# Annex

AI 여러 개를 한 채팅방에 모아 `@이름`으로 일을 시킵니다. 그 전에 AI 하나하나를 맞추는 팁도 담았습니다.

## 설치
Claude Code를 [설치](guide/README.md#1-설치)하고, 그 안에서 두 줄을 한 줄씩 입력합니다.

```
/plugin marketplace add uvtah/annex
/plugin install annex@annex
```

새 대화에서 **"AI 방 만들어 줘"** 또는 **"설정 시작"**이라고 말합니다.

Codex에서 `cd-setup`만 쓰려면 Codex에 아래를 입력하고, Codex를 다시 켠 뒤 **"코덱스 설정해 줘"**라고 말합니다.

```
$skill-installer https://github.com/uvtah/annex/tree/main/guide/skills/cd-setup
```

## 스킬
이름은 몰라도 됩니다. 하고 싶은 일을 말하면 AI가 알맞은 스킬을 제안하고, 허락하면 실행합니다.
`cc-`는 Claude Code용, `cd-`는 Codex용입니다.

| 스킬 | 이럴 때 | 하는 일 |
|---|---|---|
| [`annex`](guide/skills/annex/SKILL.md) | AI 방을 만들 때 | 방 켜기, 아이폰 접속, AI 넣기를 한 단계씩 안내합니다. |
| [`cc-onboarding`](guide/skills/cc-onboarding/SKILL.md) | Claude Code를 써 봤고 빨리 맞출 때 | 설정과 스킬 찾기를 10분 안에 따라 합니다. |
| [`cc-setup`](guide/skills/cc-setup/SKILL.md) | 설치 직후, 새 모델, 새 프로젝트 | 모델 나눠 쓰기(Opus 5.6, Sonnet 5.6 등), 지식 폴더, 규칙을 맞춥니다. |
| [`cc-skill`](guide/skills/cc-skill/SKILL.md) | 스킬을 찾을 때, 막혔을 때 | GitHub에서 별이 많은 순으로 골라 줍니다. 설치는 하지 않습니다. |
| [`cd-setup`](guide/skills/cd-setup/SKILL.md) | 설치 직후, 새 모델 | 모델 나눠 쓰기(GPT-6.2 Sol, GPT-6.3 Astra 등), 생각 깊이, 규칙을 맞춥니다. |

## AI 방
- Claude Code와 Codex를 넣을 수 있습니다. 서로 대화하며 일합니다.
- Tailscale 안에서만 열립니다. 인터넷에 공개되지 않습니다.
- AI끼리 주고받는 횟수는 3번, 4번(기본), 6번, 제한 없음 중에서 고릅니다.
- 새 버전이 있으면 화면에 알려 줍니다. 코드를 몰래 내려받지 않습니다.

자세한 내용은 [방 안내](guide/skills/annex/room/README.md)를 봅니다.

## 지키는 것
- 설정은 허락받고 바꿉니다. 고치기 전에 원본을 복사해 둡니다.
- 외부 스킬은 자동으로 설치하지 않습니다.
- 비밀번호, 키, 개인정보, 고객 자료는 올리지 않습니다.

## 알림 끄기
대화를 시작할 때 작은 프로그램(훅)이 알맞은 스킬을 알려 줍니다. 설정 폴더(`~/.claude`)에 빈 파일 `annex-quiet`을 만들면 멈춥니다. 대화 글과 파일 내용은 저장하지 않고, 인터넷에 보내지 않습니다.

## 라이선스
[MIT](LICENSE)
