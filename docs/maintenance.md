# 유지보수

## 정기적으로

- `npm outdated`를 보고 한 번에 하나씩 올린다. 올린 뒤 전체 시험을 돌린다.
- 특히 조심할 것:

| 라이브러리 | 확인할 것 |
| --- | --- |
| `pandoc-wasm` | 통합 시험의 문서 변환. 내장과 설치판의 결과 비교 |
| `@myriaddreamin/typst-ts-web-compiler` | 빌드가 "접착 코드가 바뀌었습니다"로 멈추면 `typstWithoutEval`을 고친다 |
| `pdfjs-dist` | `npm run assets`를 다시 돌려 CMap과 글꼴을 맞춘다 |
| `@jsquash/*` | 모든 형식의 읽기와 쓰기 |

엔진 파일은 이미 있으면 다시 만들지 않는다. 엔진 패키지를 올렸으면 `assets/engines`에서 그 파일을 지우고 `npm run assets`를 돌린다. 주소에 해시가 붙으므로 쓰는 사람의 캐시는 알아서 바뀐다.

`npm audit`가 `exceljs` 아래의 `unzipper`와 `uuid`를 지적한다. 툴박스는 exceljs의 브라우저판만 쓰고 여기에는 `unzipper`가 들어가지 않으며, ZIP은 `packages/engines/src/zip.ts`가 직접 푼다. `npm audit fix --force`는 exceljs를 1.7로 되돌리므로 쓰지 않는다.

## 판 올리기

`package.json`, `apps/desktop/src-tauri/tauri.conf.json`, `apps/desktop/src-tauri/Cargo.toml`의 `version`을 함께 바꾼다.

## 문제가 생기면

| 증상 | 볼 곳 |
| --- | --- |
| 웹에서 도구 하나만 안 됨 | 콘솔의 CSP 오류. 라이브러리가 `eval`을 새로 쓰는지 확인 |
| 빌드가 `MISSING_EXPORT`로 멈춤 | `scripts/vite.shared.ts`의 빈 모듈 목록에 이름을 더한다 |
| 새 판이 안 보임 | 서비스 워커가 다음에 열 때 바꾼다. 새로 고침을 한 번 더 한다 |
| 앱이 "손상되었다"고 나옴 | 서명 문제. [배포 안내](deploy.md#서명과-공증) |
| 설치된 Pandoc 결과가 이상함 | 설정에서 내장 엔진으로 바꿔 비교 |

## 알려진 제한

- 큰 파일은 메모리에 통째로 올린다. 앱은 파일당 1GB, 이미지는 1억 화소까지다.
- Intel판을 Rosetta로 돌리면 Apple 글자 인식이 되지 않는다. 자동 설정에서는 Tesseract로 넘어가고 알린다. 실제 Intel Mac에서는 아직 확인하지 못했다.
- 웹에서 탭 두 개를 열고 설정을 함께 바꾸면 나중에 바꾼 것이 남는다.
