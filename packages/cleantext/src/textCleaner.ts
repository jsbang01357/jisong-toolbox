// @ts-nocheck CleanText에서 복사함. 직접 고치지 말고 npm run sync:cleantext를 쓴다.
import { RECORD_STARTERS, SECTION_CANONICAL_MAP } from './constants';

function escapeRegExp(string: string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // $& means the whole matched string
}

export function cleanEmrFullwidthSpaces(text: string, preserveIndent: boolean = false): string {
  if (preserveIndent) {
    return text.replace(/\u3000/g, '    ');
  }
  return text.replace(/\u3000/g, ' ');
}

type LineType = 'lab' | 'order' | 'narrative' | 'empty' | 'header';

export function classifyLine(line: string): LineType {
  const stripped = line.trim();
  if (!stripped) return 'empty';

  if (/^(Problem|S|O|A|P(?:\(.*?\))?|기본정보|진단정보|의뢰내용|회신내용|주호소|현병력|과거력|계획)\s*>?\s*$/.test(stripped)) {
    return 'header';
  }

  const hasNumber = /\d+\.?\d*/.test(stripped);
  // Negative lookbehinds are supported in modern ES
  const hasFlag = /[▲▼↑↓★]/.test(stripped) || /(?<!\w)[HL](?!\w)/.test(stripped);
  const hasUnit = /(?:mg\/dL|mmol\/L|mEq\/L|g\/dL|U\/L|μmol\/L|pg\/mL|ng\/mL|cells\/μL|mm\/hr|IU\/L|ng\/L|mcg\/L)\b|%/i.test(stripped);
  const hasRefRange = /\b\d+\.?\d*\s*[~–\-]\s*\d+\.?\d*\b/.test(stripped);
  const hasLabPrefix = /^\s*\((혈액|응급|일반|화학|뇨|면역|미생물|분자|진단|수탁)\)/.test(stripped);

  const labKeywordsSafe = [
    'HbA1c', 'Glucose', 'Osmol', 'C-Peptide', 'Albumin', 'Protein', 'Bilirubin', 
    'Lipase', 'Amylase', 'Troponin', 'D-dimer', 'Fibrinogen', 'Lactate', 'Ketone', '베타케톤'
  ];
  const hasKwSafe = labKeywordsSafe.some(kw => new RegExp(`\\b${escapeRegExp(kw)}\\b`, 'i').test(stripped));

  const labKeywordsStrict = [
    'BUN', 'Cr', 'GFR', 'Na', 'K', 'Cl', 'Ca', 'Phos', 'WBC', 'Hb', 'Hgb',
    'Plt', 'PLT', 'AST', 'ALT', 'ALP', 'BNP', 'CRP', 'ESR', 'PCT', 'LDH', 'CPK',
    'PT', 'aPTT', 'INR', 'pH', 'pCO2', 'pO2', 'HCO3', 'BE', 'FENa', 'FEUrea'
  ];
  const hasKwStrict = labKeywordsStrict.some(kw => new RegExp(`\\b${escapeRegExp(kw)}\\b`).test(stripped));

  const hasLabKeyword = hasKwSafe || hasKwStrict;

  if (/^\s*E'\s+[\d\-]+/.test(stripped)) return 'lab';
  if (/^\s*(V|A)BGA\s+[\d.\-\s]+/.test(stripped)) return 'lab';

  let labSignals = 0;
  if (hasFlag) labSignals++;
  if (hasUnit) labSignals++;
  if (hasRefRange) labSignals += 2;
  if (hasLabPrefix) labSignals++;
  if (hasLabKeyword) labSignals += 2;

  if (hasNumber && labSignals >= 2) return 'lab';

  if (/^\s*\d{4}[-/.]?\d{2}[-/.]?\d{2}/.test(stripped)) {
    const parts = stripped.split(/\s+/);
    if (parts.length >= 3) return 'order';
  }

  return 'narrative';
}

export function normalizeSpacesForLine(line: string, lineType: LineType): string {
  if (lineType === 'empty' || lineType === 'header') return line;

  if (lineType === 'narrative') {
    const leading = line.length - line.trimStart().length;
    const indent = leading > 0 ? ' ' : '';
    const body = line.trim().replace(/ {2,}/g, ' ');
    if (!body) return '';
    return indent + body;
  }

  if (lineType === 'lab' || lineType === 'order') {
    const stripped = line.trim();
    if (!stripped) return '';
    let normalized = stripped.replace(/ {3,}/g, '\t');
    normalized = normalized.replace(/\t +/g, '\t');
    normalized = normalized.replace(/ +\t/g, '\t');
    normalized = normalized.replace(/\t{2,}/g, '\t');
    return '\t' + normalized;
  }

  return line;
}

export function cleanEmrNormalizeSpaces(text: string): string {
  const lines = text.split(/\r?\n/);
  return lines.map(line => {
    const lineType = classifyLine(line);
    return normalizeSpacesForLine(line, lineType);
  }).join('\n');
}

export function cleanEmrBlockSeparator(text: string): string {
  const startersPattern = RECORD_STARTERS.map(escapeRegExp).join('|');
  const recordHeaderPattern = new RegExp(
    `^(?<type>${startersPattern})\\s*/\\s*` +
    `(?<author>[^(]+)\\((?<status>[^)]+)\\)\\s*` +
    `\\[기록일:\\s*(?<date>\\S+)\\]\\s*` +
    `(?<created>\\S+\\s+\\S+)` +
    `(?:\\s*수정>\\s*(?<modified>\\S+\\s+\\S+))?`
  );

  const orderPattern = /^(?<author>\S+)\s+처방\s*(?:\[기록일:\s*(?<date>\S+)\])?\s*(?<rest>.*)/;

  const lines = text.split(/\r?\n/);
  const result: string[] = [];
  let isFirstBlock = true;

  for (const line of lines) {
    const match = recordHeaderPattern.exec(line.trim());
    if (match && match.groups) {
      if (!isFirstBlock) result.push('');
      const header = '='.repeat(50);
      result.push(header);
      
      let meta = `${match.groups.type} | ${match.groups.author.trim()} | ${match.groups.status.trim()} | ${match.groups.date.trim()} ${match.groups.created.trim()}`;
      if (match.groups.modified) {
        meta += ` | 수정: ${match.groups.modified.trim()}`;
      }
      result.push(meta);
      result.push(header);
      isFirstBlock = false;
      continue;
    }

    const orderMatch = orderPattern.exec(line.trim());
    if (orderMatch && orderMatch.groups && line.includes('처방')) {
      if (!isFirstBlock) result.push('');
      const header = '='.repeat(50);
      result.push(header);
      
      let meta = `처방 | ${orderMatch.groups.author.trim()}`;
      if (orderMatch.groups.date) {
        meta += ` | ${orderMatch.groups.date.trim()}`;
      }
      result.push(meta);
      result.push(header);
      isFirstBlock = false;
      continue;
    }

    result.push(line);
  }

  return result.join('\n');
}

export function cleanEmrSectionHeaders(text: string): string {
  const lines = text.split(/\r?\n/);
  const result: string[] = [];
  
  const sectionPattern = /^\s*([^>]+?)\s*>\s*$/;
  for (const line of lines) {
    const match = sectionPattern.exec(line);
    if (match) {
      const rawSection = match[1].trim();
      if (/\d+\s*(?:mg|mL|mmHg|%|L|kg|cm|bpm)/i.test(rawSection)) {
        result.push(line);
        continue;
      }

      const canonical = SECTION_CANONICAL_MAP[rawSection];
      if (canonical) {
        result.push(`\n[${canonical}]`);
        continue;
      }
      
      let found = false;
      for (const [key, value] of Object.entries(SECTION_CANONICAL_MAP)) {
        if (rawSection.includes(key) || key.includes(rawSection)) {
          result.push(`\n[${value}]`);
          found = true;
          break;
        }
      }
      
      if (!found) {
        result.push(`\n[${rawSection}]`);
      }
    } else {
      result.push(line);
    }
  }

  return result.join('\n');
}

export function cleanEmrEmptyLines(text: string): string {
  return text.replace(/\n{3,}/g, '\n\n');
}

export function cleanEmrProblemList(text: string): string {
  const lines = text.split(/\r?\n/);
  const result: string[] = [];
  
  const alphaPattern = /^\s*#([A-Z])\.\s+(.+)/;
  const numPattern = /^\s*#(\d+)\.\s+(.+)/;
  const subItemPattern = /^\s{2,}(.+)/;
  
  let activeIssues: string[] = [];
  let pmhItems: string[] = [];
  
  const flushLists = () => {
    if (activeIssues.length > 0) {
      result.push("\t[Active Issues]");
      result.push(...activeIssues);
      activeIssues = [];
    }
    if (pmhItems.length > 0) {
      result.push("\t[Past History / Comorbidity]");
      result.push(...pmhItems);
      pmhItems = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const alphaMatch = alphaPattern.exec(line);
    const numMatch = numPattern.exec(line);
    
    if (alphaMatch) {
      let bulletLine = `\t - ${alphaMatch[1]}. ${alphaMatch[2].trim()}`;
      let j = i + 1;
      while (j < lines.length) {
        const subMatch = subItemPattern.exec(lines[j]);
        if (subMatch && !alphaPattern.test(lines[j]) && !numPattern.test(lines[j])) {
          bulletLine += "\n\t\t" + lines[j].trim();
          j++;
        } else {
          break;
        }
      }
      activeIssues.push(bulletLine);
      i = j;
      continue;
    } else if (numMatch) {
      let bulletLine = `\t - ${numMatch[1]}. ${numMatch[2].trim()}`;
      let j = i + 1;
      while (j < lines.length) {
        const subMatch = subItemPattern.exec(lines[j]);
        if (subMatch && !alphaPattern.test(lines[j]) && !numPattern.test(lines[j])) {
          bulletLine += "\n\t\t" + lines[j].trim();
          j++;
        } else {
          break;
        }
      }
      pmhItems.push(bulletLine);
      i = j;
      continue;
    } else {
      if (activeIssues.length > 0 || pmhItems.length > 0) {
        flushLists();
      }
      result.push(line);
    }
    i++;
  }
  
  flushLists();
  return result.join('\n');
}

export function cleanEmrSpecialMarkers(text: string): string {
  return text.replace(/[★△▽●○◆◇■□]/g, '');
}

/**
 * Executes all cleaning steps in the recommended order.
 */
export function runFullTextCleaning(text: string): string {
  let cleaned = text;
  
  // 1. Initial cleanup
  cleaned = cleanEmrFullwidthSpaces(cleaned);
  cleaned = cleanEmrNormalizeSpaces(cleaned);
  
  // 2. Structural cleanup
  cleaned = cleanEmrBlockSeparator(cleaned);
  cleaned = cleanEmrSectionHeaders(cleaned);
  cleaned = cleanEmrProblemList(cleaned);
  
  // 3. Final polish
  cleaned = cleanEmrEmptyLines(cleaned);
  cleaned = cleanEmrSpecialMarkers(cleaned);
  
  return cleaned.trim();
}
