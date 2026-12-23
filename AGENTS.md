# 작업 규칙

## 지킬 것

- 파일을 서버로 보내는 코드, 분석 도구, CDN을 넣지 않는다. CSP를 풀어야 하는 라이브러리는 쓰지 않는다.
- 원본을 덮어쓰지 않는다. 결과는 언제나 새 파일이다.
- 기록과 오류 문구에 파일 내용을 넣지 않는다. 작업 기록의 파일 이름은 사용자가 설정에서 켰을 때만 남긴다.
- 외부 프로그램은 셸 없이, 허용 목록에 있는 인자만 넘겨 부른다.
- 화면 문구는 한국어와 영어를 함께 적는다(`L('한국어', 'English')`).
- 배포, 푸시, 기존 서비스 변경은 언니에게 먼저 묻는다.

## 도구를 더하거나 고칠 때

1. `packages/engines`에 처리 함수를, `packages/tools/src/<분류>.ts`에 정의를 쓴다. 화면은 손대지 않아도 된다.
2. 바깥 라이브러리는 `packages/engines`에서만 부른다. 첫 화면에 들어가지 않도록 `scripts/vite.shared.ts`의 `HEAVY`에 넣는다.
3. `tests/integration`에서 결과 **내용**을 확인하고, `tests/e2e/tools.spec.ts`의 `CASES`에 한 줄을, `packages/tools/src/samples.ts`에 예시를 더한다. 빠뜨리면 시험이 실패한다.
4. 잃는 것이 있으면 `notice`에 적고, 변환 중 알게 된 손실은 `ctx.note('warn', …)`로 알린다.
5. `npm run matrix`를 돌린다. 의존성이 바뀌었으면 `npm run licenses`도 돌린다.

## 끝내기 전에

```bash
npm run typecheck && npm test && npm run build && npm run test:e2e
```

Rust를 고쳤으면 `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`과 [앱 안 점검](docs/deploy.md#앱-안에서-모든-도구-점검)을 더한다.

## 디자인

`packages/ui/src/jds`는 `web/jisong-design`에서 복사한 것이다. 손으로 고치지 말고 `npm run sync:jds`를 쓴다. 장식용 그라데이션과 뜻 없는 배지는 넣지 않는다.
