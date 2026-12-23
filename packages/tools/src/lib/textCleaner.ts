/**
 * jisong_cloud의 worker/src/lib/textCleaner.ts에서 옮겨 옴. 원본은 app/text_cleaner.py이고,
 * tests/fixtures/jcloud-parity.json으로 출력이 같은지 확인한다.
 *
 * Python's regex \w, \d, \s and str.splitlines()/str.split() are Unicode-aware
 * and JavaScript's are not, so those are spelled out to keep Korean (and other
 * non-ASCII) text behaving exactly as before.
 */

const LINE_BREAK = /\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/;

/** str.splitlines(): no trailing empty element after a final line break. */
export function splitlines(text: string): string[] {
  if (!text) return [];
  const lines = text.split(LINE_BREAK);
  if (lines.length && lines[lines.length - 1] === "" && LINE_BREAK.test(text.slice(-2))) {
    lines.pop();
  }
  return lines;
}

/** " ".join(s.split()) */
function collapseWhitespace(text: string): string {
  return text.split(/\s+/u).filter(Boolean).join(" ");
}

/** str.strip() */
function strip(text: string): string {
  return text.replace(/^\s+|\s+$/gu, "");
}

export function cleanAiMode(text: string, convertNumberedLists = false): string {
  if (!text) return text;
  let cleaned = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  cleaned = cleaned.replace(/\t/g, " ");
  cleaned = cleaned.replace(/^[ \t]*([\-—–_=*]{3,}|⸻)[ \t]*$/gmu, "");
  cleaned = cleaned.replace(/^[ \t]*([•·●○◦▪■□◆◇‣⁃*\-–—])[ \t]+/gmu, "- ");
  cleaned = cleaned.replace(/^[ \t]*-\s*/gmu, "- ");
  if (convertNumberedLists) {
    cleaned = cleaned.replace(/^[ \t]*\d+[.)][ \t]+/gmu, "- ");
  }
  cleaned = cleaned.replace(/[ \t]+$/gm, "");
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n");
  return strip(cleaned);
}

function normalizeText(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\t/g, " ");
}

function stripMarkdownInline(text: string, keepLinkUrls: boolean): string {
  let out = text;
  if (keepLinkUrls) {
    out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, "$1 ($2)");
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
  } else {
    out = out.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1");
    out = out.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  }
  out = out.replace(/`([^`]+)`/g, "$1");
  out = out.replace(/(\*\*|__)(.*?)\1/g, "$2");
  out = out.replace(/(\*|_)(.*?)\1/g, "$2");
  out = out.replace(/~~(.*?)~~/g, "$1");
  return out;
}

function convertMarkdownText(
  text: string,
  options: { wordStyle: boolean; keepLinkUrls: boolean; keepCodeBlocks: boolean; keepLists: boolean },
): string {
  if (!text) return text;
  let normalized = normalizeText(text);
  const codeBlocks: string[] = [];
  normalized = normalized.replace(/```([^\n`]*)\n?(.*?)```/gs, (_match, _lang: string, code: string) => {
    if (!options.keepCodeBlocks) return "";
    const placeholder = `%%CODEBLOCK${codeBlocks.length}%%`;
    codeBlocks.push(code.replace(/^\n+|\n+$/g, ""));
    return placeholder;
  });

  const lines: string[] = [];
  for (const rawLine of splitlines(normalized)) {
    let line = strip(rawLine);
    if (!line) {
      lines.push("");
      continue;
    }
    if (/^([\-*_])\1{2,}$/.test(line)) {
      lines.push("");
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/u.exec(line);
    if (heading) {
      const value = stripMarkdownInline(strip(heading[2]), options.keepLinkUrls);
      if (options.wordStyle && lines.length && lines[lines.length - 1] !== "") lines.push("");
      lines.push(value);
      if (options.wordStyle) lines.push("");
      continue;
    }
    line = line.replace(/^>\s?/u, "");
    const unordered = /^[-*+]\s+(.+)$/u.exec(line);
    const ordered = /^(\d+)[.)]\s+(.+)$/u.exec(line);
    const task = /^[-*+]\s+\[[ xX]\]\s+(.+)$/u.exec(line);
    if (task) {
      const item = stripMarkdownInline(strip(task[1]), options.keepLinkUrls);
      lines.push(options.keepLists ? `- ${item}` : item);
      continue;
    }
    if (unordered) {
      const item = stripMarkdownInline(strip(unordered[1]), options.keepLinkUrls);
      lines.push(options.keepLists ? `- ${item}` : item);
      continue;
    }
    if (ordered) {
      const item = stripMarkdownInline(strip(ordered[2]), options.keepLinkUrls);
      lines.push(options.keepLists ? `${ordered[1]}. ${item}` : item);
      continue;
    }
    lines.push(stripMarkdownInline(line, options.keepLinkUrls));
  }

  let converted = lines.join("\n");
  codeBlocks.forEach((code, index) => {
    converted = converted.split(`%%CODEBLOCK${index}%%`).join(code);
  });
  converted = converted.replace(/[ \t]+$/gm, "");
  converted = converted.replace(/\n{3,}/g, "\n\n");
  return strip(converted);
}

export type MarkdownOptions = { keep_link_urls?: boolean; keep_code_blocks?: boolean; keep_lists?: boolean };

export function markdownToPlainText(text: string, options: MarkdownOptions = {}): string {
  return convertMarkdownText(text, {
    wordStyle: false,
    keepLinkUrls: options.keep_link_urls ?? true,
    keepCodeBlocks: options.keep_code_blocks ?? true,
    keepLists: options.keep_lists ?? true,
  });
}

export function markdownToWordText(text: string, options: MarkdownOptions = {}): string {
  return convertMarkdownText(text, {
    wordStyle: true,
    keepLinkUrls: options.keep_link_urls ?? true,
    keepCodeBlocks: options.keep_code_blocks ?? true,
    keepLists: options.keep_lists ?? true,
  });
}

export type BasicOptions = {
  opt_tab?: boolean;
  opt_multi_space?: boolean;
  opt_empty_lines?: boolean;
  opt_trim_lines?: boolean;
  opt_line_numbers?: boolean;
  opt_urls?: boolean;
  opt_special_chars?: boolean;
  opt_merge_lines?: boolean;
};

export function applyBasicCleaningOptions(text: string, options: BasicOptions = {}): string {
  const o = {
    opt_tab: true,
    opt_multi_space: true,
    opt_empty_lines: true,
    opt_trim_lines: true,
    opt_line_numbers: false,
    opt_urls: false,
    opt_special_chars: false,
    opt_merge_lines: false,
    ...options,
  };
  let cleaned = text;
  if (o.opt_tab) cleaned = cleaned.replace(/\t/g, " ");
  if (o.opt_trim_lines) cleaned = splitlines(cleaned).map(strip).join("\n");
  if (o.opt_multi_space) cleaned = splitlines(cleaned).map(collapseWhitespace).join("\n");
  if (o.opt_empty_lines) cleaned = cleaned.replace(/\n{3,}/g, "\n\n");
  if (o.opt_line_numbers) cleaned = cleaned.replace(/^\d+[.)]\s*/gmu, "");
  if (o.opt_urls) cleaned = cleaned.replace(/https?:\/\/\S+/gu, "");
  // Python \w = Unicode letters, digits and underscore.
  if (o.opt_special_chars) cleaned = cleaned.replace(/[^\p{L}\p{N}_\s가-힣\-]/gu, "");
  if (o.opt_merge_lines) {
    cleaned = splitlines(cleaned).join(" ");
    cleaned = collapseWhitespace(cleaned);
  }
  return strip(cleaned);
}
