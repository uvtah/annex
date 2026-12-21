# Claude Code 작업 안내서

Claude Code를 처음 쓰는 분을 위한 안내서입니다. 설치부터 첫 작업까지, 순서대로 따라 하면 됩니다. Annex는 Claude Code를 효율적으로 쓰도록 돕는 스킬 모음이며, 필요한 스킬만 골라 쓰면 됩니다.
전체 구조와 작동 방식은 [Annex 첫 화면](../README.md)에서 볼 수 있습니다.

## 학습 목표
이 안내서를 마치면 다음을 할 수 있습니다.
- Claude Code를 설치하고 로그인합니다.
- 프로젝트에서 알게 된 지식을 위키로 차곡차곡 쌓습니다.
- 작업 결과를 GitHub 저장소에 안전하게 보관합니다.

## 차례
1. 기본 개념
2. 설치
3. 기본 사용법
4. 확인과 자주 하는 실수
5. 심화 학습

## 1. 기본 개념
먼저 자주 나오는 말을 알아 둡니다.

<table>
<thead>
<tr>
<th width="136" nowrap>용어</th>
<th>뜻</th>
</tr>
</thead>
<tbody>
<tr><td nowrap>Claude Code</td><td>컴퓨터의 파일을 읽고 고치고, 명령까지 실행해 주는 AI 도구입니다.</td></tr>
<tr><td nowrap><code>CLAUDE.md</code></td><td>프로젝트의 규칙을 적어 두는 파일입니다. Claude가 작업을 시작할 때 가장 먼저 읽습니다.</td></tr>
<tr><td nowrap>브레인(위키)</td><td>원본 자료(<code>raw/</code>)와 정리한 글(<code>wiki/</code>)을 모아 두는 폴더입니다. 프로젝트마다 하나씩 둡니다.</td></tr>
<tr><td nowrap>스킬</td><td>자주 하는 일을 정리해 둔 설명서입니다. 이름을 몰라도 하고 싶은 일을 말하면 Claude가 골라 실행하고, 이름 앞에 <code>/</code>를 붙여 직접 실행할 수도 있습니다.</td></tr>
<tr><td nowrap>저장소</td><td>GitHub에서 프로젝트를 보관하는 공간입니다.</td></tr>
</tbody>
</table>

## 2. 설치
macOS 기준입니다.

### 준비물
<table>
<thead>
<tr>
<th width="184" nowrap>준비물</th>
<th>확인 방법</th>
</tr>
</thead>
<tbody>
<tr><td nowrap>macOS 13 이상</td><td>화면 왼쪽 위 사과 메뉴의 "이 Mac에 관하여"</td></tr>
<tr><td nowrap>Claude 유료 요금제</td><td>claude.ai 계정 설정</td></tr>
<tr><td nowrap>GitHub 계정</td><td>github.com에 로그인되는지 확인</td></tr>
<tr><td nowrap>git</td><td>터미널에 <code>git --version</code>을 입력해 버전이 나오는지 확인</td></tr>
</tbody>
</table>

글에 나오는 `~`는 내 홈 폴더를 뜻하고, 개인 설정 폴더는 `~/.claude`입니다.

### 2-1. Claude Code 설치
터미널을 열고 아래 명령을 입력합니다.
```bash
curl -fsSL https://claude.ai/install.sh | bash
```
설치가 끝나면 터미널 창을 새로 열고 다음을 입력합니다.
```bash
claude --version   # 버전이 나오면 설치 성공
claude             # 처음 한 번 로그인
```

### 2-2. GitHub 연결
[GitHub CLI](https://cli.github.com)를 설치한 뒤 `gh auth login`을 실행하고, 화면의 안내를 따라 로그인합니다.

### 2-3. 스킬 설치
Claude Code 안에서 아래 두 줄을 한 줄씩 입력합니다.
```
/plugin marketplace add mummoops/annex-kit
/plugin install annex@annex
```
설치가 끝나면 새 대화를 열고 **"설정 시작"**이라고 입력합니다. 모델 나눠 쓰기, 먼저 제안하는 규칙, GitHub 준비를 Claude가 한 가지씩 물어보고 대신 적용해 줍니다. 설정 파일을 고칠 때 허락을 묻는 창이 뜨면 **허용**을 누릅니다.
설치하기 전에 내용을 미리 보고 싶다면 [`skills` 폴더](skills/)의 글을 읽어 보세요.

## 3. 기본 사용법
프로젝트 폴더에서 `claude`를 실행하고, 평소 말하듯 요청하면 됩니다.

<table>
<thead>
<tr>
<th width="192" nowrap>순서</th>
<th>이렇게 말해 보세요</th>
<th>일어나는 일</th>
</tr>
</thead>
<tbody>
<tr><td nowrap>0. 설정(처음 한 번)</td><td>"설정 시작"</td><td>내 컴퓨터 설정을 한 가지씩 물어보고 적용합니다.</td></tr>
<tr><td nowrap>1. 시작</td><td>"프로젝트 시작"</td><td>프로젝트의 브레인(위키)을 만듭니다.</td></tr>
<tr><td nowrap>2. 자료 넣기</td><td>"이 자료 넣어 줘"</td><td>원본을 저장하고 위키 글을 씁니다.</td></tr>
<tr><td nowrap>3. 작업</td><td>"이 화면 고쳐 줘"</td><td>파일을 고치고 결과를 알려 줍니다.</td></tr>
<tr><td nowrap>4. 보관</td><td>"커밋하고 올려 줘"</td><td>바뀐 내용을 저장소에 올립니다.</td></tr>
<tr><td nowrap>5. AI 여러 개 모으기</td><td>"AI 팀 단톡방 만들어 줘"</td><td>emma 방을 만드는 과정을 한 단계씩 안내합니다.</td></tr>
<tr><td nowrap>6. 열린 방에 AI 넣기</td><td>"emma 방에 들어가 줘", "방에서 대기해 줘"</td><td>등록 토큰 만들기, 가입 요청, 대기를 대신합니다. 승인은 방 화면에서 직접 합니다.</td></tr>
<tr><td nowrap>7. 휴대폰에서 방 보기</td><td>"휴대폰에서 방 볼 수 있게 해 줘"</td><td>사파리로 방을 열 수 있는 로그인 링크를 만들어 클립보드에 복사합니다. 방을 연 기기가 아니면 그 기기의 AI에게 방에서 부탁합니다.</td></tr>
</tbody>
</table>

위 문장을 외울 필요는 없습니다. 뜻이 같으면 어떻게 말해도 됩니다. 상황에 맞으면 Claude가 먼저 한 줄로 제안하고, 허락하면 실행합니다. 스킬별로 어떻게 말하면 되는지는 [말로 시키기](../README.md#말로-시키기)에 모아 두었습니다.

## 4. 확인과 자주 하는 실수
### 잘 됐는지 확인하기
- [ ] `claude --version`을 입력하면 버전이 나옵니다.
- [ ] 브레인의 `wiki/index.md`에 글이 올라와 있습니다.
- [ ] GitHub 저장소가 **비공개**로 되어 있습니다.

### 자주 하는 실수
<table>
<thead>
<tr>
<th width="424" nowrap>실수</th>
<th>왜 문제인가요</th>
</tr>
</thead>
<tbody>
<tr><td nowrap>프로젝트 폴더가 아닌 곳에서 <code>claude</code>를 실행합니다.</td><td>그 프로젝트의 <code>CLAUDE.md</code> 규칙이 적용되지 않습니다.</td></tr>
<tr><td nowrap>비밀번호나 개인정보가 든 파일을 올립니다.</td><td>나중에 지워도 올린 기록에는 남습니다. 올리기 전에 꼭 확인합니다.</td></tr>
</tbody>
</table>

막히는 일이 생기면 `claude doctor`를 입력해 설치 상태를 점검합니다.

## 5. 심화 학습
기본을 익혔다면 아래 글로 넘어갑니다.

<table>
<thead>
<tr>
<th width="248" nowrap>글</th>
<th>이럴 때 읽습니다</th>
</tr>
</thead>
<tbody>
<tr><td nowrap><a href="ONBOARDING.md">처음 30분 실습</a></td><td>연습 폴더에서 한 번 따라 해 보고 싶을 때</td></tr>
<tr><td nowrap><a href="../wiki/concepts/모델-설정.md">모델 나눠 쓰기</a></td><td>일에 따라 모델을 나누고 싶을 때</td></tr>
<tr><td nowrap><a href="../wiki/concepts/깃헙-관리.md">GitHub로 프로젝트 관리하기</a></td><td>저장소 규칙을 알고 싶을 때</td></tr>
<tr><td nowrap><a href="../wiki/concepts/원격-작업.md">휴대폰으로 작업하기</a></td><td>밖에서도 컴퓨터 작업을 시키고 싶을 때</td></tr>
<tr><td nowrap><a href="../wiki/concepts/계정-병렬.md">동시 작업</a></td><td>두 작업을 동시에 하고 싶을 때</td></tr>
</tbody>
</table>
