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
| 11 | 문서 형식 바꾸기 (모든 형식) | `doc-convert` | md, docx, html, epub, txt, odt, rtf, tex, adoc, rst, org, textile, xml, opml, typ, pptx, ipynb, json · 붙여넣기 | Pandoc + Typst | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 12 | 원고 합치기 | `doc-merge` | md, docx, html, epub, txt, odt, rtf, tex, adoc, rst, org, textile, xml, opml, typ, pptx, ipynb | Pandoc + Typst | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 13 | 원고 나누기 | `doc-split` | md, docx, html, epub, txt, odt, rtf, tex, adoc, rst, org, textile, xml, opml, typ, pptx, ipynb | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 14 | 문서 구조 점검 | `doc-check` | md, docx, html, epub, txt, odt, rtf, tex, adoc, rst, org, textile, xml, opml, typ, pptx, ipynb · 붙여넣기 | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 15 | 문서 비교 | `doc-compare` | md, docx, html, epub, txt, odt, rtf, tex, adoc, rst, org, textile, xml, opml, typ, pptx, ipynb, pdf | Pandoc + jsdiff | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 16 | 참고문헌 점검 | `bib-check` | bib, json, md, docx, tex, html, odt, rst, org, typ | Pandoc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 17 | 참고문헌 형식 바꾸기 | `bib-convert` | bib, json | Pandoc citeproc | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 18 | 책 조판 (BookFrame) | `book-typeset` | md, docx, txt | BookFrame | 🔶 | ✅ | ✅ | 통합 · 화면 · macOS |

## PDF

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 19 | PDF 병합 | `pdf-merge` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 20 | PDF 분할 | `pdf-split` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 21 | PDF 회전 | `pdf-rotate` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 22 | PDF 압축 | `pdf-compress` | pdf | pdf-lib + mozjpeg | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 23 | PDF 페이지 추출 | `pdf-extract` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 24 | PDF → 이미지 | `pdf-to-image` | pdf | PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 25 | PDF 텍스트 추출 | `pdf-to-text` | pdf | PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 26 | OCR (글자 인식) | `pdf-ocr` | pdf, png, jpeg, webp, heic, tiff, bmp, avif | Tesseract / Apple Vision | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 27 | PDF 메타데이터 제거 | `pdf-clean-metadata` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 28 | 이미지 → PDF | `image-to-pdf` | png, jpeg, webp, avif, gif, svg, bmp, heic, tiff | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 29 | PDF 쪽 정리 | `pdf-organize` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 30 | PDF 자르기 | `pdf-crop` | pdf | pdf-lib + PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 31 | PDF 쪽 크기 통일 | `pdf-resize` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 32 | PDF 쪽 번호·머리말·꼬리말 | `pdf-header-footer` | pdf | Typst + pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 33 | PDF 워터마크 | `pdf-watermark` | pdf | Typst + pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 34 | PDF 메모 넣기 | `pdf-annotate` | pdf | pdf-lib + Typst | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 35 | PDF 책갈피 | `pdf-bookmarks` | pdf | pdf-lib + PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 36 | PDF 문서 정보 고치기 | `pdf-metadata` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 37 | PDF 그림 꺼내기 | `pdf-extract-images` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 38 | PDF 첨부 파일 꺼내기 | `pdf-attachments` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 39 | 검색되는 PDF 만들기 | `pdf-searchable` | pdf | Tesseract / Apple Vision | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 40 | 스캔 PDF 바로잡기 | `pdf-deskew` | pdf | PDF.js + pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 41 | PDF 비교 | `pdf-compare` | pdf | PDF.js + jsdiff | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 42 | PDF 암호 걸기 | `pdf-protect` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 43 | PDF 암호 풀기 | `pdf-unlock` | pdf | pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 44 | PDF 점검 | `pdf-inspect` | pdf | pdf-lib + PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 45 | PDF 가리기 (완전 삭제) | `pdf-redact` | pdf | PDF.js + pdf-lib | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## 이미지

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 46 | 이미지 포맷 변환 | `image-convert` | png, jpeg, webp, avif, gif, bmp, heic, tiff, svg | jSquash (mozjpeg, libwebp, libaom) | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 47 | 이미지 압축 | `image-compress` | png, jpeg, webp, avif, gif, bmp, heic, tiff | mozjpeg, libwebp, OxiPNG | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 48 | 이미지 크기 조절 | `image-resize` | png, jpeg, webp, avif, gif, bmp, heic, tiff, svg | jSquash resize (Lanczos3) | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 49 | EXIF 조회·제거 | `image-exif` | jpeg, png, webp, heic, avif, tiff | exifr | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 50 | SVG → PNG | `svg-to-png` | svg · 붙여넣기 | resvg | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 51 | 이미지 크롭 | `image-crop` | png, jpeg, webp, avif, gif, bmp, heic, tiff, svg | jSquash | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |
| 52 | 파비콘 생성 | `favicon` | png, jpeg, webp, avif, gif, bmp, heic, tiff, svg | jSquash | 🔶 | ✅ | 🔶 | 통합 · 화면 · macOS |

## 텍스트

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 53 | 텍스트 클리너 | `text-cleaner` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | jCloud text cleaner | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 54 | 글자 수 세기 | `text-count` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | Intl.Segmenter | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 55 | 텍스트 정규화 | `text-normalize` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 56 | 텍스트 비교 | `text-diff` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | jsdiff | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 57 | 정규표현식 테스트 | `regex-test` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | JavaScript RegExp | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 58 | Markdown 미리보기 | `markdown-preview` | md, txt · 붙여넣기 | marked + sanitize-html | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 59 | 중복 줄 제거 | `dedupe-lines` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 60 | 줄바꿈 정리 | `line-breaks` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 61 | Unicode 정규화 | `unicode-normalize` | txt, md, csv, tsv, json, yaml, html · 붙여넣기 | String.normalize | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## 데이터

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 62 | CSV ↔ JSON | `csv-json` | csv, tsv, json · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 63 | Excel ↔ CSV | `excel-csv` | xlsx, csv, tsv | ExcelJS | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 64 | JSON ↔ YAML | `json-yaml` | json, yaml · 붙여넣기 | yaml | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 65 | JSON 검증·포맷 | `json-format` | json, txt · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 66 | CSV 미리보기 | `csv-preview` | csv, tsv, xlsx · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 67 | 중복 데이터 제거 | `dedupe-rows` | csv, tsv · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 68 | 표 → Markdown | `table-to-markdown` | csv, tsv, xlsx, txt · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 69 | TSV ↔ CSV | `tsv-csv` | tsv, csv, txt · 붙여넣기 | Papa Parse | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 70 | 띄어쓰기로 맞춘 표 → CSV | `text-table` | txt, md · 붙여넣기 | Toolbox | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 71 | n빵 정산 | `settlement` | 입력란 | jCloud settlement | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## 파일·개발

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 72 | QR 코드 생성 | `qr-code` | txt · 붙여넣기 | qrcode | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 73 | Base64 변환 | `base64` | 모든 파일 · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 74 | URL 변환 | `url-encode` | txt · 붙여넣기 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 75 | 해시 생성 | `hash` | 모든 파일 · 붙여넣기 | hash-wasm | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 76 | ZIP 압축 | `zip-create` | 모든 파일 | fflate | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 77 | ZIP 풀기 | `zip-extract` | zip | fflate + guard | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 78 | 파일 나누기 | `file-split` | 모든 파일 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 79 | 파일 잇기 | `file-join` | 모든 파일 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 80 | 파일 목록 만들기 | `file-list` | 모든 파일 | core + hash-wasm | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 81 | 파일명 일괄 변경 | `batch-rename` | 모든 파일 | core | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## AI 자료 준비

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 82 | 자료 모아 코퍼스 만들기 | `ai-corpus` | 모든 파일 | Pandoc + PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 83 | 문서를 조각으로 나누기 | `ai-chunk` | 모든 파일 | Pandoc + PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 84 | 토큰 수 어림하기 | `ai-tokens` | 모든 파일 · 붙여넣기 | Toolbox | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 85 | 코드 저장소 한 파일로 모으기 | `ai-repo` | 모든 파일 | Toolbox | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 86 | Obsidian 볼트 정리하기 | `ai-vault` | 모든 파일 | Toolbox | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 87 | AI 대화 내보내기 정리 | `ai-chats` | json, jsonl, zip | Toolbox | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 88 | 겹치는 문서와 이상한 문서 찾기 | `ai-dedupe` | 모든 파일 | Toolbox (MinHash) | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 89 | 개인정보·비밀값 찾아 가리기 | `pii-scan` | 모든 파일 · 붙여넣기 | Toolbox | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 90 | RAG 패키지 만들기 | `ai-rag` | 모든 파일 | Pandoc + PDF.js | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

## 의료 텍스트

| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |
| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |
| 91 | EMR 기록 정리 | `emr-clean` | txt, md · 붙여넣기 | CleanText | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 92 | 검사 결과 → 표 | `lab-table` | txt, md · 붙여넣기 | CleanText + ExcelJS | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |
| 93 | 의료 기록 비식별화 보조 | `deid-assist` | txt, md · 붙여넣기 | CleanText | ✅ | ✅ | ✅ | 통합 · 화면 · macOS |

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
| 문서 형식 바꾸기 (모든 형식) | 구조와 글을 옮깁니다. 형식마다 담을 수 있는 것이 달라서 바꾼 뒤 구조, 낱말, 제목, 링크, 표 안의 값을 원본과 견주어 보여 드립니다. |
| 문서 비교 | 글자 색이나 여백 같은 서식 차이는 보지 않습니다. |
| 참고문헌 점검 | 인터넷에서 찾아보지 않으므로 문헌이 실제로 있는지는 확인하지 못합니다. 없는 정보를 채워 넣지도 않습니다. |
| 참고문헌 형식 바꾸기 | 목록 글은 CSL 파일을 함께 넣으면 그 양식으로, 없으면 시카고 방식으로 만듭니다. |
| 책 조판 (BookFrame) | 일반 PDF는 문서 형식 바꾸기로 충분합니다. BookFrame은 따로 설치하는 프로그램이고, Toolbox는 원고 복사본과 정해진 설정만 넘깁니다. |
| PDF 병합 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 분할 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 회전 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 압축 | 글자와 도형만 있는 PDF는 거의 줄지 않습니다. CMYK 그림은 색이 틀어지지 않게 건드리지 않습니다. |
| PDF 페이지 추출 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 텍스트 추출 | 스캔한 PDF에는 글자가 없습니다. 그럴 때는 OCR을 쓰세요. 다단 편집과 표는 순서가 섞일 수 있습니다. |
| OCR (글자 인식) | 웹에서는 Tesseract를, macOS 앱에서는 정확도가 더 높은 Apple Vision을 씁니다. 손글씨와 흐린 사진은 틀릴 수 있으니 꼭 확인하세요. |
| PDF 메타데이터 제거 | 본문에 적힌 이름이나 그림 속 글자는 지우지 않습니다. 검은 상자로 가린 글자도 밑에 남아 있을 수 있습니다. |
| PDF 쪽 정리 | 첫 파일의 책갈피, 링크, 양식은 되도록 남깁니다. 다른 파일에서 온 쪽의 양식은 작동하지 않을 수 있습니다. |
| PDF 자르기 | 잘라 낸 부분은 보이지 않을 뿐 파일 안에는 남아 있습니다. 숨겨야 할 내용이라면 가리기 도구를 쓰세요. |
| PDF 쪽 번호·머리말·꼬리말 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 워터마크 | 워터마크는 편집 프로그램으로 지울 수 있습니다. 보안 수단으로 쓰지 마세요. |
| PDF 메모 넣기 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 문서 정보 고치기 | 서명된 PDF는 고치는 순간 전자서명이 무효가 됩니다. |
| PDF 그림 꺼내기 | 쪽 전체를 그림으로 바꾸려면 PDF → 이미지를 쓰세요. |
| PDF 첨부 파일 꺼내기 | 꺼낸 파일은 검사하지 않습니다. 모르는 사람이 보낸 첨부는 조심해서 여세요. |
| 검색되는 PDF 만들기 | 인식한 글자는 틀릴 수 있습니다. 인용하기 전에 눈에 보이는 원본과 비교하세요. |
| 스캔 PDF 바로잡기 | 글줄의 방향으로 기울기를 추정합니다. 7도보다 많이 기운 쪽은 바로잡지 못합니다. |
| PDF 비교 | 같은 번호의 쪽끼리 견줍니다. 쪽이 하나 끼어들면 그 뒤가 모두 다르게 나옵니다. 빨강은 원본에만, 파랑은 바뀐 파일에만 있는 곳입니다. |
| PDF 암호 걸기 | 암호를 잊으면 되살릴 수 없습니다. 암호는 어디에도 저장하지 않습니다. 인쇄·복사 제한은 지키지 않는 프로그램도 있습니다. |
| PDF 암호 풀기 | 암호를 알아내는 도구가 아닙니다. 풀 권한이 있는 문서에만 쓰세요. |
| PDF 점검 | PDF/A 규격을 정식으로 검사하지는 않습니다. 제출용이라면 veraPDF 같은 전용 검사기로 한 번 더 확인하세요. |
| PDF 가리기 (완전 삭제) | 사람이 놓친 곳까지 찾아 주지는 않습니다. 내보내기 전에 결과를 처음부터 끝까지 직접 확인하세요. 환자 정보 등의 비식별화를 보장하지 않습니다. |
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
| 띄어쓰기로 맞춘 표 → CSV | 칸을 나누지 못한 줄은 빼고 몇 줄인지 알려 드립니다. 결과를 원본과 견주어 보세요. |
| 해시 생성 | MD5와 SHA-1은 파일이 같은지 볼 때만 쓰세요. 보안 용도로는 약합니다. |
| 파일 나누기 | 이어 붙이려면 '파일 잇기'를 쓰거나 터미널에서 cat으로 합치면 됩니다. |
| 파일 목록 만들기 | 브라우저는 파일을 만든 날짜를 알려 주지 않아 목록에 넣지 않습니다. |
| 자료 모아 코퍼스 만들기 | 쪽 번호나 제목 경로를 알 수 없으면 지어내지 않고 unknown으로 적습니다. |
| 문서를 조각으로 나누기 | 토큰 수는 글자 종류로 어림한 추정치입니다. 실제 값은 모델마다 다르고 30%쯤 차이 날 수 있습니다. |
| 토큰 수 어림하기 | 토큰 수는 글자 종류로 어림한 추정치입니다. 실제 값은 모델마다 다르고 30%쯤 차이 날 수 있습니다. |
| 코드 저장소 한 파일로 모으기 | .git, node_modules, 빌드 결과, .env, 인증서, 데이터 파일은 처음부터 뺍니다. 비밀값 검사는 알려진 모양만 찾으므로 결과를 직접 확인해 주세요. |
| Obsidian 볼트 정리하기 | 볼트는 읽기만 합니다. 결과는 새 폴더에 만들고, 노트를 바로 펼쳐 넣는 문법은 링크로 바꿉니다. |
| AI 대화 내보내기 정리 | 아는 형식만 읽습니다. 서비스가 형식을 바꾸면 읽지 못한다고 알려 드립니다. ChatGPT에서 다시 만든 답은 마지막으로 보던 것만 옮기고, Gemini 활동에는 대화 구분이 없어 날짜로 묶습니다. |
| 겹치는 문서와 이상한 문서 찾기 | 다섯 글자씩 견준 비율이라 뜻이 같은 글은 찾지 못합니다. 결과에서만 빼며 원본 파일은 지우지 않습니다. |
| 개인정보·비밀값 찾아 가리기 | 규칙에 맞는 것만 찾습니다. 이름이나 사연처럼 규칙으로 알 수 없는 정보는 찾지 못하므로, 결과를 내보내기 전에 직접 읽어 확인해 주세요. 비식별화를 보장하지 않습니다. |
| RAG 패키지 만들기 | 인터넷이나 AI를 쓰지 않습니다. 임베딩은 만들지 않으니 chunks.jsonl을 쓰는 도구에 넣어 주세요. 토큰은 추정치이고 개인정보 점검은 후보만 찾습니다. |
| EMR 기록 정리 | 이 기기에서만 처리합니다. 실제 환자 기록은 소속 기관의 지침을 먼저 확인하세요. |
| 검사 결과 → 표 | 이 기기에서만 처리합니다. 실제 환자 기록은 소속 기관의 지침을 먼저 확인하세요. 자동으로 읽은 값입니다. 진료에 쓰기 전에 원본과 견주세요. |
| 의료 기록 비식별화 보조 | 완전한 비식별화를 보장하지 않습니다. 정해진 모양만 찾으므로 이름, 드문 병력, 문맥으로 알 수 있는 정보가 남을 수 있습니다. 결과를 처음부터 끝까지 직접 읽고 확인하세요. 이 기기에서만 처리합니다. 실제 환자 기록은 소속 기관의 지침을 먼저 확인하세요. |

## 준비된 워크플로우

| 이름 | id | 단계 |
| --- | --- | --- |
| Word 원고 → 전자책 | `word-to-ebook` | Word → Markdown → 텍스트 정규화 → Markdown → EPUB |
| PDF 텍스트 모음 → ZIP | `pdf-text-zip` | PDF 텍스트 추출 → ZIP 압축 |
| 사진 묶음 → 웹용 WebP | `photos-for-web` | 이미지 크기 조절 → 이미지 포맷 변환 → EXIF 조회·제거 |
| CSV 중복 제거 → JSON | `csv-clean-json` | 중복 데이터 제거 → CSV ↔ JSON |
| 원고 → Word와 HTML 동시 출력 | `manuscript-docx-html` | Markdown → Word → Markdown → HTML (처음 파일에서) |
