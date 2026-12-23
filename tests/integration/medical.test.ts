import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { deidentifyText, parseLabText, runFullTextCleaning } from '@jt/cleantext';
import { generateExcelBlob } from '@jt/cleantext/excel';
import { koNotes, ok, root, run, str, txt } from '../env.ts';
// 모두 지어낸 자료다. 실제 환자 기록은 쓰지 않는다.
const dir = path.join(root, 'packages/cleantext/src'); const book = async (b: Uint8Array) => { const w = new ExcelJS.Workbook(); await w.xlsx.load(b as unknown as ArrayBuffer); return w; }; const table = (r: { views: unknown[] }) => (r.views as { type: string; rows: string[][] }[]).filter((v) => v.type === 'table');
const LAB = '[진검]  응급혈액\n채혈: 2026-04-05 17:48\n검사명  결과값  단위  참고치\n(응급)WBC  9.13  ×10³/㎕  4~10\n(응급)RBC  3.27 ▼  ×10^6/㎕  4.2~6.3\n\n[진검]  응급혈액\n채혈: 2026-04-06 08:10\n검사명  결과값  단위  참고치\n(응급)WBC  8.10  ×10³/㎕  4~10';
describe('CleanText 모듈', () => {
  it('정한 커밋의 파일과 한 글자도 다르지 않다', () => { const u = JSON.parse(readFileSync(path.join(dir, 'upstream.json'), 'utf8')) as { files: Record<string, string> }; for (const [f, h] of Object.entries(u.files)) expect(createHash('sha256').update(readFileSync(path.join(dir, f), 'utf8').replace(/^\/\/ @ts-nocheck.*\n/, '')).digest('hex'), f).toBe(h); });
  // 아래 셋은 CleanText test/run-tests.ts의 확인을 그대로 옮긴 것이다.
  it('검사 결과를 날짜별 표로 나눈다', () => { const { rows } = parseLabText(LAB); expect(rows.map((r) => r.table_title)).toEqual(['응급혈액_2026_04_05', '응급혈액_2026_04_05', '응급혈액_2026_04_06']); });
  it('항목 제목과 문제 목록을 정리한다', () => { const t = runFullTextCleaning('Problem>\n#A. DKA c newly-diagnosed DM\n#1. Hypertension'); for (const k of ['[Problem]', '[Active Issues]', '[Past History / Comorbidity]']) expect(t).toContain(k); });
  it('Excel 시트 일곱 개를 만든다', async () => { const s = '[진검]  응급혈액\n채혈: 2026-04-05 17:48\n검사명  결과값  단위  참고치\n(응급)WBC  9.13  ×10³/㎕  4~10\n(응급)Protein  2+  Negative'; const p = parseLabText(s); const w = await book(new Uint8Array(await (await generateExcelBlob(p.rows, p.qualRows, s, p.unparsedLines, p.reportLines)).arrayBuffer())); expect(w.worksheets.map((x) => x.name)).toEqual(['Grouped_Tables', 'Grouped_Qualitative', 'Parsed_Labs', 'Qualitative_Results', 'Original_Text', 'Unparsed', 'Ignored_Reports']); });
});
describe('의료 텍스트 도구', () => {
  it('검사 결과의 값, 단위, 참고치를 Excel에 그대로 옮긴다', async () => { const r = await ok('lab-table', [str(LAB)], {}); const w = await book(r.files[0].bytes); const cells: string[] = []; w.getWorksheet('Parsed_Labs')!.eachRow((x) => { cells.push(JSON.stringify(x.values)); }); expect(cells.join()).toContain('9.13'); expect(cells.join()).toContain('4.2~6.3'); expect(table(r)[0].rows).toHaveLength(3); expect(w.getWorksheet('Original_Text')!.rowCount).toBeGreaterThan(5); });
  it('원문을 빼면 Excel 어디에도 원문 줄이 없다', async () => { const r = await ok('lab-table', [str(LAB)], { original: false }); const w = await book(r.files[0].bytes); expect(w.getWorksheet('Original_Text')!.rowCount).toBeLessThanOrEqual(2); const t = await ok('lab-table', [str(LAB)], { to: 'tsv' }); expect(txt(t.files[0]).split('\n')[1]).toBe('응급혈액_2026_04_05\tWBC\t9.13\t×10³/uL\t4~10'); /* CleanText가 ㎕를 uL로 맞춘다 */ });
  it('검사 결과가 아니면 이유를 말하고 내용은 적지 않는다', async () => { const r = await run('lab-table', [str('홍길동 님 안녕하세요')]); expect(r.errors[0].code).toBe('no-labs'); expect(r.errors[0].message.ko).not.toContain('홍길동'); });
  it('찾은 것은 바꾸고, 놓친 것은 줄 번호로 알리고, 안전하다고 말하지 않는다', async () => {
    const t = '성명: 가나다  판독의: 라마바\n채혈: 2026-04-05 17:48  접수: 12345678\n연락처 010-0000-1234, 02-000-0000\nProgress Note /사아자(전문의)\n2026.04.07 외래, 등록번호 87654321, 합성대학교병원'; const r = await ok('deid-assist', [str(t)]); const o = txt(r.files[0]); for (const x of ['가나다', '라마바', '2026-04-05', '12345678', '010-0000-1234']) expect(o).not.toContain(x); expect(o).toContain('[DATE_A-1]');
    const left = table(r)[0].rows; expect(left.some((x) => x[0] === '4' && x[2].includes('사아자'))).toBe(true); expect(left.some((x) => x[0] === '5' && x[2].includes('87654321'))).toBe(true); expect(left.some((x) => x[0] === '5' && /2026\.04\.07/.test(x[2]))).toBe(true); expect(koNotes(r)).toMatch(/직접 고치세요/); expect(koNotes(r)).not.toMatch(/사아자|87654321/); expect(o).toBe(deidentifyText(t).clean_text);
  });
  it('남은 후보가 없어도 안전하다고 하지 않는다', async () => { const r = await ok('deid-assist', [str('기침이 있다.')]); expect(koNotes(r)).toContain('안전하다는 뜻은 아닙니다'); });
  it('기록 정리는 숫자를 바꾸지 않는다', async () => { const t = 'O>  V/S: 150/90 - 92 - 24 - 36.5 (SpO2 91% RA)\nP(Care plan)>  1. Furosemide 20mg IV\n#A. AKI\n#1. HTN'; const r = await ok('emr-clean', [str(t)]); const nums = (s: string) => s.match(/\d+(\.\d+)?/g)?.sort(); expect(nums(txt(r.files[0]))).toEqual(nums(t)); });
});
