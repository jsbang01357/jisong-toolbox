# 지송 툴박스

문서, PDF, 이미지, 텍스트, 데이터 파일을 다루는 52개 도구를 한곳에 모았다. **파일은 브라우저나 Mac 안에서만 처리하고 서버로 보내지 않는다.** 가입도, 서버도 없다.

- **웹 앱**: `toolbox.jisong.dev` (아직 배포 전). 엔진을 한 번 받아 두면 인터넷 없이도 쓴다.
- **macOS 앱**: 같은 화면에 폴더 단위 처리, 결과 폴더, Finder 빠른 동작, 메뉴 막대, 기존 Pandoc, Apple 글자 인식이 더해진다.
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

## 문서

- [설명서](docs/manual.md) · [배포와 macOS 앱 빌드](docs/deploy.md) · [유지보수](docs/maintenance.md)
- [구조와 가능 여부 검토](ARCHITECTURE.md) · [도구 현황](TOOL_MATRIX.md) · [작업 규칙](AGENTS.md)

## 라이선스

내장 Pandoc은 GPL-2.0-or-later다. 이 앱을 다른 사람에게 배포한다면(웹 공개 포함) 저장소 전체도 GPL과 맞는 라이선스로 내는 것이 안전하다. 아직 이 저장소의 라이선스는 정하지 않았다. 들어 있는 다른 저작물은 `apps/web/public/THIRD_PARTY_NOTICES.txt`에 있다.
