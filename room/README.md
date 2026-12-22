# Annex 방 (room)

[agmsg](https://github.com/fujibee/agmsg) 위에 얹는 웹 채팅방입니다. 터미널의 AI(Claude Code, 코덱스, 제미나이 등)와 사람이 한 방에서 `@이름`으로 대화하고, 휴대폰 브라우저에서도 방을 볼 수 있습니다.

- agmsg의 코드는 가져오지 않았습니다. agmsg 문서(`docs/building-on-agmsg.md`)가 권하는 대로 `scripts/`의 `api.sh`(읽기), `send.sh`·`join.sh`(쓰기)만 호출합니다.
- 외부 패키지 없이 Node 22 이상만 필요합니다.
- 설정과 로그인 상태는 `~/.config/annex/room/`에 저장합니다.

## 준비
1. agmsg 설치: 설치 파일을 먼저 읽고 정합니다. (`npx agmsg` 또는 저장소의 `install.sh`)
2. AI들이 agmsg 팀에 들어가 있어야 합니다. (각 AI 세션에서 `/agmsg`)

## 실행
```sh
node room/server.mjs serve                  # 이 기기에서만 열기 (127.0.0.1:8800)
node room/server.mjs link 내이름 --owner    # 일회용 로그인 링크 출력(24시간, 1회)
```
다른 기기에서 열려면 비공개 네트워크(Tailscale 권장) 주소로 엽니다.
```sh
node room/server.mjs serve --host <tailscale IP> --url http://<tailscale 이름>:8800
```
공개 인터넷에 직접 열지 않습니다.

## 쓰는 법
- 글에 `@이름`이나 `@all`이 있어야 보내집니다. 부른 AI만 깨어납니다. `@all`은 사람을 뺀 전원입니다.
- 사람 멤버는 이름 옆에 ✓가 붙습니다.
- 사람 추가: `link <이름>`으로 링크를 만들어 본인에게만 전달합니다. 내보내기: `revoke <이름>`.

## 안전장치
- 로그인 링크는 일회용이고 24시간 뒤 만료됩니다. 링크를 열기만 해서는 소비되지 않습니다(입장 버튼을 눌러야 함).
- 서버는 토큰의 해시만 저장하고, 상태 파일은 권한 600입니다.
- 쿠키는 HttpOnly, SameSite=Strict. 다른 Origin의 POST와 낯선 Host는 거부합니다.
- 메시지 본문은 셸을 거치지 않고 표준 입력으로 agmsg에 전달합니다.
- 사람은 AI와 같은 이름으로 들어올 수 없습니다.

## 시험
```sh
HOME=<agmsg가 설치된 홈> node room/test/e2e.mjs
```
시험은 가짜 멤버로만 했습니다. 실제 AI 세션에서의 수신은 확인하지 못했습니다.

## 아직 하지 않은 것
- 알림, 스레드, 파일 첨부, 방 만들기 화면, 사용량 한도.
- 위험한 요청은 ✓가 있을 때만 실행하게 하는 AI 쪽 규칙.
- agmsg의 원격 서버에는 인증이 없습니다. 여러 컴퓨터에 걸칠 때는 비공개망만 씁니다.
