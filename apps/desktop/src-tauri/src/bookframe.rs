//! 설치된 BookFrame 실행. 사용자가 파일 창에서 고른 것만 쓰고, 셸 없이 정해진 인자로, 임시 폴더 안에서만 돌린다.
use serde::Deserialize;
use serde_json::Value;
use std::fs;
use std::io::Read;
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const LIMIT: Duration = Duration::from_secs(600);
const KINDS: [&str; 9] = ["md", "markdown", "txt", "docx", "png", "jpg", "jpeg", "webp", "gif"];
/// 넘길 수 있는 설정. packages/engines/src/bookframe.ts의 ALLOW와 같다. 경로나 스타일시트는 받지 않는다.
const TOP: [&str; 12] = ["title", "subtitle", "author", "lang", "edition", "copyright", "output", "chapter_level", "soft_breaks", "join_broken_lines", "print", "theme"];
const PRINT: [&str; 3] = ["bleed", "marks", "chapter_start"];
const THEME: [&str; 7] = ["template", "page", "body_font", "font_size", "line_height", "header", "line_break"];

#[derive(Deserialize)]
struct Head { config: Value, files: Vec<Part> }
#[derive(Deserialize)]
struct Part { name: String, len: usize }

pub fn valid(p: &Path) -> bool { p.is_absolute() && p.file_name().is_some_and(|n| n == "bookframe") && fs::metadata(p).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0) }
fn plain(v: &Value) -> bool { match v { Value::String(s) => s.len() <= 1500 && !s.chars().any(|c| c.is_control() && c != '\n' && c != '\t'), Value::Number(_) | Value::Bool(_) => true, _ => false } }
fn config_ok(v: &Value) -> bool {
    let Some(o) = v.as_object() else { return false };
    o.iter().all(|(k, v)| TOP.contains(&k.as_str()) && match k.as_str() { "print" => inner(v, &PRINT), "theme" => inner(v, &THEME), _ => plain(v) })
}
fn inner(v: &Value, allow: &[&str]) -> bool { v.as_object().is_some_and(|o| o.iter().all(|(k, v)| allow.contains(&k.as_str()) && plain(v))) }
fn name_ok(n: &str) -> bool { super::files::safe_relative(n).is_some() && n.split('/').all(|x| !x.starts_with('-')) && n.rsplit_once('.').is_some_and(|(_, e)| KINDS.contains(&e.to_lowercase().as_str())) }
/// [머리말 길이 4바이트][머리말 JSON][파일들] → [보고서 길이 4바이트][보고서 JSON][PDF]
pub fn build(bin: &Path, body: &[u8]) -> Result<Vec<u8>, String> {
    if !valid(bin) { return Err("no-bookframe".into()); }
    let n = u32::from_le_bytes(body.get(..4).ok_or("frame")?.try_into().unwrap()) as usize; let mut at = 4usize.checked_add(n).ok_or("frame")?;
    let head: Head = serde_json::from_slice(body.get(4..at).ok_or("frame")?).map_err(|e| e.to_string())?;
    if !config_ok(&head.config) { return Err("config".into()); } if head.files.is_empty() || head.files.len() > 2000 { return Err("files".into()); }
    let dir = tempfile::Builder::new().prefix("jt-book-").tempdir().map_err(|e| e.to_string())?; let src = dir.path().join("book"); fs::create_dir(&src).map_err(|e| e.to_string())?;
    for f in &head.files { if !name_ok(&f.name) { return Err("file name".into()); } let end = at.checked_add(f.len).ok_or("frame")?; let b = body.get(at..end).ok_or("frame")?; at = end; let p = src.join(&f.name); fs::create_dir_all(p.parent().unwrap()).and_then(|_| fs::write(&p, b)).map_err(|e| e.to_string())?; }
    if at != body.len() { return Err("frame".into()); }
    let (out, report) = (dir.path().join("out.pdf"), dir.path().join("report.json")); let home = std::env::var("HOME").unwrap_or_default();
    let mut c = Command::new(bin).arg("build").arg(&src).arg("--out").arg(&out).arg("--report").arg(&report).arg("--config").arg(head.config.to_string()).current_dir(dir.path()).env_clear().env("HOME", home).env("PATH", "/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin").env("LANG", "en_US.UTF-8").env("TMPDIR", dir.path()).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).process_group(0).spawn().map_err(|e| e.to_string())?;
    let group = format!("-{}", c.id()); let stop = || { let _ = Command::new("/bin/kill").args(["-KILL", "--", &group]).status(); };
    let mut pipe = c.stderr.take().unwrap(); let reader = std::thread::spawn(move || { let mut s = vec![]; let _ = pipe.by_ref().take(64 * 1024).read_to_end(&mut s); let _ = std::io::copy(&mut pipe, &mut std::io::sink()); s });
    let start = Instant::now(); let status = loop { match c.try_wait().map_err(|e| e.to_string())? { Some(s) => break s, None if start.elapsed() > LIMIT => { stop(); let _ = c.wait(); return Err("timeout".into()); } None => std::thread::sleep(Duration::from_millis(50)) } };
    if !status.success() { stop(); let e = String::from_utf8_lossy(&reader.join().unwrap_or_default()).trim().lines().last().unwrap_or("").replace(&*dir.path().to_string_lossy(), ""); return Err(if e.is_empty() { "failed".into() } else { e.chars().take(300).collect() }); }
    let r = fs::read(report).map_err(|e| e.to_string())?; let mut all = (r.len() as u32).to_le_bytes().to_vec(); all.extend(r); all.extend(fs::read(out).map_err(|e| e.to_string())?); Ok(all)
}
pub fn load(file: &Path) -> Option<PathBuf> { fs::read_to_string(file).ok().map(PathBuf::from).filter(|p| valid(p)) }

#[cfg(test)]
mod tests {
    use super::*;
    fn body(cfg: &str, name: &str) -> Vec<u8> { let j = format!(r#"{{"config":{cfg},"files":[{{"name":"{name}","len":3}}]}}"#); let mut b = (j.len() as u32).to_le_bytes().to_vec(); b.extend(j.as_bytes()); b.extend(b"abc"); b }
    fn fake(d: &Path, script: &str) -> PathBuf { let p = d.join("bookframe"); fs::write(&p, script).unwrap(); fs::set_permissions(&p, fs::Permissions::from_mode(0o755)).unwrap(); p }
    #[test]
    fn 정해진_인자로만_부르고_결과를_돌려준다() {
        let d = tempfile::tempdir().unwrap(); let bin = fake(d.path(), "#!/bin/sh\n[ \"$1\" = build ] || exit 3\ncp \"$2/a.md\" \"$4\"\nprintf '{\"pages\":1}' > \"$6\"\n"); let r = build(&bin, &body(r#"{"title":"책 $(id)"}"#, "a.md")).unwrap(); let n = u32::from_le_bytes(r[..4].try_into().unwrap()) as usize; assert_eq!(&r[4..4 + n], b"{\"pages\":1}"); assert_eq!(&r[4 + n..], b"abc");
    }
    #[test]
    fn 모르는_설정과_이름을_거절한다() {
        let d = tempfile::tempdir().unwrap(); let bin = fake(d.path(), "#!/bin/sh\nexit 0\n");
        for (c, n) in [(r#"{"stylesheet":"/x.css"}"#, "a.md"), (r#"{"theme":{"font_file":"/x"}}"#, "a.md"), ("[]", "a.md"), ("{}", "../a.md"), ("{}", "book.json"), ("{}", "-x.md"), ("{}", "a.sh")] { assert!(build(&bin, &body(c, n)).is_err(), "{c} {n}"); }
        assert!(!valid(Path::new("/bin/sh"))); assert!(!valid(Path::new("bookframe")));
    }
}
