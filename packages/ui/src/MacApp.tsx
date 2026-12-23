import { useEffect, useState } from 'react';
import { formatBytes } from '@jt/core';
import { useApp } from './context.ts';
import { useT } from './i18n.tsx';
import { Ico } from './icons.tsx';
import { SOURCE_URL } from './platform.ts';

interface Index { version: string; files: { arch: 'arm' | 'intel'; name: string; size: number; sha256: string }[] }
/** 웹에서만 보이는 macOS 앱 받기 화면. */
export function MacApp() {
  const { x } = useT(); const { platform } = useApp(); const [d, setD] = useState<Index | null>(); const base = platform.macApp ?? '';
  useEffect(() => { void fetch(`${base}index.json`).then((r) => (r.ok ? (r.json() as Promise<Index>) : null)).catch(() => null).then(setD); }, [base]);
  return <div className="jt-narrow"><h1>{x('Mac 앱', 'Mac app')}</h1><p>{x('웹과 같은 도구를 인터넷 없이 씁니다. 폴더째 처리하고, 결과를 정한 폴더에 바로 저장하고, Finder에서 파일을 열 수 있습니다. 글자 인식은 더 정확한 Apple 엔진을 씁니다.', 'The same tools, with no internet needed. Process whole folders, save straight to a folder you choose and open files from Finder. Text recognition uses the more accurate Apple engine.')}</p>
    <section><h2 className="jt-h2">{x('받기', 'Download')}</h2>{d === null ? <p className="j-callout j-callout--warn" role="alert"><Ico name="alert" /><span>{x('지금은 앱을 받을 수 없습니다. 인터넷 연결을 확인해 주세요.', 'The app cannot be downloaded right now. Check your internet connection.')}</span></p>
      : d && <><div className="jt-dmg">{d.files.map((f) => <div key={f.arch}><a className={`j-btn ${f.arch === 'arm' ? 'j-btn--primary' : 'j-btn--secondary'}`} href={`${base}${f.name}`} download={f.name}><Ico name="download" />{f.arch === 'arm' ? x('Apple Silicon용 받기', 'Download for Apple Silicon') : x('Intel용 받기', 'Download for Intel')}</a><p className="j-field__hint">{f.arch === 'arm' ? x('M1 이후의 Mac', 'Macs with M1 or later') : x('2020년 이전 Mac 대부분. 실제 Intel Mac에서는 아직 시험하지 못했습니다.', 'Most Macs before 2020. Not yet tested on a real Intel Mac.')} · {formatBytes(f.size)}</p></div>)}</div>
        <p className="jt-muted">{x(`${d.version}판, macOS 14 이상. 어떤 Mac인지는 Apple 메뉴 → 이 Mac에 관하여에서 볼 수 있습니다.`, `Version ${d.version}, macOS 14 or later. Apple menu → About This Mac shows which kind you have.`)}</p>
        <p className="jt-muted">{x('GPL-2.0-or-later로 배포합니다.', 'Released under GPL-2.0-or-later.')} <a href={SOURCE_URL} target="_blank" rel="noreferrer">{x('소스 코드', 'Source code')}</a> · <a href="THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">{x('오픈소스 라이선스', 'Open-source licences')}</a></p>
        <details className="jt-more"><summary>{x('파일 확인값 (SHA-256)', 'Checksums (SHA-256)')}</summary>{d.files.map((f) => <p key={f.arch}>{f.name}<br /><code className="jt-sha">{f.sha256}</code></p>)}</details></>}</section>
    <section><h2 className="jt-h2">{x('처음 열 때', 'Opening it the first time')}</h2><p>{x('Apple의 확인(공증)을 받지 않은 앱이라, 처음 한 번은 macOS가 막습니다.', 'The app is not notarized by Apple, so macOS blocks it the first time.')}</p>
      <ol>{[x('받은 DMG를 열고 앱을 응용 프로그램 폴더로 옮깁니다.', 'Open the DMG and drag the app to Applications.'), x('앱을 한 번 엽니다. 경고가 나오면 완료를 누릅니다.', 'Open the app once. When the warning appears, choose Done.'), x('시스템 설정 → 개인정보 보호 및 보안 아래쪽에서 그래도 열기를 누릅니다.', 'In System Settings → Privacy & Security, scroll down and choose Open Anyway.')].map((s) => <li key={s}>{s}</li>)}</ol></section></div>;
}
