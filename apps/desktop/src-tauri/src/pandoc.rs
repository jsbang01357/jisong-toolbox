//! 설치된 Pandoc 실행. 셸을 거치지 않고 인자를 하나씩 넘기며, 허용 목록에 있는 옵션만 받는다.
use serde::Deserialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::os::unix::fs::OpenOptionsExt;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const FLAGS: [&str; 9] = ["wrap", "standalone", "table-of-contents", "number-sections", "citeproc", "track-changes", "html-math-method", "split-level", "syntax-highlighting"];
const FILES: [&str; 4] = ["bibliography", "csl", "reference-doc", "epub-cover-image"];
const MATH: [&str; 1] = ["mathml"];
const PLACES: [&str; 3] = ["/opt/homebrew/bin/pandoc", "/usr/local/bin/pandoc", "/usr/bin/pandoc"];
const LIMIT: Duration = Duration::from_secs(180);

#[derive(Deserialize)]
pub struct Head { pub from: String, pub to: String, pub flags: BTreeMap<String, Value>, pub files: Vec<FileHead>, pub input: usize }
#[derive(Deserialize)]
pub struct FileHead { pub key: String, pub name: String, pub len: usize }

/// 본문은 [머리말 길이 4바이트][머리말 JSON][입력][파일들] 순서로 한 덩어리로 받는다.
pub fn parse(body: &[u8]) -> Result<(Head, Vec<&[u8]>), String> {
    let n = u32::from_le_bytes(body.get(..4).ok_or("frame")?.try_into().unwrap()) as usize;
    let head: Head = serde_json::from_slice(body.get(4..4usize.checked_add(n).ok_or("frame")?).ok_or("frame")?).map_err(|e| e.to_string())?;
    let mut at = 4 + n; let mut parts = vec![];
    for len in std::iter::once(head.input).chain(head.files.iter().map(|f| f.len)) { let end = at.checked_add(len).ok_or("frame")?; parts.push(body.get(at..end).ok_or("frame")?); at = end; }
    if at != body.len() { return Err("frame".into()); }
    Ok((head, parts))
}
fn format_ok(s: &str) -> bool { !s.is_empty() && s.len() < 400 && s.starts_with(|c: char| c.is_ascii_lowercase()) && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '+' | '-')) }
fn value_ok(s: &str) -> bool { !s.is_empty() && s.len() < 40 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') }
fn file_name(f: &FileHead) -> String { let ext: String = Path::new(&f.name).extension().map(|e| e.to_string_lossy().chars().filter(|c| c.is_ascii_alphanumeric()).take(8).collect()).unwrap_or_default(); format!("f_{}.{}", f.key, ext) }
pub fn args(h: &Head, dir: &Path) -> Result<Vec<String>, String> {
    if !format_ok(&h.from) || !format_ok(&h.to) { return Err("format".into()); }
    let mut a = vec!["--sandbox".to_string(), format!("--from={}", h.from), format!("--to={}", h.to), format!("--output={}", dir.join("output").display())];
    for (k, v) in &h.flags {
        if !FLAGS.contains(&k.as_str()) { return Err(format!("flag: {k}")); }
        let s = match v { Value::Bool(false) => continue, Value::Bool(true) => { a.push(format!("--{k}")); continue } Value::String(s) => s.clone(), Value::Number(n) => n.to_string(), _ => return Err(format!("flag: {k}")) };
        if !value_ok(&s) { return Err(format!("flag: {k}")); }
        if k == "html-math-method" { if !MATH.contains(&s.as_str()) { return Err(format!("flag: {k}")); } a.push(format!("--{s}")); } else { a.push(format!("--{k}={s}")); }
    }
    for f in &h.files { if !FILES.contains(&f.key.as_str()) { return Err(format!("file: {}", f.key)); } a.push(format!("--{}={}", f.key, dir.join(file_name(f)).display())); }
    a.push(dir.join("input").display().to_string()); Ok(a)
}
pub fn find() -> Option<PathBuf> { PLACES.iter().map(PathBuf::from).find(|p| p.is_file()) }
/// 3.8부터 쓰는 옵션이 있어 그보다 낮은 판은 없는 것으로 본다.
pub fn version() -> Option<String> {
    let out = Command::new(find()?).arg("--version").env_clear().output().ok()?;
    let v = String::from_utf8_lossy(&out.stdout).lines().next()?.split_whitespace().nth(1)?.to_string();
    let mut n = v.split('.').map(|x| x.parse::<u32>().unwrap_or(0)); (n.next()? * 1000 + n.next().unwrap_or(0) >= 3008).then_some(v)
}
fn put(p: &Path, b: &[u8]) -> Result<(), String> { fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(p).and_then(|mut f| f.write_all(b)).map_err(|e| e.to_string()) }
pub fn convert(body: &[u8]) -> Result<Vec<u8>, String> {
    let bin = find().ok_or("no-pandoc")?; let (h, parts) = parse(body)?;
    let dir = tempfile::Builder::new().prefix("jt-").tempdir().map_err(|e| e.to_string())?; // 끝나거나 실패하면 폴더째 지워진다
    put(&dir.path().join("input"), parts[0])?;
    for (f, b) in h.files.iter().zip(&parts[1..]) { if !FILES.contains(&f.key.as_str()) { return Err(format!("file: {}", f.key)); } put(&dir.path().join(file_name(f)), b)?; }
    let mut child = Command::new(bin).args(args(&h, dir.path())?).current_dir(dir.path()).env_clear().env("HOME", dir.path()).env("PATH", "/usr/bin:/bin").env("LANG", "en_US.UTF-8").stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    let mut pipe = child.stderr.take().unwrap(); let reader = std::thread::spawn(move || { let mut s = vec![]; let _ = pipe.by_ref().take(64 * 1024).read_to_end(&mut s); let _ = std::io::copy(&mut pipe, &mut std::io::sink()); s });
    let start = Instant::now();
    let status = loop { match child.try_wait().map_err(|e| e.to_string())? { Some(s) => break s, None if start.elapsed() > LIMIT => { let _ = child.kill(); let _ = child.wait(); return Err("timeout".into()); } None => std::thread::sleep(Duration::from_millis(15)) } };
    let err = String::from_utf8_lossy(&reader.join().unwrap_or_default()).chars().take(500).collect::<String>();
    if !status.success() { return Err(if err.is_empty() { "failed".into() } else { err }); }
    fs::read(dir.path().join("output")).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn head(from: &str, to: &str, k: &str, v: Value) -> Head { Head { from: from.into(), to: to.into(), flags: BTreeMap::from([(k.to_string(), v)]), files: vec![], input: 0 } }
    #[test]
    fn 허용한_옵션만_넘긴다() {
        let d = Path::new("/t"); assert!(args(&head("markdown+footnotes", "docx", "wrap", "none".into()), d).unwrap().contains(&"--wrap=none".to_string()));
        for (f, t, k, v) in [("markdown", "docx", "lua-filter", "x.lua"), ("markdown", "/tmp/w.lua", "wrap", "none"), ("a --lua-filter=x", "docx", "wrap", "none"), ("markdown", "docx", "wrap", "none --filter=x"), ("markdown", "html5", "html-math-method", "mathjax"), ("-markdown", "docx", "wrap", "none")] { assert!(args(&head(f, t, k, v.into()), d).is_err(), "{k} {v}"); }
        let mut h = head("markdown", "docx", "wrap", "none".into()); h.files.push(FileHead { key: "extract-media".into(), name: "x".into(), len: 0 }); assert!(args(&h, d).is_err());
    }
    #[test]
    fn 잘린_요청을_거절한다() { assert!(parse(&[]).is_err()); assert!(parse(&[255, 255, 255, 255, 1]).is_err()); let j = br#"{"from":"markdown","to":"html5","flags":{},"files":[],"input":9}"#; let mut b = (j.len() as u32).to_le_bytes().to_vec(); b.extend(j); b.extend(b"abc"); assert!(parse(&b).is_err()); }
    #[test]
    fn 실제로_변환한다() {
        if version().is_none() { return; }
        let j = r#"{"from":"markdown","to":"html5","flags":{"wrap":"none"},"files":[],"input":9}"#.as_bytes(); let mut b = (j.len() as u32).to_le_bytes().to_vec(); b.extend(j); b.extend("# 안녕".as_bytes().iter().chain(b"\n")); 
        assert!(String::from_utf8(convert(&b).unwrap()).unwrap().contains("안녕</h1>"));
    }
}
