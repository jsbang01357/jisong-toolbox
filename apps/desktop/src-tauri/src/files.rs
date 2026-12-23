//! 파일 접근. 사용자가 창에 놓거나 열기 창에서 고른 경로만 읽고, 정한 결과 폴더에만 쓴다.
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

const MAX_FILE: u64 = 1 << 30;
const MAX_COUNT: usize = 5000;

#[derive(Default)]
pub struct Access { pub readable: Mutex<HashSet<PathBuf>>, pub opened: Mutex<Vec<Listing>>, targets: Mutex<HashMap<u64, PathBuf>>, written: Mutex<HashSet<PathBuf>>, next: Mutex<u64> }

#[derive(Serialize, Clone)]
pub struct Entry { path: PathBuf, name: String, size: u64 }
#[derive(Serialize, Clone)]
pub struct Skip { name: String, reason: &'static str }
#[derive(Serialize, Clone, Default)]
pub struct Listing { files: Vec<Entry>, skipped: Vec<Skip> }

/// 폴더를 훑어 파일 목록을 만들고, 그 파일만 읽을 수 있게 등록한다. 폴더 안의 바로가기는 따라가지 않는다.
pub fn admit(access: &Access, paths: Vec<PathBuf>) -> Listing {
    let mut out = Listing::default();
    for p in paths {
        let Ok(real) = p.canonicalize() else { continue };
        let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        walk(&real, name, 0, &mut out);
    }
    let mut ok = access.readable.lock().unwrap();
    for f in &out.files { ok.insert(f.path.clone()); }
    out
}
fn walk(p: &Path, name: String, depth: usize, out: &mut Listing) {
    let Ok(meta) = fs::symlink_metadata(p) else { return };
    if meta.file_type().is_symlink() { return; }
    if meta.is_dir() {
        if depth > 32 { return; }
        let Ok(dir) = fs::read_dir(p) else { out.skipped.push(Skip { name, reason: "permission" }); return };
        let mut items: Vec<_> = dir.flatten().map(|e| e.path()).collect();
        items.sort();
        for c in items {
            let Some(n) = c.file_name().map(|n| n.to_string_lossy().into_owned()) else { continue };
            if !n.starts_with('.') { walk(&c, format!("{name}/{n}"), depth + 1, out); }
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
    if !meta.is_file() || meta.len() > MAX_FILE { return Err("not-allowed".into()); }
    fs::read(path).map_err(|e| e.to_string())
}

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
pub fn write(access: &Access, id: u64, name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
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
            Ok(mut f) => { if let Err(e) = f.write_all(bytes) { drop(f); let _ = fs::remove_file(&p); return Err(e.to_string()); } access.written.lock().unwrap().insert(p.clone()); return Ok(p); }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("too-many".into())
}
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
    fn 덮어쓰지_않고_밖으로_나가지_않는다() {
        let d = tempfile::tempdir().unwrap(); let a = Access::default(); let id = begin(&a, d.path().join("out")).unwrap();
        let p = write(&a, id, "x/a.md", b"1").unwrap(); let q = write(&a, id, "x/a.md", b"2").unwrap(); assert!(q.ends_with("a (2).md")); assert_eq!(fs::read(p).unwrap(), b"1");
        for n in ["../a", "/etc/a", "a/../../b", "", "a\\b"] { assert!(write(&a, id, n, b"x").is_err(), "{n}"); }
        std::os::unix::fs::symlink(d.path(), d.path().join("out/link")).unwrap(); assert!(write(&a, id, "link/a.md", b"x").is_err());
        end(&a, id); assert!(write(&a, id, "b.md", b"x").is_err());
    }
}
