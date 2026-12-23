# 지송 툴박스

문서, PDF, 이미지, 텍스트, 데이터 파일을 다루는 93개 도구와 네 개의 Studio(PDF, 문서, 자동화, AI 자료 준비)를 한곳에 모았다. **파일은 브라우저나 Mac 안에서만 처리하고 서버로 보내지 않는다.** 가입도, 서버도 없다.

- **웹 앱**: `toolbox.jisong.dev` (지금은 0.1.0이 올라가 있고 2.0은 배포 전). 엔진을 한 번 받아 두면 인터넷 없이도 쓴다.
- **macOS 앱**: 같은 화면에 폴더 단위 처리, 결과 폴더, Finder 빠른 동작, 메뉴 막대, 폴더 자동 처리, 기존 Pandoc과 BookFrame, Apple 글자 인식이 더해진다.
- **명령줄 `jt`**: 같은 엔진으로 자동화한다.

도구마다 되는 환경은 [TOOL_MATRIX.md](TOOL_MATRIX.md), 쓰는 법은 [docs/manual.md](docs/manual.md)에 있다.

## 시작하기

Node 22 이상이 필요하다.

```bash
npm install
npm run assets        # 엔진과 글꼴 준비 (처음 한 번, 글꼴 5개는 원 저장소에서 받아 해시를 확인)
npm run dev           # 웹 앱 http://127.0.0.1:5180
```

| 명령 | 하는 일 |
| --- | --- |
| `npm run build` | 웹 앱 → `apps/web/dist` |
| `npm run build:cli` | 명령줄 → `apps/cli/dist/jt.mjs` |
| `npm run build:desktop` | macOS 앱과 DMG (Rust 필요) |
| `npm run typecheck` | 타입 검사 |
| `npm test` | 단위 시험과 통합 시험 |
| `npm run test:e2e` | Chrome 화면 시험 (`npm run build` 먼저) |
| `npm run matrix` / `npm run licenses` | 도구 현황표 / 라이선스 고지 다시 만들기 |
| `npm run audit` | 처음 52개 도구의 점검 보고서 다시 만들기 |
| `npm run bench` / `bench:large` / `bench:web` | 성능 재기 |

## 문서

- [설명서](docs/manual.md) · [배포와 macOS 앱 빌드](docs/deploy.md) · [유지보수](docs/maintenance.md)
- [바뀐 것](CHANGELOG.md) · [1.x에서 옮기기](MIGRATION_GUIDE.md) · [앞으로](ROADMAP.md)
- 점검: [도구 52개](docs/audit/tools-52.md) · [보안](docs/audit/security.md) · [성능](docs/audit/performance.md) · [기준선](docs/audit/baseline.md)
- 이어서 개발할 때: [인계 문서](docs/handover.md) · [개발 일지](docs/dev-journal.md)
- [구조와 가능 여부 검토](ARCHITECTURE.md) · [도구 현황](TOOL_MATRIX.md) · [작업 규칙](AGENTS.md)

## 라이선스

[GPL-2.0-or-later](LICENSE). 내장 Pandoc이 GPL-2.0-or-later라 저장소도 같은 라이선스로 낸다. 들어 있는 다른 저작물은 `apps/web/public/THIRD_PARTY_NOTICES.txt`에 있다.
