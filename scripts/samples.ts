// 화면의 '예시 넣기'가 쓰는 파일(apps/web/public/samples). 모두 지어낸 내용이다. 실제 문서나 개인정보를 넣지 않는다. 고칠 때만 돌린다: npx tsx scripts/samples.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { degrees, PDFDocument } from '@cantoo/pdf-lib';
import { makeFile, textFile, type FileItem } from '@jt/core';
import { concat, writeZip } from '@jt/engines';
import { SAMPLE_FILES } from '@jt/tools';
import { ok, root } from '../tests/env.ts';

const out = path.join(root, 'apps/web/public/samples'); mkdirSync(out, { recursive: true }); const enc = new TextEncoder(); let total = 0; const left = new Set(Object.keys(SAMPLE_FILES));
const save = (name: string, b: Uint8Array | string): FileItem => { const at = SAMPLE_FILES[name]; if (!at) throw new Error(`packages/tools/src/samples.ts에 없는 이름: ${name}`); const bytes = typeof b === 'string' ? enc.encode(b) : b; writeFileSync(path.join(out, at), bytes); left.delete(name); total += bytes.length; console.log(`${String(Math.round(bytes.length / 1024)).padStart(5)}KB ${name}`); return makeFile(name, bytes); };

// ── 그림
const hills = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" width="1200" height="800"><rect width="1200" height="800" fill="#bfe0f2"/><circle cx="930" cy="170" r="70" fill="#fff3c4"/><path d="M0 420 Q250 260 520 400 T1200 330 V800 H0Z" fill="#8fbf8a"/><path d="M0 520 Q350 420 700 510 T1200 470 V800 H0Z" fill="#6a9f5f"/><path d="M0 600 H1200 V800 H0Z" fill="#8a5a3c"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<g transform="translate(${90 + i * 145} ${640 + (i % 2) * 60})"><ellipse rx="52" ry="24" fill="#b5476b" transform="rotate(${i * 13 - 40})"/><path d="M-8 -20 Q-30 -70 -52 -66 Q-30 -40 -8 -20 M4 -20 Q14 -78 46 -78 Q34 -44 4 -20" fill="#3f7d3a"/></g>`).join('')}<g transform="translate(610 470)" fill="#3b3b40"><ellipse cx="0" cy="60" rx="58" ry="66"/><circle cx="0" cy="-22" r="44"/><path d="M-40 -42 L-34 -84 L-10 -58Z M40 -42 L34 -84 L10 -58Z"/><path d="M50 100 Q120 90 104 26" fill="none" stroke="#3b3b40" stroke-width="16" stroke-linecap="round"/><g fill="#ffd95a"><circle cx="-16" cy="-26" r="8"/><circle cx="16" cy="-26" r="8"/></g></g></svg>`;
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><ellipse cx="128" cy="142" rx="98" ry="66" fill="#b5476b" transform="rotate(-18 128 142)"/><path d="M120 78 Q92 26 48 34 Q74 66 120 78 M132 78 Q146 16 198 22 Q180 62 132 78" fill="#3f7d3a"/><g fill="none" stroke="#8d3453" stroke-width="6" stroke-linecap="round"><path d="M74 150 q14 -6 26 -2"/><path d="M130 122 q16 -8 30 -4"/><path d="M142 172 q16 -6 28 -4"/></g></svg>`;
const big = (await ok('svg-to-png', [textFile('밭.svg', hills, 'svg')], { by: 'scale', scale: 1 })).files[0]; const jpg = (await ok('image-convert', [big], { format: 'jpeg', quality: 86 })).files[0].bytes;
// 카메라 이름과 위치가 든 사진. EXIF는 시험 자료에 있는 가짜 값(37.5, 127.0)을 옮기고 회전만 없앤다.
const exif = new Uint8Array(readFileSync(path.join(root, 'tests/fixtures/photo-gps.jpg'))); const app1 = exif.slice(2, 4 + (exif[4] << 8 | exif[5])); app1[41] = 1;
const photo = save('밭 사진.jpg', concat(jpg.subarray(0, 2), app1, jpg.subarray(2)));
const pic = save('고구마밭.png', (await ok('image-resize', [big], { by: 'fit', width: 480, height: 480 })).files[0].bytes); save('로고.svg', logo); save('로고.png', (await ok('svg-to-png', [textFile('로고.svg', logo, 'svg')], { by: 'scale', scale: 2 })).files[0].bytes);

// ── 원고
const trip = `---
title: 고구마 캐기 여행기
author: 툴박스 예시
lang: ko
---

# 떠나는 날

고양이와 함께 고구마를 캐러 갔다. 이 글은 **툴박스를 시험해 보라고 지어낸 예시**이고, 나오는 사람과 장소는 모두 가짜다.[^1]

![고구마밭과 검은 고양이](고구마밭.png)

준비물은 셋이다.

1. 장갑
2. 호미
3. 간식
    - 물
    - 군고구마

# 밭에서

흙이 마른 날 캐야 껍질이 덜 벗겨진다 [@seed2024]. 셋이서 캔 양은 이렇다.

| 이름 | 바구니 | 무게(kg) |
|:-----|------:|--------:|
| 가영 | 3 | 12.5 |
| 나래 | 2 | 8.0 |
| 다솜 | 4 | 15.2 |

평균은 $\\bar{x} = \\frac{12.5 + 8.0 + 15.2}{3} = 11.9$ 킬로그램이다.

> 캔 고구마는 바로 씻지 말고 그늘에서 말린다.

# 돌아와서

- [x] 상자에 나눠 담기
- [ ] 이웃에게 한 봉지 주기

This paragraph is in English so that you can check mixed-language documents. 자세한 방법은 [예시 주소](https://example.com/sweet-potato)에 있다고 치자.[^2]

[^1]: 각주도 잘 옮겨지는지 확인해 보자.
[^2]: 실제로 있는 글이 아니다.
`;
const bib = `@book{seed2024,\n  author = {가영 and 나래},\n  title = {고구마 기르기 (지어낸 책)},\n  publisher = {예시 출판사},\n  year = {2024}\n}\n\n@article{unused2023,\n  author = {다솜},\n  title = {아무도 인용하지 않은 글},\n  journal = {예시 학술지}\n}\n`;
const md = save('여행기.md', trip), refs = save('참고문헌.bib', bib); const later = save('여행기 고친판.md', trip.replace('흙이 마른 날 캐야', '비가 온 뒤 이틀쯤 지나 흙이 마른 날 캐야').replace('| 다솜 | 4 | 15.2 |', '| 다솜 | 4 | 16.0 |').replace('16.0 |', '16.0 |\n| 라온 | 1 | 3.1 |').replace('2. 호미\n', '2. 호미와 삽\n'));
const src = [md, pic, refs]; save('여행기.docx', (await ok('md-to-docx', src)).files[0].bytes); save('여행기.epub', (await ok('md-to-epub', src)).files[0].bytes);
const pages = (t: string) => t.replace(/\n# (밭에서|돌아와서)/g, '\n\\newpage\n\n# $1'); const pdf = async (f: FileItem) => (await ok('md-to-pdf', [textFile(f.name, pages(new TextDecoder().decode(f.bytes)), 'md'), pic, refs])).files[0].bytes;
const table = '이름,바구니,무게(kg),연락처\n가영,3,12.5,010-0000-0001\n나래,2,8.0,010-0000-0002\n다솜,4,15.2,010-0000-0003\n가영,3,12.5,010-0000-0001\n';
{ const d = await PDFDocument.load(await pdf(md)); await d.attach(enc.encode(`\ufeff${table}`), 'harvest.csv', { mimeType: 'text/csv', description: '수확표' }); save('여행기.pdf', await d.save()); }
save('여행기 고친판.pdf', await pdf(later)); save('암호는 1234.pdf', (await ok('pdf-protect', [makeFile('a.pdf', await pdf(md))], { user: '1234' })).files[0].bytes);
save('웹에서 저장한 글.html', '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>군고구마 굽기</title></head><body><nav>메뉴</nav><h1>군고구마 굽기</h1><p>오븐을 <strong>200도</strong>로 데우고 <a href="https://example.com/oven">50분</a> 굽는다.</p><table><tr><th>크기</th><th>시간</th></tr><tr><td>작은 것</td><td>40분</td></tr><tr><td>큰 것</td><td>60분</td></tr></table><ul><li>젓가락이 쑥 들어가면 다 된 것</li></ul></body></html>');
save('웹에서 저장한 글 2.html', '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>고구마 줄기 나물</title></head><body><h1>고구마 줄기 나물</h1><p>껍질을 벗긴 줄기를 삶아 <em>들기름</em>에 볶는다.</p><ol><li>삶기</li><li>볶기</li></ol></body></html>');

// ── 스캔: 글자가 그림뿐이고 살짝 기울었다
const shot = async (t: string, size = 15) => (await ok('pdf-to-image', [makeFile('a.pdf', (await ok('md-to-pdf', [textFile('a.md', t, 'md')], { fontSize: size, pageNumbers: false })).files[0].bytes)], { dpi: 150, format: 'jpeg', quality: 70 })).files[0].bytes;
const memo = [await shot('# 마을 알림\n\n이번 토요일 아침 열 시에 고구마를 함께 캡니다.\n\n준비물은 장갑과 물입니다.\n\n비가 오면 다음 주로 미룹니다.\n'), await shot('# 나눠 드리는 양\n\n한 집에 다섯 킬로그램씩 드립니다.\n\nPlease bring your own basket.\n\n합계 125 킬로그램\n')];
{ const d = await PDFDocument.create(); for (const [i, b] of memo.entries()) { const im = await d.embedJpg(b), p = d.addPage([595, 842]); p.drawImage(im, { x: i ? -8 : 8, y: i ? 10 : -10, width: 595, height: 842, rotate: degrees(i ? -1.2 : 1.2) }); } save('스캔한 알림.pdf', await d.save()); }
const receipt = save('영수증.jpg', (await ok('image-crop', [makeFile('영수증.jpg', await shot('# 영수증\n\n예시 가게 (지어낸 곳)\n\n고구마 한 상자 18,000 원\n\n장갑 두 켤레 4,000 원\n\n합계 22,000 원\n', 17))], { x: 0, y: 0, w: 100, h: 48 })).files[0].bytes);

// ── 표와 데이터. CSV는 예전 엑셀처럼 CP949로 저장하고 겹친 줄을 하나 둔다.
const cp949 = (() => { const m = new Map<string, number[]>(), D = new TextDecoder('euc-kr'); for (let a = 0x81; a < 0xff; a++) for (let b = 0x41; b < 0xff; b++) { const c = D.decode(new Uint8Array([a, b])); if (c.length === 1 && c !== '\ufffd') m.set(c, [a, b]); } return (s: string) => new Uint8Array([...s].flatMap((c) => (c.charCodeAt(0) < 128 ? [c.charCodeAt(0)] : m.get(c) ?? (() => { throw new Error(c); })()))); })();
save('수확표.csv', cp949(table)); const xlsx = save('수확표.xlsx', (await ok('excel-csv', [textFile('수확표.csv', table, 'csv')])).files[0].bytes); save('택배.tsv', '받는 곳\t상자\t비고\n바다마을\t2\t문 앞, 왼쪽\n숲마을\t1\t\n');
save('설정.json', '{"name":"고구마 농장","open":true,"boxes":[5,10],"price":18000.0,"id":12345678901234567890}'); save('맞춘 표.txt', '품목          수량    가격\n고구마          3   18000\n장갑            2    4000\n군고구마 봉지         2500\n');

// ── 글
const talk = save('회의록.txt', '고구마 캐기 준비 모임\n\n●  날짜는  토요일로 정함\n•  바구니는 각자 가져오기\n•  바구니는 각자 가져오기\n———————\n\nＡ조는 왼쪽 밭,   Ｂ조는 오른쪽 밭\n\n\n\n**할 일**\n1) 장갑 사기\n2) 비 오면 미루기\n'); save('회의록 고친판.txt', '고구마 캐기 준비 모임\n\n●  날짜는  일요일로 정함\n•  바구니는 각자 가져오기\n———————\n\nＡ조는 왼쪽 밭,   Ｂ조는 오른쪽 밭\n\n\n\n**할 일**\n1) 장갑과 물 사기\n2) 비 오면 미루기\n');
save('주소.txt', 'https://example.com/sweet-potato\n'); save('가짜 개인정보.txt', '신청서 (모두 지어낸 값)\n이름: 홍길동\n전화: 010-0000-1234\n이메일: hong@example.com\n주민등록번호: 000101-3000000\n주소: 가상시 예시구 고구마로 12\n');
save('가상 경과기록.txt', '성명: 가나다  판독의: 라마바\n채혈: 2026-04-05 17:48  접수: 12345678\n연락처 010-0000-1234\n\nProblem>\n#A. DKA c newly-diagnosed DM\n#1. Hypertension\n\nO>  V/S: 130/80 - 88 - 20 - 36.6 (SpO2 97% RA)\nP(Care plan)>  1. Hydration\n'); save('가상 검사결과.txt', '[진검]  응급혈액\n채혈: 2026-04-05 17:48\n검사명  결과값  단위  참고치\n(응급)WBC  9.13  ×10³/㎕  4~10\n(응급)RBC  3.27 ▼  ×10^6/㎕  4.2~6.3\n(응급)Protein  2+  Negative\n');

// ── AI 자료
const chat = (id: string, title: string, list: [string, string][]) => { const mapping: Record<string, unknown> = { r: { id: 'r', parent: null, children: ['m0'], message: null } }; list.forEach(([role, text], i) => { mapping[`m${i}`] = { id: `m${i}`, parent: i ? `m${i - 1}` : 'r', children: i < list.length - 1 ? [`m${i + 1}`] : [], message: { id: `m${i}`, author: { role }, create_time: 1700000000 + i * 60, content: { content_type: 'text', parts: [text] } } }; }); return { title, id, create_time: 1700000000, current_node: `m${list.length - 1}`, mapping }; };
save('AI 대화.json', JSON.stringify([chat('ex1', '고구마 보관법', [['user', '고구마는 어디에 두는 게 좋아?'], ['assistant', '바람이 통하는 **13도쯤 되는 곳**이 좋습니다. 냉장고는 피하세요.'], ['user', '얼마나 가?'], ['assistant', '잘 말리면 두세 달은 갑니다.']]), chat('ex2', '고양이 이름 짓기', [['user', '검은 고양이 이름 추천해 줘'], ['assistant', '- 밤이\n- 까미\n- 콩이']])], null, 1));
save('작은 앱/README.md', '# 고구마 계산기\n\n상자 수를 세는 아주 작은 예시 프로그램입니다.\n'); save('작은 앱/src/main.py', 'from boxes import boxes\n\n\ndef main():\n    print(boxes(35.7, 5))\n\n\nif __name__ == "__main__":\n    main()\n'); save('작은 앱/src/boxes.py', 'import math\n\n\ndef boxes(kg, size):\n    """고구마 무게와 상자 크기로 필요한 상자 수를 센다."""\n    return math.ceil(kg / size)\n'); save('작은 앱/.env', 'EXAMPLE_VALUE=this-file-is-left-out\n');
save('노트/고구마.md', '---\ntags: [밭, 가을]\n---\n\n# 고구마\n\n[[심는 법]]을 먼저 읽는다. 캐는 때는 [[심는 법#언제|여기]]에 있다.\n\n![[고구마밭.png]]\n'); save('노트/심는 법.md', '# 심는 법\n\n#밭\n\n## 언제\n\n오월에 심고 시월에 캔다. → [[고구마]]\n');

// ── 파일
save('묶음.zip', writeZip([['알림/회의록.txt', talk.bytes], ['알림/수확표.xlsx', xlsx.bytes], ['사진/영수증.jpg', receipt.bytes], ['__MACOSX/._회의록.txt', enc.encode('x')]])); const half = Math.ceil(photo.bytes.length / 2); save('밭 사진.jpg.001', photo.bytes.subarray(0, half)); save('밭 사진.jpg.002', photo.bytes.subarray(half));
if (left.size) throw new Error(`만들지 않은 예시: ${[...left].join(', ')}`); console.log(`모두 ${Math.round(total / 1024)}KB`);
