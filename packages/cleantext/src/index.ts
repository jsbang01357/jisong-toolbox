// CleanText에서 그대로 가져온 의료 텍스트 함수. 파일별 원본 커밋과 해시는 upstream.json에 있고 시험이 견준다. 고칠 일이 있으면 CleanText에서 고친 뒤 npm run sync:cleantext로 가져온다.
export { deidentifyText, type RemovedCounts } from './deidentifier';
// 표 내보내기는 ExcelJS(약 1MB)를 끌고 와서 '@jt/cleantext/excel'로 따로 둔다. 쓸 때만 불러온다.
export { parseLabText, type LabRow, type QualRow } from './labParser';
export { runFullTextCleaning } from './textCleaner';
