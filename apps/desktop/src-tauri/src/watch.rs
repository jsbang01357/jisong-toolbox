//! 폴더 지켜보기. 사용자가 창에서 고른 폴더의 맨 위 파일만 보고, 다 쓰인 파일을 한 번씩만 넘긴다. 원본은 옮기거나 지우지 않는다.
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

const MAX_RULES: usize = 20;
const MAX_TAKE: usize = 200;
/// 받는 중이거나 편집기가 잠깐 만든 파일
const PARTIAL: [&str; 8] = ["crdownload", "part", "partial", "download", "tmp", "temp", "swp", "icloud"];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Last { pub at: u64, pub count: u32, #[serde(skip_serializing_if = "Option::is_none")] pub error: Option<String> }
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Rule { pub id: String, pub flow: String, pub from: PathBuf, pub to: PathBuf, pub on: bool, pub existing: bool, #[serde(default, skip_serializing_if = "Option::is_none")] pub last: Option<Last> }
/// 크기와 고친 때. 둘 다 그대로여야 같은 파일로 본다.
type Mark = (u64, u128);
#[derive(Default)]
struct Inner { rules: Vec<Rule>, seen: HashMap<String, HashMap<String, Mark>>, before: HashMap<String, HashMap<String, Mark>>, busy: HashMap<String, HashMap<String, Mark>>, picked: HashSet<PathBuf>, dir: PathBuf, ready: bool }
#[derive(Default)]
pub struct Watch(Mutex<Inner>);

fn id_ok(s: &str) -> bool { !s.is_empty() && s.len() <= 80 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') }
fn inside(a: &Path, b: &Path) -> bool { a.starts_with(b) || b.starts_with(a) }
fn ignore(n: &str) -> bool { n.starts_with('.') || n.starts_with("~$") || n.rsplit_once('.').is_some_and(|(_, e)| PARTIAL.contains(&e.to_lowercase().as_str())) }
fn scan(dir: &Path) -> HashMap<String, Mark> {
    let Ok(d) = fs::read_dir(dir) else { return HashMap::new() };
    d.flatten().filter_map(|e| { let n = e.file_name().into_string().ok()?; if ignore(&n) { return None; } let m = fs::symlink_metadata(e.path()).ok()?; if !m.is_file() || m.len() == 0 { return None; } Some((n, (m.len(), m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis()))) }).collect()
}
/// 결과 폴더가 다른 규칙의 시작 폴더가 되는 것은 괜찮지만, 돌아서 처음으로 오면 끝나지 않는다.
fn loops(rules: &[Rule]) -> bool {
    fn go(i: usize, rules: &[Rule], path: &mut Vec<usize>) -> bool { if path.contains(&i) { return true; } path.push(i); let r = rules.iter().enumerate().any(|(j, n)| inside(&rules[i].to, &n.from) && go(j, rules, path)); path.pop(); r }
    (0..rules.len()).any(|i| go(i, rules, &mut vec![]))
}
impl Watch {
    pub fn open(&self, dir: PathBuf) { let mut s = self.0.lock().unwrap(); s.rules = fs::read(dir.join("watch.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default(); s.seen = fs::read(dir.join("watch-seen.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default(); s.dir = dir; }
    pub fn list(&self) -> Vec<Rule> { self.0.lock().unwrap().rules.clone() }
    pub fn pick(&self, p: &Path) -> Result<PathBuf, String> { let p = p.canonicalize().map_err(|e| e.to_string())?; self.0.lock().unwrap().picked.insert(p.clone()); Ok(p) }
    /// 창에서 고른 폴더나 이미 있던 규칙의 폴더만 받는다. 화면이 마음대로 경로를 넣지 못한다.
    pub fn put(&self, r: Rule) -> Result<(), String> {
        let mut s = self.0.lock().unwrap(); if !id_ok(&r.id) || !id_ok(&r.flow) { return Err("bad-rule".into()); }
        let old = s.rules.iter().find(|x| x.id == r.id).cloned(); for p in [&r.from, &r.to] { if !s.picked.contains(p) && !old.as_ref().is_some_and(|o| &o.from == p || &o.to == p) { return Err("not-allowed".into()); } if !p.is_dir() { return Err("no-folder".into()); } }
        if inside(&r.from, &r.to) { return Err("nested".into()); } let mut next: Vec<_> = s.rules.iter().filter(|x| x.id != r.id).cloned().collect(); if next.len() >= MAX_RULES { return Err("too-many".into()); }
        next.push(Rule { last: old.as_ref().and_then(|o| o.last.clone()), ..r.clone() }); if loops(&next.iter().filter(|x| x.on).cloned().collect::<Vec<_>>()) { return Err("loop".into()); }
        let turned = r.on && old.as_ref().is_none_or(|o| !o.on || o.from != r.from); if turned && !r.existing { let now = scan(&r.from); s.seen.entry(r.id.clone()).or_default().extend(now); }
        s.before.remove(&r.id); s.rules = next; save(&s)
    }
    pub fn remove(&self, id: &str) -> Result<(), String> { let mut s = self.0.lock().unwrap(); s.rules.retain(|r| r.id != id); s.seen.remove(id); s.before.remove(id); s.busy.remove(id); save(&s) }
    /// 화면이 받을 준비가 됐다. 새로 고침으로 끊긴 일은 다시 넘긴다.
    pub fn ready(&self) { let mut s = self.0.lock().unwrap(); s.ready = true; s.busy.clear(); s.before.clear(); }
    /// 두 번 이어서 크기와 시각이 같은 새 파일만 넘긴다. 앞에 넘긴 것이 끝나기 전에는 더 넘기지 않는다.
    pub fn poll(&self) -> Vec<(Rule, Vec<PathBuf>)> {
        let mut s = self.0.lock().unwrap(); if !s.ready { return vec![]; } let mut out = vec![];
        for r in s.rules.clone() { if !r.on || s.busy.contains_key(&r.id) { continue; }
            let now = scan(&r.from); let was = s.before.insert(r.id.clone(), now.clone()).unwrap_or_default(); let seen = s.seen.entry(r.id.clone()).or_default(); seen.retain(|k, _| now.contains_key(k) || !r.from.is_dir());
            let mut l: Vec<_> = now.into_iter().filter(|(k, m)| was.get(k) == Some(m) && seen.get(k) != Some(m)).collect(); if l.is_empty() { continue; } l.sort(); l.truncate(MAX_TAKE);
            let p = l.iter().map(|(k, _)| r.from.join(k)).collect(); s.busy.insert(r.id.clone(), l.into_iter().collect()); out.push((r, p)); }
        out
    }
    /// 끝난 뒤에야 처리한 것으로 적는다. 실패한 파일도 고치기 전까지는 다시 하지 않는다.
    pub fn done(&self, id: &str, count: u32, error: Option<String>, at: u64) -> Result<(), String> {
        let mut s = self.0.lock().unwrap(); if let Some(l) = s.busy.remove(id) { s.seen.entry(id.into()).or_default().extend(l); } if let Some(r) = s.rules.iter_mut().find(|r| r.id == id) { r.last = Some(Last { at, count, error: error.map(|e| e.chars().take(300).collect()) }); } save(&s)
    }
    pub fn target(&self, id: &str) -> Option<PathBuf> { self.0.lock().unwrap().rules.iter().find(|r| r.id == id).map(|r| r.to.clone()) }
}
fn save(s: &Inner) -> Result<(), String> { let w = |n: &str, b: Vec<u8>| { let t = s.dir.join(format!("{n}.new")); fs::create_dir_all(&s.dir).and_then(|_| fs::write(&t, b)).and_then(|_| fs::rename(&t, s.dir.join(n))).map_err(|e| e.to_string()) }; w("watch.json", serde_json::to_vec(&s.rules).unwrap())?; w("watch-seen.json", serde_json::to_vec(&s.seen).unwrap()) }

#[cfg(test)]
mod tests {
    use super::*;
    struct Fx { _d: tempfile::TempDir, w: Watch, a: PathBuf, b: PathBuf }
    fn fx() -> Fx { let d = tempfile::tempdir().unwrap(); let r = d.path().canonicalize().unwrap(); for x in ["a", "b", "c", "a/in"] { fs::create_dir_all(r.join(x)).unwrap(); } let w = Watch::default(); w.open(r.join("cfg")); for x in ["a", "b", "c", "a/in"] { w.pick(&r.join(x)).unwrap(); } w.ready(); Fx { a: r.join("a"), b: r.join("b"), _d: d, w } }
    fn rule(id: &str, from: &Path, to: &Path, existing: bool) -> Rule { Rule { id: id.into(), flow: "word-md-pdf".into(), from: from.into(), to: to.into(), on: true, existing, last: None } }
    fn names(v: &[(Rule, Vec<PathBuf>)]) -> Vec<String> { v.iter().flat_map(|(_, l)| l.iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned())).collect() }
    #[test]
    fn 다_쓰인_새_파일만_한_번_넘긴다() {
        let f = fx(); fs::write(f.a.join("옛.docx"), b"1").unwrap(); f.w.put(rule("r", &f.a, &f.b, false)).unwrap(); f.w.poll(); assert!(f.w.poll().is_empty(), "이미 있던 파일");
        fs::write(f.a.join("새.docx"), b"12").unwrap(); for n in [".숨김.docx", "~$새.docx", "받는중.docx.crdownload", "빈.docx"] { fs::write(f.a.join(n), if n == "빈.docx" { &b""[..] } else { b"1" }).unwrap(); } std::os::unix::fs::symlink("/etc/hosts", f.a.join("링크.docx")).unwrap();
        assert!(f.w.poll().is_empty(), "처음 본 파일은 기다린다"); fs::write(f.a.join("새.docx"), b"1234").unwrap(); assert!(f.w.poll().is_empty(), "커지는 중"); assert_eq!(names(&f.w.poll()), ["새.docx"]); assert!(f.w.poll().is_empty(), "하는 중"); f.w.done("r", 2, None, 1).unwrap(); f.w.poll(); assert!(f.w.poll().is_empty(), "끝난 파일");
        fs::write(f.a.join("새.docx"), "고친 내용").unwrap(); f.w.poll(); assert_eq!(names(&f.w.poll()), ["새.docx"]); assert_eq!(f.w.list()[0].last.as_ref().unwrap().count, 2);
    }
    #[test]
    fn 앱을_다시_켜도_끝난_것은_다시_하지_않고_끊긴_것은_다시_한다() {
        let f = fx(); f.w.put(rule("r", &f.a, &f.b, true)).unwrap(); fs::write(f.a.join("1.docx"), b"1").unwrap(); f.w.poll(); f.w.poll(); f.w.done("r", 1, None, 1).unwrap(); fs::write(f.a.join("2.docx"), b"1").unwrap(); f.w.poll(); assert_eq!(names(&f.w.poll()), ["2.docx"]);
        let w = Watch::default(); w.open(f.a.parent().unwrap().join("cfg")); assert!(w.poll().is_empty(), "준비 전"); w.ready(); w.poll(); assert_eq!(names(&w.poll()), ["2.docx"]);
    }
    #[test]
    fn 되풀이되는_폴더와_고르지_않은_폴더를_막는다() {
        let f = fx(); let c = f.a.parent().unwrap().join("c"); let e = |r| f.w.put(r).unwrap_err(); assert_eq!(e(rule("r", &f.a, &f.a, true)), "nested"); assert_eq!(e(rule("r", &f.a, &f.a.join("in"), true)), "nested"); assert_eq!(e(rule("r", &f.a.join("in"), &f.a, true)), "nested"); assert_eq!(e(rule("r", Path::new("/etc"), &f.b, true)), "not-allowed"); assert_eq!(e(rule("../r", &f.a, &f.b, true)), "bad-rule");
        f.w.put(rule("r1", &f.a, &f.b, true)).unwrap(); f.w.put(rule("r2", &f.b, &c, true)).unwrap(); assert_eq!(e(rule("r3", &c, &f.a, true)), "loop"); f.w.put(Rule { on: false, ..rule("r3", &c, &f.a, true) }).unwrap(); f.w.remove("r1").unwrap(); f.w.put(rule("r3", &c, &f.a, true)).unwrap();
    }
}
