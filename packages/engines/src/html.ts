import sanitize from 'sanitize-html';

const MATHML = 'math semantics annotation mrow mi mn mo ms mtext mspace mfrac msqrt mroot mstyle merror mpadded mphantom msub msup msubsup munder mover munderover mtable mtr mtd menclose mmultiscripts mprescripts none'.split(' ');
/** 문서에서 나온 HTML을 그대로 믿지 않는다. 스크립트, 이벤트, 폼, 프레임, 외부 불러오기를 모두 뺀다. */
export function cleanHtml(html: string, o: { remoteImages?: boolean } = {}): string {
  return sanitize(html, {
    allowedTags: [...sanitize.defaults.allowedTags, 'img', 'del', 'ins', 'details', 'summary', 'input', 'h1', 'h2', 'colgroup', 'col', 'figure', 'figcaption', ...MATHML],
    allowedAttributes: {
      '*': ['id', 'class', 'title', 'lang', 'dir', 'role', 'aria-label', 'aria-hidden', 'style', 'data-cites'],
      a: ['href', 'name'], img: ['src', 'alt', 'width', 'height'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan', 'scope'], ol: ['start', 'type'], li: ['value'], col: ['span'], input: ['type', 'checked', 'disabled'],
      math: ['display', 'xmlns'], annotation: ['encoding'], mo: ['stretchy', 'fence', 'form', 'separator', 'accent', 'largeop', 'movablelimits', 'lspace', 'rspace', 'minsize', 'maxsize', 'symmetric'], mi: ['mathvariant'], mstyle: ['displaystyle', 'scriptlevel', 'mathvariant'], mspace: ['width', 'height', 'depth'], mtable: ['columnalign', 'rowspacing', 'columnspacing'], mtd: ['columnalign'], mfrac: ['linethickness'], mover: ['accent'], munder: ['accentunder'], menclose: ['notation'], mpadded: ['width', 'height', 'depth', 'lspace', 'voffset'], mtext: ['mathvariant'], mn: ['mathvariant'], mrow: ['mathcolor'],
    },
    allowedStyles: { '*': { 'text-align': [/^(left|right|center|justify)$/], width: [/^[\d.]+(%|px|em|in|cm|pt)$/], height: [/^[\d.]+(px|em|in|cm|pt)$/], 'list-style-type': [/^[a-z-]+$/] } },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'], allowedSchemesByTag: { img: o.remoteImages ? ['data', 'http', 'https'] : ['data'] }, allowProtocolRelative: false,
    transformTags: { input: (_t, a) => ({ tagName: 'input', attribs: { type: 'checkbox', disabled: 'disabled', ...('checked' in a ? { checked: '' } : {}) } }) },
    parser: { lowerCaseAttributeNames: true },
  });
}
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const DOC_CSS = `:root{color-scheme:light}*{box-sizing:border-box}body{font-family:Pretendard,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;color:#19243a;background:#fff;font-size:16px;line-height:1.75;max-width:46em;margin:0 auto;padding:2rem 1.25rem;word-break:keep-all;overflow-wrap:anywhere}h1,h2,h3,h4,h5,h6{line-height:1.35;margin:1.8em 0 .6em}h1{font-size:1.75em}h2{font-size:1.4em}h3{font-size:1.15em}p,ul,ol,dl{margin:.75em 0}a{color:#173fb9}code,pre{font-family:ui-monospace,"SF Mono",Menlo,Consolas,"D2Coding",monospace;font-size:.92em}code{background:#eef2f9;border-radius:4px;padding:.1em .3em}pre{background:#f5f7fb;border:1px solid #e2e8f1;border-radius:8px;padding:.9em 1.1em;overflow-x:auto}pre code{background:none;padding:0}table{border-collapse:collapse;margin:1.2em 0;max-width:100%}th,td{border:1px solid #cdd7e6;padding:.45em .7em;vertical-align:top}th{background:#f5f7fb}blockquote{margin:1.2em 0;padding:.1em 1.1em;border-left:3px solid #cdd7e6;color:#52627b}img{max-width:100%;height:auto}figure{margin:1.4em 0;text-align:center}figcaption{color:#52627b;font-size:.9em}hr{border:0;border-top:1px solid #cdd7e6;margin:2em 0}.task-list{list-style:none;padding-left:.5em}@media print{body{max-width:none;padding:0;font-size:11pt}pre,table,img,figure{break-inside:avoid}h1,h2,h3{break-after:avoid}}@page{margin:22mm 18mm}`;
export const htmlPage = (body: string, title: string, lang = 'ko') => `<!doctype html>\n<html lang="${escapeHtml(lang)}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(title)}</title>\n<style>${DOC_CSS}</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
