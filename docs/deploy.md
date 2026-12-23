# 배포와 macOS 앱 빌드

## 웹 앱 (Cloudflare Workers 정적 자산)

서버 코드가 없고 `apps/web/dist`만 올린다. 설정은 `apps/web/wrangler.jsonc`에 있다. 첫 배포에서 `toolbox.jisong.dev`가 custom domain으로 연결된다.

```bash
npm run assets && npm run licenses && npm run build
npm run test:e2e
cd apps/web && npx wrangler deploy
```

확인할 것:

1. `https://toolbox.jisong.dev`에서 Word → Markdown을 한 번 해 본다.
2. 개발자 도구에서 응답 헤더에 `content-security-policy`가 있는지 본다.
3. **그다음에** jisong_cloud를 배포한다. 거꾸로 하면 jCloud의 툴박스 링크가 잠시 끊긴다.

되돌리기는 `npx wrangler rollback`이다. 저장된 데이터가 없어 다른 조치가 필요 없다.

## macOS 앱

Rust(`rustup`)와 Command Line Tools가 필요하다. Xcode 전체는 없어도 된다.

```bash
npm run build:desktop
```

- `apps/desktop/src-tauri/target/release/bundle/macos/Jisong Toolbox.app`
- `apps/desktop/src-tauri/target/release/bundle/dmg/`

Intel용은 `rustup target add x86_64-apple-darwin` 뒤 `npm run build -w @jt/desktop -- --target x86_64-apple-darwin`으로 따로 만든다.

### 서명과 공증

지금은 임시 서명(ad-hoc)이다. 만든 Mac에서는 바로 열리지만, 다른 Mac으로 옮기면 Gatekeeper가 막는다. 나눠 주려면 Apple Developer Program의 **Developer ID Application** 인증서가 필요하다.

1. `tauri.conf.json`의 `signingIdentity`를 그 인증서 이름으로 바꾼다.
2. `APPLE_ID`, `APPLE_PASSWORD`(앱 암호), `APPLE_TEAM_ID` 환경 변수를 넣고 빌드하면 Tauri가 공증까지 한다. 저장소에 적지 않는다.

## 앱 안에서 모든 도구 점검

점검용 앱은 이름과 저장소가 따로라 쓰던 앱과 섞이지 않는다.

```bash
npm run selftest -w @jt/desktop
```

실제 .app 안에서 도구 52개, 설치된 Pandoc, Apple 글자 인식, 워크플로우, 파일 권한, 저장을 돌리고 `SELFTEST OK`를 찍는다.
