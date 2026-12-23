# 도구 현황

`npm run matrix`로 만드는 파일이다. 도구 정의(`packages/tools/src`)를 고친 뒤 다시 만든다.

- ✅ 모두 됨 · 🔶 제한이 있음 · ❌ 안 됨
- 통합 시험은 Node에서 실제 파일을 변환해 내용을 확인하고, 화면 시험은 배포와 같은 보안 설정의 Chrome에서 돌린다. macOS 앱 시험은 실제 .app 안에서 모든 도구를 돌린다(방법은 [배포 안내](docs/deploy.md)).

## 문서 변환

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 1 | Word → Markdown | `docx-to-md` | docx | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 2 | Markdown → Word | `md-to-docx` | md · 붙여넣기 | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 3 | Markdown → HTML | `md-to-html` | md · 붙여넣기 | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 4 | HTML → Markdown | `html-to-md` | html · 붙여넣기 | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 5 | Markdown → PDF | `md-to-pdf` | md · 붙여넣기 | Pandoc + Typst | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 6 | Markdown → EPUB | `md-to-epub` | md · 붙여넣기 | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 7 | EPUB → Markdown | `epub-to-md` | epub | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 8 | Word → HTML | `docx-to-html` | docx | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 9 | 문서 메타데이터 편집 | `doc-metadata` | docx, epub, md | fflate | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 10 | 문서 일괄 변환 | `doc-batch` | md, docx, html, epub, txt | Pandoc + Typst | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## PDF

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 11 | PDF 병합 | `pdf-merge` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 12 | PDF 분할 | `pdf-split` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 13 | PDF 회전 | `pdf-rotate` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 14 | PDF 압축 | `pdf-compress` | pdf | pdf-lib + mozjpeg | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 15 | PDF 페이지 추출 | `pdf-extract` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 16 | PDF → 이미지 | `pdf-to-image` | pdf | PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 17 | PDF 텍스트 추출 | `pdf-to-text` | pdf | PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 18 | OCR (글자 인식) | `pdf-ocr` | pdf, png, jpeg, webp, heic, tiff, bmp, avif | Tesseract / Apple Vision | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 19 | PDF 메타데이터 제거 | `pdf-clean-metadata` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 20 | 이미지 → PDF | `image-to-pdf` | png, jpeg, webp, avif, gif, svg, bmp, heic, tiff | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## 이미지

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 21 | 이미지 포맷 변환 | `image-convert` | png, jpeg, webp, avif, gif, bmp, heic, tiff, svg | jSquash (mozjpeg, libwebp, libaom) | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 22 | 이미지 압축 | `image-compress` | png, jpeg, webp, avif, gif, bmp, heic, tiff | mozjpeg, libwebp, OxiPNG | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 23 | 이미지 크기 조절 | `image-resize` | png, jpeg, webp, avif, gif, bmp, heic, tiff, svg | jSquash resize (Lanczos3) | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 24 | EXIF 조회·제거 | `image-exif` | jpeg, png, webp, heic, avif, tiff | exifr | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 25 | SVG → PNG | `svg-to-png` | svg · 붙여넣기 | resvg | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 26 | 이미지 크롭 | `image-crop` | png, jpeg, webp, avif, gif, bmp, heic, tiff, svg | jSquash | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 27 | 파비콘 생성 | `favicon` | png, jpeg, webp, avif, gif, bmp, heic, tiff, svg | jSquash | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |

## 텍스트

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 28 | 텍스트 클리너 | `text-cleaner` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | jCloud text cleaner | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 29 | 글자 수 세기 | `text-count` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | Intl.Segmenter | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 30 | 텍스트 정규화 | `text-normalize` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 31 | 텍스트 비교 | `text-diff` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | jsdiff | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 32 | 정규표현식 테스트 | `regex-test` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | JavaScript RegExp | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 33 | Markdown 미리보기 | `markdown-preview` | md, txt · 붙여넣기 | marked + sanitize-html | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 34 | 중복 줄 제거 | `dedupe-lines` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 35 | 줄바꿈 정리 | `line-breaks` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 36 | Unicode 정규화 | `unicode-normalize` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | String.normalize | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## 데이터

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 37 | CSV ↔ JSON | `csv-json` | csv, tsv, json · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 38 | Excel ↔ CSV | `excel-csv` | xlsx, csv, tsv | ExcelJS | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 39 | JSON ↔ YAML | `json-yaml` | json, yaml · 붙여넣기 | yaml | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 40 | JSON 검증·포맷 | `json-format` | json, txt · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 41 | CSV 미리보기 | `csv-preview` | csv, tsv, xlsx · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 42 | 중복 데이터 제거 | `dedupe-rows` | csv, tsv · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 43 | 표 → Markdown | `table-to-markdown` | csv, tsv, xlsx, txt · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 44 | TSV ↔ CSV | `tsv-csv` | tsv, csv, txt · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 45 | n빵 정산 | `settlement` | 입력란 | jCloud settlement | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## 파일·개발

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 46 | QR 코드 생성 | `qr-code` | txt · 붙여넣기 | qrcode | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 47 | Base64 변환 | `base64` | 모든 파일 · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 48 | URL 변환 | `url-encode` | txt · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 49 | 해시 생성 | `hash` | 모든 파일 · 붙여넣기 | hash-wasm | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 50 | ZIP 압축 | `zip-create` | 모든 파일 | fflate | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 51 | ZIP 풀기 | `zip-extract` | zip | fflate + guard | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 52 | 파일명 일괄 변경 | `batch-rename` | 모든 파일 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## 🔶인 까닭

- **이미지 도구 (웹, CLI)**: PNG, JPEG, WebP, AVIF, SVG는 어디서나 같다. HEIC와 TIFF는 읽는 쪽이 지원해야 해서 macOS 앱과 Safari에서만 열린다. GIF와 BMP는 모든 브라우저와 앱에서 열리고 CLI에서는 안 된다.
- **OCR (웹, CLI)**: Tesseract를 쓴다. macOS 앱은 더 정확한 Apple Vision을 쓰고, 원하면 Tesseract로 바꿀 수 있다.

## 잃을 수 있는 것

| 도구 | 설명 |
| --- | --- |
| Word → Markdown | 글과 구조는 옮기지만 글꼴·색·쪽 배치 같은 Word 서식은 빠집니다. 빠진 것은 변환 뒤 알려 드립니다. |
| HTML → Markdown | 스크립트, 양식, 레이아웃은 빠지고 본문만 옮깁니다. 인터넷에 있는 그림은 내려받지 않습니다. |
| EPUB → Markdown | DRM이 걸린 책은 열 수 없습니다. 책의 디자인은 빠지고 글과 그림만 옮깁니다. |
| Word → HTML | 글과 구조는 옮기지만 글꼴·색·쪽 배치 같은 Word 서식은 빠집니다. 빠진 것은 변환 뒤 알려 드립니다. |
| 문서 메타데이터 편집 | 본문과 서식은 건드리지 않고 문서 정보만 바꿉니다. 고칠 때 빈칸은 원래 값을 그대로 둡니다. |
| 문서 일괄 변환 | 원본과 같은 형식의 파일은 그대로 건너뜁니다. |
| PDF 병합 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 분할 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 회전 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 압축 | 글자와 도형만 있는 PDF는 거의 줄지 않습니다. CMYK 그림은 색이 틀어지지 않게 건드리지 않습니다. |
| PDF 페이지 추출 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 텍스트 추출 | 스캔한 PDF에는 글자가 없습니다. 그럴 때는 OCR을 쓰세요. 다단 편집과 표는 순서가 섞일 수 있습니다. |
| OCR (글자 인식) | 웹에서는 Tesseract를, macOS 앱에서는 정확도가 더 높은 Apple Vision을 씁니다. 손글씨와 흐린 사진은 틀릴 수 있으니 꼭 확인하세요. |
| PDF 메타데이터 제거 | 본문에 적힌 이름이나 그림 속 글자는 지우지 않습니다. 검은 상자로 가린 글자도 밑에 남아 있을 수 있습니다. |
| 이미지 포맷 변환 | 회전 정보는 실제 화소에 반영하고, 색상 프로파일은 유지하며, EXIF·GPS는 지웁니다. 움직이는 그림은 첫 장면만 씁니다. |
| 이미지 압축 | PNG는 화질 손실 없이 줄입니다. 더 줄이려면 WebP를 고르세요. 오히려 커지면 원본 화질을 그대로 돌려줍니다. |
| 이미지 크기 조절 | 회전 정보는 실제 화소에 반영하고, 색상 프로파일은 유지하며, EXIF·GPS는 지웁니다. 움직이는 그림은 첫 장면만 씁니다. |
| EXIF 조회·제거 | JPEG·PNG·WebP는 화소를 다시 압축하지 않고 정보만 지웁니다. HEIC·AVIF·TIFF는 PNG로 저장합니다. 색상 프로파일과 회전 방향은 남깁니다. |
| SVG → PNG | 글꼴은 내장 Pretendard로 그립니다. 다른 글꼴을 쓴 글자는 윤곽선으로 바꿔 두세요. 인터넷에 있는 그림은 불러오지 않습니다. |
| 이미지 크롭 | 회전 정보는 실제 화소에 반영하고, 색상 프로파일은 유지하며, EXIF·GPS는 지웁니다. 움직이는 그림은 첫 장면만 씁니다. |
| 정규표현식 테스트 | 너무 오래 걸리는 패턴은 5초 뒤 자동으로 멈춥니다. |
| Markdown 미리보기 | 스크립트와 인터넷 그림은 불러오지 않습니다. |
| Excel ↔ CSV | 값만 옮깁니다. 수식, 서식, 차트는 빠집니다. |
| JSON ↔ YAML | YAML의 주석과 앵커는 JSON으로 옮길 수 없습니다. |
| 해시 생성 | MD5와 SHA-1은 파일이 같은지 볼 때만 쓰세요. 보안 용도로는 약합니다. |

## 준비된 워크플로우

| 이름 | id | 단계 |
| --- | --- | --- |
| Word 원고 → 전자책 | `word-to-ebook` | Word → Markdown → 텍스트 정규화 → Markdown → EPUB |
| PDF 텍스트 모음 → ZIP | `pdf-text-zip` | PDF 텍스트 추출 → ZIP 압축 |
| 사진 묶음 → 웹용 WebP | `photos-for-web` | 이미지 크기 조절 → 이미지 포맷 변환 → EXIF 조회·제거 |
| CSV 중복 제거 → JSON | `csv-clean-json` | 중복 데이터 제거 → CSV ↔ JSON |
| 원고 → Word와 HTML 동시 출력 | `manuscript-docx-html` | Markdown → Word → Markdown → HTML (처음 파일에서) |
