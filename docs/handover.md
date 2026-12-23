# 인계 문서

이 저장소를 처음 여는 사람이나 에이전트가 바로 이어서 일할 수 있게 적는다. 규칙은 [AGENTS.md](../AGENTS.md), 구조는 [ARCHITECTURE.md](../ARCHITECTURE.md), 지나온 일은 [개발 일지](dev-journal.md)에 있다.

## 지금 상태

- 2.0은 로컬 가지 `v2`에만 있다. `main`과 원격, 배포된 주소는 0.1.0 그대로다.
- `release/`에 2.0.0 DMG 두 개가 있다(저장소에는 올리지 않는다).
- 로컬 가지 `backup/before-email-change`에는 예전 이메일이 든 기록이 있다. **밀어 올리지 않는다.**

## 언니가 정할 일

1. **CleanText 코드를 공개할지.** 툴박스 저장소는 공개이고 CleanText는 비공개다. `v2`를 밀어 올리면 `packages/cleantext`의 함수 네 파일이 공개된다. 빼려면 커밋 `8c4d75a`(의료 텍스트 도구)와 뒤에서 그 파일을 고친 부분을 걷어 내야 한다. 다른 기능은 여기에 기대지 않는다.
2. `main`에 합치고 배포할지. 순서는 [배포 안내](deploy.md)를 따른다.
3. 앱을 다른 사람에게 나눠 줄지. 그렇다면 Developer ID 인증서가 필요하다.

## 다 된 것, 덜 된 것

| 항목 | 상태 | 남은 것 |
| --- | --- | --- |
| 처음 52개 도구 점검과 고치기 | 됨 | [도구별로 남은 것](audit/tools-52.md) |
| PDF Studio | 됨 | 양식 채우기, 책갈피를 화면에서 고치기(도구로는 된다) |
| Document Studio | 됨 | 서식까지 보이는 편집기는 만들지 않았다. 마크다운 편집과 빠른 미리보기다 |
| 자동화 Studio와 큐 | 됨 | 큐는 창을 닫으면 사라진다 |
| 폴더 자동 처리 | 됨 (Mac 앱) | 하위 폴더, 앱을 꺼 둔 동안의 처리(다시 켜면 이어서 한다) |
| AI 자료 준비 Studio | 됨 | 토큰 수는 어림값이고 임베딩은 만들지 않는다 |
| 큰 파일 | 일부 됨 | 문서, PDF, 이미지, Excel 엔진은 파일을 통째로 올린다 |
| BookFrame | 됨 (Mac 앱, 명령줄) | 웹은 원고 꾸러미까지만 |
| CleanText | 됨 | 위의 공개 여부 |
| Finder | 빠른 동작으로 열기까지 됨 | Finder에서 워크플로우를 골라 바로 돌리기, Share Extension |
| 서명과 공증 | 안 됨 | 인증서가 없다. 설정 자리는 준비돼 있다 |
| Intel판 | Rosetta에서만 확인 | 실제 Intel Mac |
| Safari, Firefox | 확인하지 않음 | 시험 설정 |

## 시험

| 시험 | 부르는 법 | 걸리는 시간 |
| --- | --- | --- |
| 타입 | `npm run typecheck` | 몇 초 |
| 단위, 통합, 성질, 망가뜨리기, 보안 | `npm test` | 40초 |
| 화면 (배포와 같은 CSP) | `npm run build && npm run test:e2e` | 1분 30초 |
| Rust | `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` | 처음 30초, 그 뒤 몇 초 |
| 앱 안 | `npm run selftest -w @jt/desktop` (`-- --quick`, `-- --intel`) | 3~4분 |
| 성능 | `npm run bench`, `bench:large`, `bench:web` | 각각 1분 안쪽 |

## 알아 두면 덜 헤매는 것

- 도구 파일은 한 줄이 길다. `//` 주석을 줄 끝에 붙이면 뒤의 코드가 주석이 된다. 줄 위에 적는다.
- `JobQueue`에 일을 넣으면 구독자가 그 자리에서 불린다. 넣은 일의 번호를 받기 전에 구독하지 않는다.
- PDF를 고치는 도구는 `editable`이나 `signed`로 열어 서명 알림을 빠뜨리지 않는다.
- 새 Rust 명령이 경로를 받으면 반드시 `Access`로 확인한다. 화면에서 온 경로는 믿지 않는다.
- 작업자에 큰 라이브러리를 직접 `import`하지 않는다. `e2e/app`이 묶음 크기를 본다.
- 어려운 시험 자료는 `npx tsx scripts/golden.ts`로 다시 만든다. 실제 문서나 환자 자료를 넣지 않는다.
