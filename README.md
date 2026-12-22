# Annex

Claude Code를 효율적으로 쓰도록 도와주는 도구입니다.
여러 가지 스킬이 들어 있어서, 필요한 것만 골라 쓰면 됩니다. 상황에 맞는 스킬이 있으면 Claude가 **먼저 한 줄로 제안**하고, 사용자가 **허락한 뒤에만 실행**합니다. 허락하지 않으면 아무것도 바뀌지 않습니다.

## 설치
먼저 [Claude Code를 설치](guide/README.md#2-설치)합니다. 그다음 Claude Code 안에서 아래 두 줄을 한 줄씩 입력합니다.

```
/plugin marketplace add uvtah/annex
/plugin install annex@annex
```

설치가 끝나면 새 대화를 열고 **"설정 시작"**이라고 입력합니다. 나머지는 Claude가 하나씩 물어보며 안내합니다.

## 스킬
스킬은 자주 하는 일을 정리해 둔 설명서입니다. 모두 쓸 필요는 없고, 필요한 것만 골라 쓰면 됩니다. 이름을 외우지 않아도 괜찮습니다. 아래 상황이 되면 Claude가 알맞은 스킬을 먼저 제안합니다.

<table>
<thead>
<tr>
<th width="112" nowrap>스킬</th>
<th>이럴 때 제안합니다</th>
<th>하는 일</th>
</tr>
</thead>
<tbody>
<tr><td nowrap><a href="guide/skills/setup/SKILL.md"><code>setup</code></a></td><td>설치 직후, 2주마다 모델과 버전을 점검할 때</td><td>모델 나눠 쓰기, 먼저 제안하는 규칙, GitHub, 휴대폰, 상황 알림을 하나씩 물어보고 적용합니다.</td></tr>
<tr><td nowrap><a href="guide/skills/brain/SKILL.md"><code>brain</code></a></td><td>새 프로젝트를 시작할 때</td><td>프로젝트마다 위키(<code>raw/</code>는 원본, <code>wiki/</code>는 정리한 글)를 만들고, 자료를 정리하고, 점검합니다.</td></tr>
<tr><td nowrap><a href="guide/skills/unstick/SKILL.md"><code>unstick</code></a></td><td>막혔을 때</td><td>같은 시도를 멈추고 방법을 바꾼 뒤, 맞는 스킬을 하나만 제안합니다.</td></tr>
<tr><td nowrap><a href="guide/skills/weekly/SKILL.md"><code>weekly</code></a></td><td>도구를 찾을 때, 새 모델 이야기가 나올 때</td><td>GitHub의 스킬과 플러그인을 모아 정리하고, 모델과 Claude Code의 변경을 확인합니다.</td></tr>
<tr><td nowrap><a href="guide/skills/team-room/SKILL.md"><code>team-room</code></a></td><td>AI 여러 개를 한 방에 모아 쓰고 싶을 때</td><td>AI 여러 개를 한 채팅방에 모아 <code>@all</code>로 시키는 방법을 확인된 순서대로 안내합니다. 처음 쓰는 기기나 다른 기기에서도 <code>check.sh</code>로 준비 상태를 점검하고, 한 단계씩 확인하며 끝까지 같이 진행합니다. 처음에 역할도 나눠 줍니다.</td></tr>
<tr><td nowrap><a href="guide/skills/invite/SKILL.md"><code>invite</code></a></td><td>이미 열린 emma 방에 AI를 넣거나 대기시킬 때</td><td>등록 토큰 만들기, 가입 요청, 방에서 대기, 휴대폰 브라우저용 로그인 링크 만들기를 말 한마디로 대신합니다. 방을 연 기기가 아니어도 같은 말로 부탁할 수 있습니다. 토큰과 링크는 화면과 대화에 나오지 않고, 가입 승인은 사람이 방 화면에서 직접 합니다.</td></tr>
<tr><td nowrap><a href="guide/skills/annex-onboarding/SKILL.md"><code>annex-onboarding</code></a></td><td>Annex 방을 직접 만들고 싶을 때</td><td>방 서버, Tailscale로 아이폰 접속, Claude Code와 Codex 가입, 규칙 파일까지 한 단계씩 확인하며 안내합니다. 로그인 링크는 화면에 보이지 않고 클립보드로만 옮깁니다.</td></tr>
</tbody>
</table>

## 말로 시키기
스킬 이름이나 명령어를 외울 필요는 없습니다. 하고 싶은 일을 평소 말로 하면 Claude가 맞는 스킬을 골라 실행합니다. 로그인, 승인, 관리자 암호처럼 사람이 해야 하는 일만 사용자가 직접 합니다.

<table>
<thead>
<tr>
<th width="192" nowrap>하고 싶은 일</th>
<th>이렇게 말합니다</th>
<th>스킬</th>
</tr>
</thead>
<tbody>
<tr><td nowrap>설정을 처음 맞춘다</td><td>"설정 시작", "모델 점검해 줘"</td><td><code>setup</code></td></tr>
<tr><td nowrap>새 프로젝트를 시작한다</td><td>"프로젝트 시작", "이 자료 넣어 줘", "점검해 줘"</td><td><code>brain</code></td></tr>
<tr><td nowrap>막혔다</td><td>"막혔어", "계속 안 돼"</td><td><code>unstick</code></td></tr>
<tr><td nowrap>처음 배운다</td><td>"온보딩 시작", "처음이야"</td><td><code>claude-onboarding</code></td></tr>
<tr><td nowrap>쓸 만한 도구를 찾는다</td><td>"이번 주 정리해 줘", "매주 자동으로 모아 줘"</td><td><code>weekly</code></td></tr>
<tr><td nowrap>AI 여러 개를 한 방에 모은다</td><td>"AI 팀 단톡방 만들어 줘"</td><td><code>team-room</code></td></tr>
<tr><td nowrap>열린 방에 AI를 넣는다</td><td>"다른 기기용 토큰 만들어 줘", "emma 방에 들어가 줘", "방에서 대기해 줘", "휴대폰에서 방 볼 수 있게 해 줘", "토큰 꺼 줘"</td><td><code>invite</code></td></tr>
<tr><td nowrap>직접 만든 Annex 방을 연다</td><td>"AI 방 만들어 줘", "방에 코덱스 넣어 줘", "아이폰에서 방 볼 수 있게 해 줘", "방 상태 봐 줘"</td><td><code>annex-onboarding</code></td></tr>
</tbody>
</table>

## Claude는 어떻게 먼저 제안하나요
세 가지 방법을 함께 씁니다.

<table>
<thead>
<tr>
<th width="112" nowrap>방법</th>
<th>설명</th>
</tr>
</thead>
<tbody>
<tr><td nowrap>스킬 설명</td><td>Claude가 스킬 설명을 읽고 쓸 때를 스스로 판단합니다. 설명 맨 앞에 "언제 쓰는지"를 적어 두었습니다.</td></tr>
<tr><td nowrap>전역 규칙</td><td><code>setup</code>이 설정 폴더의 <code>CLAUDE.md</code>에 규칙을 추가합니다. 이 파일은 모든 대화에서 읽힙니다.</td></tr>
<tr><td nowrap>훅</td><td>대화를 시작할 때 상황별 안내를 Claude에게 전달하는 작은 프로그램입니다. 사용자의 말에서 상황이나 막힘을 알아채는 기능은 선택입니다.</td></tr>
</tbody>
</table>

## 훅이 하는 일
훅은 기능마다 켜고 끌 수 있습니다.

<table>
<thead>
<tr>
<th width="152" nowrap>기능</th>
<th>기본</th>
<th>읽는 것</th>
<th>하는 일</th>
</tr>
</thead>
<tbody>
<tr><td nowrap>대화 시작 안내</td><td>🟢 켜짐</td><td>폴더의 파일</td><td>처음 안내, 모델 점검</td></tr>
<tr><td nowrap>상황 알림</td><td>⚪ 꺼짐</td><td>사용자의 말</td><td>맞는 스킬 제안</td></tr>
<tr><td nowrap>막힘 알림</td><td>⚪ 꺼짐</td><td>사용자의 말, 오류</td><td>방법 변경과 스킬 제안</td></tr>
</tbody>
</table>

각 기능은 이렇게 움직입니다.

<table>
<thead>
<tr>
<th width="152" nowrap>기능</th>
<th>자세한 동작</th>
</tr>
</thead>
<tbody>
<tr><td nowrap>대화 시작 안내</td><td>현재 폴더의 프로젝트 파일과 <code>CLAUDE.md</code>를 봅니다. 처음 한 번 <code>setup</code>을 안내하고, 2주마다 모델 점검을 제안하며, <code>brain</code>을 제안합니다.</td></tr>
<tr><td nowrap>상황 알림</td><td>"스킬 추천", "새 모델" 같은 말을 알아채면 맞는 스킬을 제안합니다.</td></tr>
<tr><td nowrap>막힘 알림</td><td>사용자의 말, 도구 오류, 고친 파일 경로를 봅니다. 같은 오류가 3번, 같은 파일 수정이 6번 나오거나, 답답하다는 말이나 같은 요청의 반복이 보이면 방법을 바꾸고 스킬을 제안합니다.</td></tr>
</tbody>
</table>

### 켜고 끄는 방법
- 상황 알림과 막힘 알림은 `setup`의 7번 항목으로 켭니다. 설정 폴더에 빈 파일 `annex-watch`가 만들어집니다.
- 대화 시작 안내와 상황 알림은 `annex-quiet` 파일을 두면 모두 꺼집니다.

### 개인정보와 안전
- **저장하는 것은** 횟수, 글을 잘게 쪼개 줄인 값(해시), 폴더 경로의 해시뿐입니다. 대화 글, 파일 내용, 오류 글은 저장하지 않습니다.
- 해시로 원문을 쉽게 되살릴 수는 없습니다. 다만 특정 문구를 말했는지 짐작하는 것까지 막지는 못합니다.
- 횟수 파일은 나만 읽을 수 있게 임시 폴더에 3일 동안 둡니다.
- 설정 폴더에는 빈 표시 파일 `annex-hello`, `annex-model-check`와 해시 목록 `annex-seen`이 만들어집니다.
- 인터넷에 연결하지 않고, 내 파일을 고치지 않으며, 작업을 막지 않습니다. `python3`가 필요합니다.

## 모델
기본 구성은 본 작업은 Sonnet, 조언은 Opus, 보조는 Haiku입니다. `sonnet`, `opus`, `haiku`는 별칭이라, Anthropic API에서는 새 모델이 나오면 따라서 바뀝니다. 원하면 특정 모델로 고정할 수도 있습니다. 이유와 선택지는 [모델 나눠 쓰기](wiki/concepts/모델-설정.md)에 있습니다. "모델 점검해 줘"라고 하면 설정을 공식 문서와 비교해서 읽기만 합니다.

## 지키는 원칙
- 설정은 확인받은 뒤에만 바꾸고, 고치기 전에 원본을 `.bak`으로 복사해 둡니다.
- 제안만 하고, 실행은 허락받은 뒤에 합니다.
- 외부 스킬은 자동으로 설치하지 않습니다. 내용을 읽고 알린 뒤 사용자가 정합니다.
- 비밀번호, 키, 개인정보, 고객 자료는 올리지 않습니다.

## 더 보기
- [설치 안내서](guide/README.md)
- [처음 30분 실습](guide/ONBOARDING.md)
- [AI와 사람이 한 방에서 대화하는 웹 채팅방](guide/skills/annex-onboarding/room/README.md) (agmsg 기반)

## 라이선스
[MIT](LICENSE)입니다. 저작권 표시와 라이선스 문구를 남기면 자유롭게 쓰고, 고치고, 나눌 수 있습니다.
