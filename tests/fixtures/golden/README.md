# Golden Fixture 세트

어려운 경우와 공격을 흉내 낸 합성 자료다. 실제 문서, 환자 자료, 개인정보는 없다. `npx tsx scripts/golden.ts`로 다시 만든다.

| 파일 | 담은 것 |
| --- | --- |
| `rich.md` | 한·영·일 혼합, 조합형 한글, 겹친 목록, 여러 문단 각주, 격자 표, 수식, 문서 안 링크 |
| `그림.png` | rich.md의 그림 |
| `refs.bib` | rich.md의 참고문헌 |
| `rich.docx` | rich.md를 Word로 만든 것 |
| `rich.epub` | 전자책 |
| `long.md` | 제목 401개짜리 긴 문서 |
| `broken.docx` | 중간에 잘린 Word 파일 |
| `empty.docx` | 0바이트 |
| `fake.docx` | 확장자만 Word |
| `mixed.pdf` | 크기와 회전, 자른 영역이 섞이고 첨부 파일이 있는 PDF |
| `locked.pdf` | 여는 암호는 open-1234 |
| `form.pdf` | 글 칸, 체크 상자, 링크가 있는 양식 |
| `signed.pdf` | 서명 칸이 있는 PDF(가짜 서명) |
| `truncated.pdf` | 중간에 잘린 PDF |
| `orient-3.jpg` | EXIF 방향 3 |
| `orient-6.jpg` | EXIF 방향 6 |
| `orient-8.jpg` | EXIF 방향 8 |
| `orient-5.jpg` | EXIF 방향 5 |
| `animated.gif` | 움직이는 GIF 2장 |
| `deep16.png` | 16비트 투명 PNG |
| `huge-claim.png` | 36억 화소라고 주장하는 작은 PNG |
| `truncated.png` | 중간에 잘린 PNG |
| `damaged.jpg` | 머리만 있는 JPEG |
| `utf16le.csv` | UTF-16 LE |
| `utf16be.csv` | UTF-16 BE |
| `tricky.csv` | 쌍반점 구분, 앞자리 0, 긴 번호, 줄바꿈, 수식 모양 |
| `ragged.csv` | 칸 수가 다른 줄 |
| `precise.json` | 자바스크립트 숫자로 읽으면 바뀌는 값과 겹친 키 |
| `formulas.xlsx` | 수식, 날짜, 병합, 링크, 숨긴 시트 |
| `nested.zip` | ZIP 안의 ZIP과 한글 이름 |
| `symlink.zip` | 바깥을 가리키는 심볼릭 링크가 든 ZIP |
| `evil.svg` | 스크립트, 외부 그림, XXE가 든 SVG |
| `evil.html` | 스크립트와 외부 주소가 든 HTML |
| `evil.md` | 스크립트, 외부 그림, 파일 읽기 시도가 든 Markdown |
| `evil.pdf` | 자바스크립트, 자동 실행, 외부 주소가 든 PDF |
| `xxe.docx` | 외부 개체(XXE)를 넣은 Word 파일 |
| `chatgpt.json` | ChatGPT 내보내기 모양 |
| `pii.txt` | 개인정보 모양의 가짜 값 |
