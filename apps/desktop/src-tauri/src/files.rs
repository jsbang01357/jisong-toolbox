//! 파일 접근. 사용자가 창에 놓거나 열기 창에서 고른 경로만 읽고, 정한 결과 폴더에만 쓴다.
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

/// 통째로 읽는 한도와, 나눠 읽거나 옮기는 한도.
const MAX_LOAD: u64 = 1 << 30;
const MAX_FILE: u64 = 64 << 30;
const MAX_PART: u64 = 64 << 20;
const MAX_COUNT: usize = 5000;
/// packages/core/src/files.ts의 SKIP_DIRS, RULE_FILES와 같아야 한다. tests/unit이 견준다.
const SKIP_DIRS: [&str; 35] = [".git", ".hg", ".svn", "node_modules", "bower_components", "dist", "build", "out", "target", ".next", ".nuxt", ".svelte-kit", ".turbo", ".cache", ".parcel-cache", "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", ".tox", ".venv", "venv", "env", ".gradle", ".idea", ".vscode", "coverage", ".nyc_output", "DerivedData", "Pods", ".terraform", ".wrangler", "vendor", ".obsidian", ".trash"];
const RULE_FILES: [&str; 2] = [".gitignore", ".toolboxignore"];
fn wanted(n: &str, dir: bool, source: bool) -> bool { if !source { return !n.starts_with('.'); } if dir { !SKIP_DIRS.contains(&n) && (!n.starts_with('.') || n == ".github") } else { !n.starts_with('.') || RULE_FILES.contains(&n) } }

#[derive(Default)]
pub struct Access { pub readable: Mutex<HashSet<PathBuf>>, pub opened: Mutex<Vec<Listing>>, pub source: std::sync::atomic::AtomicBool, targets: Mutex<HashMap<u64, PathBuf>>, written: Mutex<HashSet<PathBuf>>, next: Mutex<u64>, temps: Mutex<HashMap<u64, (fs::File, PathBuf)>> }

#[derive(Serialize, Clone)]
pub struct Entry { pub path: PathBuf, pub name: String, pub size: u64 }
#[derive(Serialize, Clone)]
pub struct Skip { name: String, reason: &'static str }
#[derive(Serialize, Clone, Default)]
pub struct Listing { pub files: Vec<Entry>, pub skipped: Vec<Skip> }

/// 폴더를 훑어 파일 목록을 만들고, 그 파일만 읽을 수 있게 등록한다. 폴더 안의 바로가기는 따라가지 않는다.
pub fn admit(access: &Access, paths: Vec<PathBuf>) -> Listing { admit_as(access, paths, false) }
/// source면 소스 폴더로 본다. 만들어 낸 폴더는 건너뛰고 .gitignore는 함께 읽는다.
pub fn admit_as(access: &Access, paths: Vec<PathBuf>, source: bool) -> Listing {
    let mut out = Listing::default();
    for p in paths {
        let Ok(real) = p.canonicalize() else { continue };
        let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        walk(&real, name, 0, source, &mut out);
    }
    let mut ok = access.readable.lock().unwrap();
    for f in &out.files { ok.insert(f.path.clone()); }
    out
}
fn walk(p: &Path, name: String, depth: usize, source: bool, out: &mut Listing) {
    let Ok(meta) = fs::symlink_metadata(p) else { return };
    if meta.file_type().is_symlink() { return; }
    if meta.is_dir() {
        if depth > 32 { return; }
        let Ok(dir) = fs::read_dir(p) else { out.skipped.push(Skip { name, reason: "permission" }); return };
        let mut items: Vec<_> = dir.flatten().map(|e| e.path()).collect();
        items.sort();
        for c in items {
            let Some(n) = c.file_name().map(|n| n.to_string_lossy().into_owned()) else { continue };
            if wanted(&n, c.is_dir(), source) { walk(&c, format!("{name}/{n}"), depth + 1, source, out); }
        }
    } else if meta.is_file() {
        if out.files.len() >= MAX_COUNT { if out.skipped.last().map(|s| s.reason) != Some("count") { out.skipped.push(Skip { name, reason: "count" }); } }
        else if meta.len() > MAX_FILE { out.skipped.push(Skip { name, reason: "size" }); }
        else { out.files.push(Entry { path: p.to_path_buf(), name, size: meta.len() }); }
    }
}
pub fn read(access: &Access, path: &Path) -> Result<Vec<u8>, String> {
    if !access.readable.lock().unwrap().contains(path) { return Err("not-allowed".into()); }
    let meta = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() > MAX_LOAD { return Err("not-allowed".into()); }
    fs::read(path).map_err(|e| e.to_string())
}
/// 큰 파일의 한 조각. 허락받은 파일만, 한 번에 64MB까지.
pub fn read_range(access: &Access, path: &Path, start: u64, end: u64) -> Result<Vec<u8>, String> {
    if !access.readable.lock().unwrap().contains(path) { return Err("not-allowed".into()); }
    let meta = fs::symlink_metadata(path).map_err(|e| e.to_string())?; if !meta.is_file() { return Err("not-allowed".into()); }
    let end = end.min(meta.len()); if start >= end { return Ok(vec![]); } if end - start > MAX_PART { return Err("range".into()); }
    let mut f = fs::File::open(path).map_err(|e| e.to_string())?; f.seek(SeekFrom::Start(start)).map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity((end - start) as usize); f.take(end - start).read_to_end(&mut out).map_err(|e| e.to_string())?; Ok(out)
}

/// 큰 결과를 쌓아 두는 임시 폴더. 앱마다 하나이고 끝날 때 지운다.
pub fn temp_dir() -> PathBuf { std::env::temp_dir().join(format!("jt-big-{}", std::process::id())) }
/// 갑자기 꺼진 앱이 남긴 임시 폴더를 지운다. 살아 있는 앱의 것은 건드리지 않는다.
pub fn sweep() {
    let Ok(d) = fs::read_dir(std::env::temp_dir()) else { return };
    for e in d.flatten() { let n = e.file_name().to_string_lossy().into_owned(); let Some(pid) = n.strip_prefix("jt-big-").and_then(|p| p.parse::<u32>().ok()) else { continue }; if pid == std::process::id() || !e.file_type().map(|t| t.is_dir()).unwrap_or(false) { continue; } let live = std::process::Command::new("/bin/ps").args(["-p", &pid.to_string()]).stdout(std::process::Stdio::null()).status().map(|s| s.success()).unwrap_or(true); if !live { let _ = fs::remove_dir_all(e.path()); } }
}
pub fn temp_open(access: &Access) -> Result<(u64, PathBuf), String> {
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt}; let d = temp_dir(); if !d.is_dir() { fs::DirBuilder::new().mode(0o700).create(&d).map_err(|e| e.to_string())?; }
    let mut n = access.next.lock().unwrap(); *n += 1; let p = d.canonicalize().map_err(|e| e.to_string())?.join(n.to_string());
    let f = fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&p).map_err(|e| e.to_string())?; access.temps.lock().unwrap().insert(*n, (f, p.clone())); Ok((*n, p))
}
pub fn temp_write(access: &Access, id: u64, b: &[u8]) -> Result<(), String> { let mut t = access.temps.lock().unwrap(); t.get_mut(&id).ok_or("not-allowed")?.0.write_all(b).map_err(|e| if e.kind() == std::io::ErrorKind::StorageFull { "disk-full".into() } else { e.to_string() }) }
pub fn temp_close(access: &Access, id: u64, keep: bool) -> Result<(), String> { let Some((f, p)) = access.temps.lock().unwrap().remove(&id) else { return Ok(()) }; drop(f); if keep { access.readable.lock().unwrap().insert(p); Ok(()) } else { fs::remove_file(p).map_err(|e| e.to_string()) } }

/// 상위 폴더나 절대 경로로 빠져나가는 이름을 거절한다.
pub fn safe_relative(name: &str) -> Option<PathBuf> {
    if name.is_empty() || name.len() > 1000 || name.contains(['\0', '\\', ':']) { return None; }
    let p = Path::new(name);
    p.components().all(|c| matches!(c, Component::Normal(_))).then(|| p.to_path_buf())
}
pub fn begin(access: &Access, dir: PathBuf) -> Result<u64, String> {
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let real = dir.canonicalize().map_err(|e| e.to_string())?;
    let mut n = access.next.lock().unwrap(); *n += 1;
    access.targets.lock().unwrap().insert(*n, real); Ok(*n)
}
pub fn end(access: &Access, id: u64) { access.targets.lock().unwrap().remove(&id); }
/// 있는 파일은 절대 덮어쓰지 않는다. 같은 이름이면 (2), (3)을 붙인다.
pub fn write(access: &Access, id: u64, name: &str, bytes: &[u8]) -> Result<PathBuf, String> { put(access, id, name, |f| f.write_all(bytes)) }
/// 디스크에 있는 큰 결과나 원본을 메모리에 올리지 않고 옮겨 적는다. 읽어도 되는 파일만 받는다.
pub fn write_ref(access: &Access, id: u64, name: &str, from: &Path) -> Result<PathBuf, String> {
    if !access.readable.lock().unwrap().contains(from) { return Err("not-allowed".into()); }
    let mut src = fs::File::open(from).map_err(|e| e.to_string())?; put(access, id, name, |f| std::io::copy(&mut src, f).map(|_| ()))
}
fn put(access: &Access, id: u64, name: &str, mut fill: impl FnMut(&mut fs::File) -> std::io::Result<()>) -> Result<PathBuf, String> {
    let root = access.targets.lock().unwrap().get(&id).cloned().ok_or("not-allowed")?;
    let target = root.join(safe_relative(name).ok_or("bad-name")?);
    let parent = target.parent().ok_or("bad-name")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    // 결과 폴더 안에 바깥을 가리키는 바로가기가 있으면 거기로는 쓰지 않는다.
    if !parent.canonicalize().map_err(|e| e.to_string())?.starts_with(&root) { return Err("bad-name".into()); }
    let stem = target.file_stem().ok_or("bad-name")?.to_string_lossy().into_owned();
    let ext = target.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    for i in 1..1000 {
        let p = if i == 1 { target.clone() } else { parent.join(format!("{stem} ({i}){ext}")) };
        match fs::OpenOptions::new().write(true).create_new(true).open(&p) {
            Ok(mut f) => { if let Err(e) = fill(&mut f) { drop(f); let _ = fs::remove_file(&p); return Err(e.to_string()); } access.written.lock().unwrap().insert(p.clone()); return Ok(p); }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("too-many".into())
}
/// 정해 둔 폴더에 쓰기 시작한다. 폴더가 없으면 만들지 않고 알린다.
pub fn begin_in(access: &Access, dir: &Path) -> Result<u64, String> { if !dir.is_dir() { return Err("no-folder".into()); } begin(access, dir.to_path_buf()) }
pub fn was_written(access: &Access, p: &Path) -> bool { access.written.lock().unwrap().contains(p) }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn 고르지_않은_파일은_읽지_못한다() {
        let d = tempfile::tempdir().unwrap(); let a = Access::default(); let root = d.path().canonicalize().unwrap();
        fs::write(root.join("a.txt"), b"a").unwrap(); fs::write(root.join("b.txt"), b"b").unwrap();
        let l = admit(&a, vec![root.join("a.txt")]); assert_eq!(l.files.len(), 1);
        assert_eq!(read(&a, &root.join("a.txt")).unwrap(), b"a"); assert!(read(&a, &root.join("b.txt")).is_err()); assert!(read(&a, Path::new("/etc/passwd")).is_err());
    }
    #[test]
    fn 폴더는_훑되_숨김과_바로가기는_뺀다() {
        let d = tempfile::tempdir().unwrap(); let a = Access::default(); let r = d.path().join("묶음"); fs::create_dir_all(r.join("안")).unwrap();
        fs::write(r.join("안/가.md"), b"1").unwrap(); fs::write(r.join(".DS_Store"), b"1").unwrap(); std::os::unix::fs::symlink("/etc/passwd", r.join("link.txt")).unwrap();
        let l = admit(&a, vec![r]); assert_eq!(l.files.len(), 1); assert!(l.files[0].name.starts_with("묶음/"));
    }
    #[test]
    fn 큰_파일은_나눠_읽고_임시_파일은_허락한_것만_옮긴다() {
        let d = tempfile::tempdir().unwrap(); let a = Access::default(); let p = d.path().canonicalize().unwrap().join("큰.bin"); fs::write(&p, b"0123456789").unwrap();
        assert!(read_range(&a, &p, 0, 4).is_err()); admit(&a, vec![p.clone()]); assert_eq!(read_range(&a, &p, 2, 5).unwrap(), b"234"); assert_eq!(read_range(&a, &p, 8, 99).unwrap(), b"89"); assert!(read_range(&a, &p, 9, 3).unwrap().is_empty());
        let (id, t) = temp_open(&a).unwrap(); temp_write(&a, id, b"ab").unwrap(); temp_write(&a, id, b"cd").unwrap(); let out = begin(&a, d.path().join("out")).unwrap(); assert!(write_ref(&a, out, "r.bin", &t).is_err()); temp_close(&a, id, true).unwrap();
        assert_eq!(fs::read(write_ref(&a, out, "r.bin", &t).unwrap()).unwrap(), b"abcd"); assert!(write_ref(&a, out, "r.bin", &t).unwrap().ends_with("r (2).bin")); assert!(write_ref(&a, out, "x", Path::new("/etc/hosts")).is_err()); assert!(temp_write(&a, id, b"x").is_err());
        let (id, t2) = temp_open(&a).unwrap(); temp_close(&a, id, false).unwrap(); assert!(!t2.exists()); let _ = fs::remove_file(t);
    }
    #[test]
    fn 소스_폴더는_만들어_낸_것을_빼고_규칙_파일은_읽는다() {
        let d = tempfile::tempdir().unwrap(); let a = Access::default(); let r = d.path().join("repo"); for x in ["src", "node_modules/x", ".git", ".github"] { fs::create_dir_all(r.join(x)).unwrap(); }
        for f in ["src/a.ts", "node_modules/x/i.js", ".git/config", ".github/w.yml", ".gitignore", ".env"] { fs::write(r.join(f), b"1").unwrap(); }
        let mut n: Vec<_> = admit_as(&a, vec![r], true).files.into_iter().map(|f| f.name).collect(); n.sort(); assert_eq!(n, ["repo/.github/w.yml", "repo/.gitignore", "repo/src/a.ts"]);
    }
    #[test]
    fn 덮어쓰지_않고_밖으로_나가지_않는다() {
        let d = tempfile::tempdir().unwrap(); let a = Access::default(); let id = begin(&a, d.path().join("out")).unwrap();
        let p = write(&a, id, "x/a.md", b"1").unwrap(); let q = write(&a, id, "x/a.md", b"2").unwrap(); assert!(q.ends_with("a (2).md")); assert_eq!(fs::read(p).unwrap(), b"1");
        for n in ["../a", "/etc/a", "a/../../b", "", "a\\b"] { assert!(write(&a, id, n, b"x").is_err(), "{n}"); }
        std::os::unix::fs::symlink(d.path(), d.path().join("out/link")).unwrap(); assert!(write(&a, id, "link/a.md", b"x").is_err());
        end(&a, id); assert!(write(&a, id, "b.md", b"x").is_err());
    }
}
