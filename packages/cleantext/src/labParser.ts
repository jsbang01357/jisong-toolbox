// @ts-nocheck CleanText에서 복사함. 직접 고치지 말고 npm run sync:cleantext를 쓴다.
export interface LabRow {
  name: string;
  value: string;
  unit: string;
  ref: string;
  raw_line: string;
  section: string;
  draw_time: string;
  table_title: string;
}

export interface QualRow {
  item: string;
  result: string;
  unit: string;
  ref: string;
  status: string;
  note: string;
  raw_line: string;
  section: string;
  draw_time: string;
  table_title: string;
}

const SKIP_EXACT = new Set(["[소견]", "[의뢰의사 Comment]", "Antibiotic", "[판정]", ".", "신속)", "tate)", "종)", "fraction)", "tion)"]);
const SECTION_HEADER_RE = /^\s*\[(진검|핵의학|병리과|수혈의학|진단검사의학과|건강의학센터|병리|영상의학과|심장혈관센터|재활의학과|호흡기센터|내분비대사내과|이비인후-두경부외과|이비인후-두경부센터|내분비내과)\]\s*(.+?)\s*$/;
const META_LINE_RE = /(채혈:|접수:|보고:|IM[NI]\()/;
const COLUMN_HEADER_RE = /^\s*검사명\s+결과값\s+단위\s+참고치\s*$/;
const COMMENT_LINE_RE = /^\s*(\[소견\]|\[의뢰의사 Comment\]|\[판독의\]|\[판정\]|판독의:)/;
const MARKDOWN_HEADER_RE = /^\s*\|\s*Test\s*\|\s*Value\s*\|/i;
const MARKDOWN_RULE_RE = /^\s*\|\s*-{2,}/;
const BULLET_PREFIX_RE = /^[\s\.·‥∙⋅•ㆍ]+/;
const EMERGENCY_PREFIX_RE = /^\((?:응급|응급뇨|응급면역|뇨)\)\s*/;
const DRAW_TIME_RE = /채혈:\s*(?:(\d{4}-\d{2}-\d{2})\s*(\d{2}:\d{2})|\[DATE_([A-Z]+-\d+)\])/;
const RANGE_LIKE_NAME_RE = /^\s*(?:[<>≤≥]\s*\d|\d+(?:\.\d+)?\s*[~-]\s*\d+(?:\.\d+)?)/;
const CONTINUATION_REF_START_RE = /^\s*(?:[<>≤≥]\s*\d|\d+(?:\.\d+)?\s*~\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*이상|\d+(?:\.\d+)?\s*이하)/;
const CONTINUATION_REF_KEYWORD_RE = /(경계치|높음|낮음|정상|이상지질혈증|대사증후군|신부전|경도감소|고도감소)/;

const SECTION_TITLE_BLACKLIST = new Set([
  "CBC with diff count & ESR", "WBC differential count", "Admission/Electro Battery(24",
  "종)", "Routine U/A with Microscope", "Gram Stain & Cul & Sensi", "Urine Microscopy",
  "ABGA ,Ca++,electrolyte", "CBC with diff & Reti", "ABGA (Lactate 포함)",
  "Prothrombin Time", "Cardiac Marker", "Electrolyte(3종)", "Calculated LDL Cholesterol",
  "PB morphology", "SUMMARY", "Comment", "normal in No.", "relative eosinophilia",
  "All items of ABGA", "IPF (Immature platelet frac", "IRF (immature reticulocyte",
  "Routine U/A (10종)", "ABO/Rh type & screening", "normocytic normochromic RBCs",
  "Liver Battery(10종)", "Renal Battery(9종)", "Liver Battery(6종)", "Renal Battery(5종)",
]);

const PB_MORPHOLOGY_SUBHEADINGS = new Set(["RBC", "WBC", "Platelet"]);
const QUAL_SECTION_KEYWORDS = ["미생물", "혈액은행"];
const REPORT_SECTION_KEYWORDS = [
  "영상", "소화기병센터", "내시경", "병리", "심장혈관", "재활", "호흡기", "이비인후", "내분비", "Sarcopenia", "PTA",
  "PTsec", "PFT", "Spine", "Abdomen", "Chest", "MRI", "CT", "Ultrasound", "초음파", "Audiometry", "composition",
  "PB morphology", "Thromboelastometry",
  "세포결과", "분자결과", "조직결과", "혈액결과",
];
const PATHOLOGY_BLOCK_RE = /^\[(?:DIAGNOSIS|COMMENTS?|INTERPRETATION|RESULT|SPECIAL STAINS?|GROSS FINDING|해석적 보고|진단 및 결과|H&E.*)\]\s*$/i;
const FORCE_QUANTITATIVE_KEYWORDS = ["핵의학"];
const QUAL_SKIP_EXACT = new Set(["Gram Stain & Cul & Sensi", "Blood culture", "Antibiotic", "[OCR결과/장비결과] Interface 용 서식지"]);

const UNIT_ALIASES: Record<string, string> = { "㎕": "uL", "μL": "uL", "µL": "uL", "μIU": "uIU", "µIU": "uIU", "㎗": "dL" };

const UNIT_PATTERNS = [
  "mL/min/1\\.73m²", "mOsm/kg H2O", "mmHg", "mm/h", "sec", "fL", "pg", "%",
  "×10[⁰¹²³⁴⁵⁶⁷⁸⁹]+/(?:uL|[^\\s]+)", "×10\\^?\\d+/(?:uL|[^\\s]+)", "cells/HPF", "/LPF",
  "(?:mg|g|ug|ng|pg)/(?:dL|L|mL)", "(?:IU|U|uIU)/(?:L|mL)", "mmol/L", "mEq/L", "g/L", "mg/mL",
  "mmol/mol", "mL/dL"
];
const UNIT_RE = new RegExp("^(?:" + UNIT_PATTERNS.map(p => `(?:${p})`).join("|") + ")$", "i");
const UNIT_REF_SPLIT_RE = new RegExp("^(?<unit>(?:" + UNIT_PATTERNS.map(p => `(?:${p})`).join("|") + "))\\s+(?<ref>.+)$", "i");
const MERGED_NUM_UNIT_RE = new RegExp('^(.+?)\\s+([+\\-]?\\d[\\d,]*(?:\\.\\d+)?\\s*[\\u25b2\\u25bc]?)\\s+(' + UNIT_PATTERNS.map(p => `(?:${p})`).join("|") + ')\\s*$', "i");
const MERGED_PLUS_RE = /^(.+?)\s+(\d+\+(?:\s*\([^)]+\))?)\s*$/;
const FLAG_RE = /^[▲▼]$/;

const QUAL_WORDS = ["negative", "positive", "trace", "not found", "none", "some", "many", "few", "present", "absent", "no growth"];
const NORMAL_WORDS = ["negative", "not found", "none", "absent", "normal", "non-reactive", "undetected", "no growth"];
const ABNORMAL_WORDS = ["positive", "trace", "1+", "2+", "3+", "4+", "some", "many", "present", "reactive", "detected"];
const PLUS_PATTERN = /^\s*\d\+(?:[^\w]|$)/;
const PURE_NUM_PATTERN = /^\s*[+-]?\d+(?:\.\d+)?\s*(?:[▲▼])?\s*$/;
const RANGE_NUM_PATTERN = /^\s*[+-]?\d+(?:\.\d+)?\s*~\s*[+-]?\d+(?:\.\d+)?/;
const THRESHOLD_PATTERN = /^\s*[+-]?\d+(?:\.\d+)?\s*(?:이상|이하)/;
const SKIP_CONTAIN = new Set(["[OCR결과/장비결과] Interface 용 서식지", "상기 체성분 분석 검사", "【 Image Interface 】", "종합검증 보고서", "보고자:"]);
const NUMERIC_REF_PATTERN = /(\<|\>|\<=|\>=|~|이상|이하|\d)/;
const NORMAL_REF_MATCH_WORDS = new Set(["trace", "negative", "absent", "not found", "none"]);

function normalizeLine(line: string): string {
  // 전각 공백 및 탭을 일반 공백 2개로 치환하여 splitColumns가 잘 작동하게 함
  let l = line.replace(/\u3000/g, "  ").replace(/\t/g, "  ").trimEnd();
  return l.replace(/ {2,}/g, "  ");
}

function splitColumns(line: string): string[] {
  // 공백 2개 이상 혹은 탭으로 분리
  return line.trim().split(/[ \t]{2,}/).filter(p => p.trim());
}

function normalizeUnitToken(s: string): string {
  let str = s.trim();
  if (!str) return "";
  
  for (const [src, dst] of Object.entries(UNIT_ALIASES)) {
    str = str.split(src).join(dst);
  }
  const superscriptMap: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  str = str.replace(/\^(\d+)/g, (_, d) => d.split('').map((x: string) => superscriptMap[x] || x).join(''));
  
  // 단위 표준화 (대소문자 보정)
  const normMap: Record<string, string> = {
    "/dl": "/dL", "/ml": "/mL", "/ul": "/uL",
    "mg/dl": "mg/dL", "g/dl": "g/dL", "ug/ml": "ug/mL",
    "ng/ml": "ng/mL", "pg/ml": "pg/mL", "ug/dl": "ug/dL"
  };
  
  Object.entries(normMap).forEach(([k, v]) => {
    const re = new RegExp(k.replace(/\//g, "\\/"), "ig");
    str = str.replace(re, v);
  });
  
  return str;
}

function cleanTestName(name: string): string {
  let n = name.replace(BULLET_PREFIX_RE, "");
  while (true) {
    let _new = n.replace(EMERGENCY_PREFIX_RE, "");
    _new = _new.replace(BULLET_PREFIX_RE, "");
    if (_new === n) break;
    n = _new;
  }
  return n.replace(/\s+/g, " ").trim();
}

function cleanSectionName(section: string): string {
  return section.replace(/\[[^\]]+\]/g, "").trim().replace(/^[- ]+|[- ]+$/g, "");
}

function extractSectionName(line: string): string {
  const m = line.trim().match(SECTION_HEADER_RE);
  if (m) {
    return cleanSectionName(m[2]);
  }
  return "Unknown";
}

function extractDrawTime(line: string): string {
  const m = line.match(DRAW_TIME_RE);
  if (!m) return "";
  if (m[3]) return `DATE_${m[3]}`;
  return `${m[1]} ${m[2]}`;
}

function formatTitle(section: string, drawTime: string): string {
  if (drawTime) {
    if (drawTime.startsWith("DATE_")) {
      return `${section}_${drawTime.split('_')[1]}`;
    }
    const match = drawTime.match(/^(\d{4})-(\d{2})-(\d{2})\s+\d{2}:\d{2}$/);
    if (match) {
      const [, year, month, day] = match;
      return `${section}_${year}_${month}_${day}`;
    }
  }
  return section;
}

function isSkipLine(line: string): boolean {
  const s = line.trim();
  if (!s) return true;
  if (SKIP_EXACT.has(s)) return true;
  if (SECTION_HEADER_RE.test(s)) return true;
  if (COLUMN_HEADER_RE.test(s)) return true;
  if (COMMENT_LINE_RE.test(s)) return true;
  if (MARKDOWN_HEADER_RE.test(s) || MARKDOWN_RULE_RE.test(s)) return true;
  if (META_LINE_RE.test(s)) return true;
  if (s.startsWith("- ")) return true;
  for (const k of SKIP_CONTAIN) {
    if (s.includes(k)) return true;
  }
  return false;
}

function isQualitativeSection(section: string): boolean {
  for (const k of QUAL_SECTION_KEYWORDS) {
    if ((section || "").includes(k)) return true;
  }
  return false;
}

function isReportSection(section: string, line: string = ""): boolean {
  for (const k of REPORT_SECTION_KEYWORDS) {
    if ((section || "").includes(k) || line.includes(k)) return true;
  }
  return false;
}

function isQualSkipLine(line: string): boolean {
  const s = line.trim();
  if (!s) return true;
  if (QUAL_SKIP_EXACT.has(s)) return true;
  if (COLUMN_HEADER_RE.test(s)) return true;
  if (COMMENT_LINE_RE.test(s)) return true;
  if (META_LINE_RE.test(s)) return true;
  return false;
}

function isSectionTitleLike(line: string): boolean {
  const cleaned = cleanTestName(line);
  for (const k of SECTION_TITLE_BLACKLIST) {
    if (cleaned.startsWith(k)) return true;
  }
  return false;
}

function looksLikeContinuationRef(line: string): boolean {
  const s = line.trim();
  if (!s || isSkipLine(s)) return false;
  const parts = splitColumns(s);
  if (parts.length >= 3 && !RANGE_LIKE_NAME_RE.test(parts[0])) return false;
  if (CONTINUATION_REF_START_RE.test(s) || CONTINUATION_REF_KEYWORD_RE.test(s) || s.startsWith("Total cholesterol -") || s.includes("참고치")) {
    return true;
  }
  if (parts.length === 1 && /^[-\*\(\[a-zA-Z가-힣]/.test(s)) {
    if (isSectionTitleLike(s)) return false;
    if (s.toLowerCase().includes("microscopy") || s.endsWith("종)")) return false;
    return true;
  }
  return false;
}

function appendRef(oldRef: string, extra: string): string {
  const ext = extra.replace(/\s+/g, " ").trim();
  if (!oldRef) return ext;
  return oldRef.trim() + "; " + ext;
}

function composeValue(value: string, flag: string = ""): string {
  const v = value.trim();
  const f = flag.trim();
  if (v && f) return `${v} ${f}`;
  return v || f;
}

function valueFlag(value: string): string {
  const sVal = String(value);
  if (sVal.endsWith("▲")) return "up";
  if (sVal.endsWith("▼")) return "down";
  return "";
}

function normText(s: string): string {
  return (s || "").replace(/\u3000/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function classifyRowType(result: string, ref: string = "", unit: string = ""): string {
  const r = (result || "").trim().toLowerCase();
  const refn = (ref || "").trim().toLowerCase();
  const unitn = (unit || "").trim();
  
  if (QUAL_WORDS.some(w => r.includes(w))) return "qualitative";
  if (PLUS_PATTERN.test(r)) return "qualitative";
  if (r.includes("cells/hpf") || r.includes("/lpf") || refn.includes("cells/hpf") || refn.includes("/lpf")) return "qualitative";
  if (PURE_NUM_PATTERN.test(r) && unitn) return "quantitative";
  if (PURE_NUM_PATTERN.test(r) && NUMERIC_REF_PATTERN.test(refn)) return "quantitative";
  if (RANGE_NUM_PATTERN.test(r) || THRESHOLD_PATTERN.test(r)) return "qualitative";
  return "unknown";
}

function firstNum(s: string): number | null {
  if (!s) return null;
  const cleanStr = s.replace(/,/g, "");
  const m = cleanStr.match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const num = parseFloat(m[0]);
  return isNaN(num) ? null : num;
}

function checkKeywordStatus(result: string, ref: string): string {
  const res = result.toLowerCase();
  const r = ref.toLowerCase();
  for (const w of NORMAL_REF_MATCH_WORDS) {
    if (res.includes(w) && r.includes(w)) return "normal";
  }
  if (ABNORMAL_WORDS.some(w => res.includes(w)) && !res.includes("false positive") && !res.includes("false-positive")) {
    return "abnormal";
  }
  if (NORMAL_WORDS.some(w => res.includes(w)) && !ABNORMAL_WORDS.some(w => res.includes(w))) {
    return "normal";
  }
  if (NORMAL_WORDS.some(w => r.includes(w))) {
    if (ABNORMAL_WORDS.some(w => res.includes(w))) return "abnormal";
    if (NORMAL_WORDS.some(w => res.includes(w))) return "normal";
  }
  return "unknown";
}

function checkRangeStatus(result: string, ref: string): string {
  const rm = result.match(/(-?\d+(?:\.\d+)?)\s*~\s*(-?\d+(?:\.\d+)?)/);
  const refm = ref.match(/(-?\d+(?:\.\d+)?)\s*~\s*(-?\d+(?:\.\d+)?)/);
  if (rm && refm) {
    const rLow = parseFloat(rm[1]), rHigh = parseFloat(rm[2]);
    const refLow = parseFloat(refm[1]), refHigh = parseFloat(refm[2]);
    if (rHigh < refLow) return "low";
    if (rLow > refHigh) return "high";
    return "normal";
  }
  return "unknown";
}

function checkThresholdStatus(result: string, ref: string): string {
  const mRe = result.match(/(-?\d+(?:\.\d+)?)\s*이상/);
  const refm = ref.match(/(-?\d+(?:\.\d+)?)\s*~\s*(-?\d+(?:\.\d+)?)/);
  
  if (mRe && refm && parseFloat(mRe[1]) > parseFloat(refm[2])) return "high";

  const mLe = result.match(/(-?\d+(?:\.\d+)?)\s*이하/);
  if (mLe && refm && parseFloat(mLe[1]) < parseFloat(refm[1])) return "low";

  const rv = firstNum(result);
  const xv = firstNum(ref);
  if (rv === null || xv === null) return "unknown";

  if (ref.startsWith("<") || ref.includes("이하")) return rv > xv ? "high" : "normal";
  if (ref.startsWith(">") || ref.includes("이상")) return rv < xv ? "low" : "normal";

  return "unknown";
}

function classifyQualStatus(result: string, ref: string = ""): string {
  const resNorm = normText(result);
  const refNorm = normText(ref);
  if (!resNorm) return "unknown";
  
  let status = checkKeywordStatus(resNorm, refNorm);
  if (status !== "unknown") return status;
  
  status = checkRangeStatus(resNorm, refNorm);
  if (status !== "unknown") return status;
  
  status = checkThresholdStatus(resNorm, refNorm);
  if (status !== "unknown") return status;
  
  return "unknown";
}

function parseCandidateRow(line: string, section: string = "", drawTime: string = ""): LabRow | null {
  const normLn = normalizeLine(line);
  if (RANGE_LIKE_NAME_RE.test(normLn)) return null;
  const parts = splitColumns(normLn);
  if (parts.length < 2) return null;

  let name = "", value = "", flag = "", unit = "", ref = "";

  if (parts.length >= 4) {
    name = parts[0]; value = parts[1];
    let idx = 2;
    if (idx < parts.length && FLAG_RE.test(parts[idx])) {
      flag = parts[idx]; idx++;
    }
    if (idx < parts.length) {
      const pnorm = normalizeUnitToken(parts[idx]);
      if (UNIT_RE.test(pnorm)) {
        unit = pnorm; idx++;
      }
    }
    if (idx < parts.length) {
      ref = parts.slice(idx).join(" ").trim();
    }
    if (!unit && ref) {
      const refNorm = normalizeUnitToken(ref);
      if (UNIT_RE.test(refNorm)) {
        unit = refNorm; ref = "";
      }
    }
  } else if (parts.length === 3) {
    name = parts[0]; const second = parts[1]; const third = parts[2];
    const m = second.match(/^(.*?)(?:\s*([▲▼]))?$/);
    if (m) {
      value = m[1].trim();
      flag = (m[2] || "").trim();
    }
    const thirdNorm = normalizeUnitToken(third.trim());
    if (UNIT_RE.test(thirdNorm)) {
      unit = thirdNorm;
    } else {
      const mUr = thirdNorm.match(UNIT_REF_SPLIT_RE);
      if (mUr && mUr.groups) {
        unit = mUr.groups.unit.trim();
        ref = mUr.groups.ref.trim();
      } else {
        const mFb = thirdNorm.match(/^([^\d<>\~]+?)\s+([\d<>\~].*|Negative.*|Positive.*)$/i);
        if (mFb && !/\s/.test(mFb[1].trim())) {
          unit = mFb[1].trim(); ref = mFb[2].trim();
        } else {
          ref = third.trim();
        }
      }
    }
  } else {
    const first = parts[0]; const second = parts[1];
    const mNu = first.match(MERGED_NUM_UNIT_RE);
    const mPlus = first.match(MERGED_PLUS_RE);
    if (mNu) {
      name = mNu[1];
      const rawVal = mNu[2].trim();
      unit = normalizeUnitToken(mNu[3]);
      ref = second;
      const vm = rawVal.match(/^(.*?)\s*([▲▼])$/);
      if (vm) {
        value = vm[1].trim(); flag = vm[2];
      } else {
        value = rawVal; flag = "";
      }
    } else if (mPlus) {
      name = mPlus[1]; value = mPlus[2].trim(); flag = ""; unit = ""; ref = second;
    } else {
      name = first;
      const m = second.match(/^(.*?)(?:\s*([▲▼]))?$/);
      if (m) {
        value = m[1].trim(); flag = (m[2] || "").trim();
      }
    }
  }

  name = cleanTestName(name);
  if (!name || SECTION_TITLE_BLACKLIST.has(name) || name === "검사명" || name === "Test" || !value) return null;

  if (!flag) {
    const m2 = value.match(/^(.*?)(?:\s*([▲▼]))$/);
    if (m2) {
      value = m2[1].trim(); flag = m2[2];
    }
  }

  return {
    name,
    value: composeValue(value, flag),
    unit: unit.replace(/\s+/g, " ").trim(),
    ref: ref.replace(/\s+/g, " ").trim(),
    raw_line: normLn,
    section,
    draw_time: drawTime,
    table_title: formatTitle(section || "Unknown", drawTime)
  };
}

function parseQualitativeRow(line: string, section: string = "", drawTime: string = ""): QualRow | null {
  const normLn = normalizeLine(line);
  if (!normLn || isSkipLine(normLn) || isQualSkipLine(normLn) || isSectionTitleLike(normLn)) return null;

  const parts = splitColumns(normLn);
  let item = "", result = "", ref = "", note = "";

  if (parts.length >= 3) {
    item = cleanTestName(parts[0]); result = parts[1].trim(); ref = parts[2].trim();
    if (parts.length > 3) note = parts.slice(3).join(" ").trim();
  } else if (parts.length === 2) {
    item = cleanTestName(parts[0]); result = parts[1].trim(); ref = ""; note = "";
  } else {
    return null;
  }

  if (!item || item === "검사명" || item === "Test") return null;

  return {
    item,
    result: result.replace(/\s+/g, " ").trim(),
    unit: "",
    ref: ref.replace(/\s+/g, " ").trim(),
    status: classifyQualStatus(result, ref),
    note: note.replace(/\s+/g, " ").trim(),
    raw_line: normLn,
    section,
    draw_time: drawTime,
    table_title: formatTitle(section || "Unknown", drawTime)
  };
}

export function parseLabText(text: string): { rows: LabRow[], qualRows: QualRow[], unparsedLines: string[], reportLines: string[] } {
  const rows: LabRow[] = [];
  const qualRows: QualRow[] = [];
  const unparsedLines: string[] = [];
  const reportLines: string[] = [];
  
  let lastRow: LabRow | null = null;
  let lastQualRow: QualRow | null = null;
  let inCommentBlock = false;
  let currentSection = "Unknown";
  let currentDrawTime = "";

  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const line = normalizeLine(raw);
    const stripped = line.trim();
    if (!stripped) continue;

    if (SECTION_HEADER_RE.test(stripped)) {
      currentSection = extractSectionName(stripped);
      currentDrawTime = "";
      inCommentBlock = false;
      lastRow = null; lastQualRow = null;
      continue;
    }

    const drawTime = extractDrawTime(stripped);
    if (drawTime) {
      currentDrawTime = drawTime;
      inCommentBlock = false;
      continue;
    }

    if (isReportSection(currentSection, stripped)) {
      if (PATHOLOGY_BLOCK_RE.test(stripped)) {
        reportLines.push(stripped);
      } else if (!isSkipLine(stripped)) {
        reportLines.push(stripped);
      }
      continue;
    }

    if (isSkipLine(stripped)) {
      if (stripped === "[소견]" || stripped === "[의뢰의사 Comment]") {
        inCommentBlock = true;
      }
      continue;
    }

    if (inCommentBlock) continue;

    if (isQualitativeSection(currentSection)) {
      const qrow = parseQualitativeRow(stripped, currentSection, currentDrawTime);
      if (qrow) {
        qualRows.push(qrow);
        lastQualRow = qrow; lastRow = null;
        continue;
      }
      if (lastQualRow && splitColumns(stripped).length === 1) {
        const extra = stripped.replace(/\s+/g, " ").trim();
        if (!lastQualRow.ref) {
          lastQualRow.ref = extra;
          lastQualRow.status = classifyQualStatus(lastQualRow.result, lastQualRow.ref);
        } else {
          lastQualRow.note = appendRef(lastQualRow.note, extra);
        }
        continue;
      }
      if (!isSectionTitleLike(stripped) && !isQualSkipLine(stripped)) {
        unparsedLines.push(stripped);
      }
      continue;
    }

    if (lastRow && looksLikeContinuationRef(stripped)) {
      lastRow.ref = appendRef(lastRow.ref, stripped);
      continue;
    }

    const row = parseCandidateRow(stripped, currentSection, currentDrawTime);
    if (row) {
      let rowType = classifyRowType(row.value, row.ref, row.unit);
      if (FORCE_QUANTITATIVE_KEYWORDS.some(k => currentSection.includes(k))) {
        rowType = "quantitative";
      }

      if (rowType === "qualitative") {
        const qRow: QualRow = {
          item: row.name, result: row.value, unit: row.unit, ref: row.ref,
          status: classifyQualStatus(row.value, row.ref),
          note: "", raw_line: row.raw_line, section: row.section,
          draw_time: row.draw_time, table_title: row.table_title
        };
        qualRows.push(qRow);
        lastQualRow = qRow; lastRow = null;
      } else {
        rows.push(row);
        lastRow = row; lastQualRow = null;
      }
      continue;
    }

    if (
      !isSectionTitleLike(stripped) &&
      !Array.from(SKIP_CONTAIN).some(k => stripped.includes(k)) &&
      !RANGE_LIKE_NAME_RE.test(stripped) &&
      !(splitColumns(stripped).length === 1 && PB_MORPHOLOGY_SUBHEADINGS.has(stripped))
    ) {
      unparsedLines.push(stripped);
    }
  }

  return { rows, qualRows, unparsedLines, reportLines };
}
