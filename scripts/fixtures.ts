// 시험용 합성 파일을 만든다. 실제 문서나 개인정보는 쓰지 않는다.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { textFile, type FileItem } from '@jt/core';
import { concat, readZip, writeZip } from '@jt/engines';
import { ok, root, str, txt } from '../tests/env.ts';

const out = path.join(root, 'tests/fixtures'); mkdirSync(out, { recursive: true });
const save = (n: string, b: Uint8Array | string) => { writeFileSync(path.join(out, n), b); console.log(n); };
const chunk = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
function png(w: number, h: number, px: (x: number, y: number) => number[]): Uint8Array { const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; const raw = Buffer.alloc(h * (1 + w * 4)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (1 + w * 4) + 1 + x * 4); return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])); }
const noise = (x: number, y: number) => ((x * 7919 + y * 104729) % 31) - 15;
const photo = png(640, 400, (x, y) => (x < 60 && y < 60 ? [255, 0, 0, 255] : [Math.min(255, Math.max(0, x / 3 + noise(x, y))), Math.min(255, Math.max(0, y / 2 + noise(y, x))), 140, 255]));
const logo = png(256, 256, (x, y) => { const d = Math.hypot(x - 128, y - 128); return [35, 84, 222, d < 110 ? 255 : d < 118 ? Math.round((118 - d) * 32) : 0]; });
save('photo.png', photo); save('logo-alpha.png', logo); save('그림.png', png(120, 80, (x, y) => [x * 2, y * 3, 160, 255]));
const file = (name: string, kind: FileItem['kind'], bytes: Uint8Array): FileItem => ({ name, kind, bytes });

// EXIF: 기기 이름, 회전(6), GPS 좌표(37.5, 127.0)를 가진 JPEG
const jpg = (await ok('image-convert', [file('photo.png', 'png', photo)], { format: 'jpeg', quality: 90 })).files[0].bytes;
const tiff = (() => { const b = Buffer.alloc(200); b.write('MM', 0); b.writeUInt16BE(42, 2); b.writeUInt32BE(8, 4); const e = (at: number, tag: number, type: number, n: number, v: number) => { b.writeUInt16BE(tag, at); b.writeUInt16BE(type, at + 2); b.writeUInt32BE(n, at + 4); if (type === 3) b.writeUInt16BE(v, at + 8); else b.writeUInt32BE(v, at + 8); }; b.writeUInt16BE(3, 8); e(10, 0x010f, 2, 10, 100); e(22, 0x0112, 3, 1, 6); e(34, 0x8825, 4, 1, 60); b.write('TestPhone\0', 100); b.writeUInt16BE(4, 60); e(62, 1, 2, 2, 0); b.write('N\0', 70); e(74, 2, 5, 3, 120); e(86, 3, 2, 2, 0); b.write('E\0', 94); return b; })();
const tiffFull = Buffer.concat([tiff.subarray(0, 98), Buffer.alloc(102)]); // IFD 배치를 다시 계산해 GPS 4항목을 모두 넣는다
{ const b = tiffFull; b.fill(0); b.write('MM', 0); b.writeUInt16BE(42, 2); b.writeUInt32BE(8, 4); const e = (at: number, tag: number, type: number, n: number, v: number | string) => { b.writeUInt16BE(tag, at); b.writeUInt16BE(type, at + 2); b.writeUInt32BE(n, at + 4); if (typeof v === 'string') b.write(v, at + 8); else if (type === 3) b.writeUInt16BE(v, at + 8); else b.writeUInt32BE(v, at + 8); }; b.writeUInt16BE(3, 8); e(10, 0x010f, 2, 10, 104); e(22, 0x0112, 3, 1, 6); e(34, 0x8825, 4, 1, 50); b.writeUInt16BE(4, 50); e(52, 1, 2, 2, 'N\0'); e(64, 2, 5, 3, 120); e(76, 3, 2, 2, 'E\0'); e(88, 4, 5, 3, 144); b.write('TestPhone\0', 104); [37, 1, 30, 1, 0, 1].forEach((v, i) => b.writeUInt32BE(v, 120 + i * 4)); [127, 1, 0, 1, 0, 1].forEach((v, i) => b.writeUInt32BE(v, 144 + i * 4)); }
const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 0]), Buffer.from('Exif\0\0', 'latin1'), tiffFull]); app1.writeUInt16BE(app1.length - 2, 2);
const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0, 18]), Buffer.from('secret comment!!')]);
save('photo-gps.jpg', concat(jpg.subarray(0, 2), app1, com, jpg.subarray(2)));

const md = `---
title: 합성 원고
author: 시험 저자
keywords: [시험, 변환]
---

# 첫째 장: 구조 {#one}

본문에 각주가 있다.[^1] **굵은 글**은 물론 *기울임*, ~~취소선~~, [링크](https://example.com/경로)도 있다. 漢字와 “따옴표”, 이모티콘 없는 글.
줄이 바뀐 같은 문단이다. 인용은 [@kim2020]처럼 쓴다.

수식 $E = mc^2$ 과 별도 줄 수식.

$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$

## 표와 목록

| 항목 | 수량 | 비고 |
|:-----|-----:|:----:|
| 사과 | 3 | 가 |
| 배 | 12 | 나 |

1. 첫째
2. 둘째
    - 안쪽 하나
    - 안쪽 둘

- [x] 끝낸 일
- [ ] 남은 일

> 인용문이다.

\\newpage

# 둘째 장: 코드와 그림

\`\`\`python
def hello():
    print("안녕 <세상>")
\`\`\`

![그림 설명](images/그림.png)

두 번째 각주.[^2]

[^1]: 첫 각주 내용.
[^2]: 둘째 각주에 *강조*.
`;
save('manuscript.md', md); const bib = '@article{kim2020,\n  author = {Kim, Jisong},\n  title = {A Synthetic Study},\n  journal = {Journal of Tests},\n  year = {2020}\n}\n'; save('refs.bib', bib);
const pic = file('그림.png', 'png', png(120, 80, (x, y) => [x * 2, y * 3, 160, 255])); const src = () => [textFile('manuscript.md', md), pic, textFile('refs.bib', bib)];
const docx = (await ok('md-to-docx', src())).files[0].bytes; save('manuscript.docx', docx); save('book.epub', (await ok('md-to-epub', src())).files[0].bytes); save('manuscript.pdf', (await ok('md-to-pdf', src())).files[0].bytes);
// 머리글, 변경 내용 추적, 메모, 작성자 정보가 있는 Word 문서
{ const { files } = readZip(docx); const D = new TextDecoder(), E = new TextEncoder(); const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'; let x = D.decode(files.get('word/document.xml')); x = x.replace('</w:body>', '<w:p><w:r><w:t xml:space="preserve">검토 문장 </w:t></w:r><w:ins w:id="901" w:author="검토자" w:date="2026-01-01T00:00:00Z"><w:r><w:t>추가된말</w:t></w:r></w:ins><w:del w:id="902" w:author="검토자" w:date="2026-01-01T00:00:00Z"><w:r><w:delText>지워진말</w:delText></w:r></w:del></w:p></w:body>'); files.set('word/document.xml', E.encode(x)); files.set('word/header9.xml', E.encode(`<?xml version="1.0" encoding="UTF-8"?><w:hdr ${W}><w:p><w:r><w:t>머리글</w:t></w:r></w:p></w:hdr>`)); let core = D.decode(files.get('docProps/core.xml')); core = core.replace('</cp:coreProperties>', '<cp:lastModifiedBy>비밀 편집자</cp:lastModifiedBy></cp:coreProperties>'); files.set('docProps/core.xml', E.encode(core)); files.set('[Content_Types].xml', E.encode(D.decode(files.get('[Content_Types].xml')).replace('</Types>', '<Override PartName="/word/header9.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>'))); save('reviewed.docx', writeZip(files, { first: '[Content_Types].xml' })); }
save('page.html', `<!doctype html><html><head><title>합성 페이지</title><script>alert(1)</script></head><body><h1>웹 문서</h1><p onclick="x()">본문과 <a href="javascript:alert(1)">나쁜 링크</a>, <a href="https://example.com">좋은 링크</a>.</p><table><tr><th>가</th><th>나</th></tr><tr><td>1</td><td>2</td></tr></table><img src="https://tracker.example.com/p.gif" alt="추적"><pre><code>a &lt; b</code></pre></body></html>`);
// 스캔한 것처럼 글자가 그림뿐인 PDF
const shots = (await ok('pdf-to-image', [file('ocr.pdf', 'pdf', (await ok('md-to-pdf', [textFile('ocr.md', '# 진료 기록 시험\n\n환자는 어제부터 기침이 있었다.\n\nThe quick brown fox jumps over the lazy dog.\n\n합계 12345 원\n')], { fontSize: 16 })).files[0].bytes)], { dpi: 200, format: 'jpeg' })).files; save('scan.jpg', shots[0].bytes); save('scan.pdf', (await ok('image-to-pdf', shots, { size: 'a4', margin: 0 })).files[0].bytes);
save('people.csv', '이름,나이,전화,번호\n가영,31,010-1234-5678,007\n나래,28,"02-987-6543",12345678901234567890\n가영,31,010-1234-5678,007\n다솜,,,"쉼표, 있음"\n');
save('people-cp949.csv', Buffer.from('c0ccb8a72cb5b5bdc30ab0a1bfb52cbcadbfef0ab3aab7a12cbacebbea0a', 'hex')); save('table.tsv', '이름\t도시\n가영\t서울\n나래\t부산, 해운대\n'); save('data.json', '{"이름":"툴박스","수":1.0,"큰수":12345678901234567890,"목록":[1,"둘",null,true]}'); save('data.yaml', '# 주석\n이름: 툴박스\n목록:\n  - 하나\n  - 둘\n켜짐: true\n');
save('people.xlsx', (await ok('excel-csv', [str(`이름,나이,번호\n가영,31,007\n나래,28,12345678901234567890\n`, 'csv', 'people.csv')])).files[0].bytes);
save('icon.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><rect width="100" height="100" rx="20" fill="#2354de"/><text x="50" y="62" font-size="36" fill="#fff" text-anchor="middle">가</text><image href="https://tracker.example.com/x.png" width="10" height="10"/></svg>');
save('notes.txt', '• 첫째 항목\n● 둘째 항목\n\n———\n\n\n**굵은 글**과   공백\n첫째 항목\n첫째 항목\n');
// 악성 ZIP: 경로 탈출, 압축 폭탄, 심볼릭 링크
save('sample.zip', writeZip([['폴더/가.txt', new TextEncoder().encode('가')], ['b.txt', new TextEncoder().encode('b')]])); save('bomb.zip', writeZip([['bomb.bin', new Uint8Array(40 << 20)]], { level: 9 }));
{ const z = writeZip([['../../evil.txt', new TextEncoder().encode('x')], ['/abs.txt', new TextEncoder().encode('x')], ['ok.txt', new TextEncoder().encode('ok')], ['link', new TextEncoder().encode('/etc/passwd')]]); const v = new DataView(z.buffer, z.byteOffset); for (let i = 0; i < z.length - 46; i++) if (v.getUint32(i, true) === 0x02014b50 && txt({ bytes: z.subarray(i + 46, i + 50) } as FileItem) === 'link') { z[i + 5] = 3; v.setUint32(i + 38, (0xa1ff << 16) >>> 0, true); } save('evil.zip', z); }
