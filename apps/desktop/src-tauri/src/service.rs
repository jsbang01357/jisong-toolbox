//! Finder 빠른 동작. 고른 파일을 이 앱으로 여는 Automator 묶음을 ~/Library/Services에 넣고 뺀다.
use std::{fs, path::PathBuf};
const NAME: &str = "지송 툴박스로 열기.workflow";
fn place(home: PathBuf) -> PathBuf { home.join("Library/Services").join(NAME) }
pub fn installed(home: PathBuf) -> bool { place(home).join("Contents/document.wflow").is_file() }
pub fn set(home: PathBuf, on: bool) -> Result<(), String> {
    let dir = place(home); let c = dir.join("Contents"); let e = |x: std::io::Error| x.to_string();
    if on { fs::create_dir_all(&c).map_err(e)?; fs::write(c.join("Info.plist"), include_str!("../service/Info.plist")).map_err(e)?; fs::write(c.join("document.wflow"), include_str!("../service/document.wflow")).map_err(e)?; }
    else if dir.exists() { for f in ["Contents/Info.plist", "Contents/document.wflow"] { let _ = fs::remove_file(dir.join(f)); } let _ = fs::remove_dir(c); let _ = fs::remove_dir(&dir); }
    let _ = std::process::Command::new("/System/Library/CoreServices/pbs").arg("-update").status(); Ok(())
}
#[cfg(test)]
mod tests { use super::*; #[test] fn 넣고_뺀다() { let d = tempfile::tempdir().unwrap(); let h = d.path().to_path_buf(); set(h.clone(), true).unwrap(); assert!(installed(h.clone())); set(h.clone(), false).unwrap(); assert!(!installed(h.clone())); assert!(!place(h).exists()); } }
