# @jt/cleantext

CleanText 3.0.0의 순수 함수(EMR 글 정리, 검사 결과 읽기, 비식별화 보조)를 그대로 복사한 것이다. 도구 정의는 `packages/tools/src/medical.ts`에 있다.

- 여기서 고치지 않는다. CleanText에서 고치고 `npm run sync:cleantext`로 가져온다. `tests/integration/medical.test.ts`가 해시를 견준다.
- CleanText 저장소는 비공개지만, 여기 복사한 함수는 2026-12-23에 공개하기로 정했다. 다른 파일을 더 가져올 때는 다시 묻는다.
- 완전한 비식별화를 보장하지 않는다. 화면과 문서에서 이 말을 빼지 않는다.
