mod bookframe;
mod files;
mod notify;
mod ocr;
mod pandoc;
mod service;
mod watch;

use files::{Access, Listing};
use watch::Watch;
use serde::Serialize;
use std::path::PathBuf;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;

type R<T> = Result<T, String>;
fn show(app: &AppHandle) { if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.show(); let _ = w.set_focus(); } }
/// 창이 아직 준비되지 않았을 수 있으므로 목록을 쌓아 두고, 화면이 take_opened로 가져간다.
fn offer(app: &AppHandle, paths: Vec<PathBuf>) { let a = app.state::<Access>(); let l = files::admit_as(&a, paths, a.source.load(std::sync::atomic::Ordering::Relaxed)); a.opened.lock().unwrap().push(l); let _ = app.emit("opened", ()); }
fn body<'a>(r: &'a Request<'_>) -> R<&'a [u8]> { match r.body() { InvokeBody::Raw(b) => Ok(b), _ => Err("body".into()) } }
fn header(r: &Request<'_>, k: &str) -> R<String> { let v = r.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("header")?; percent(v).ok_or("header".into()) }
fn percent(s: &str) -> Option<String> { let b = s.as_bytes(); let mut o = vec![]; let mut i = 0; while i < b.len() { if b[i] == b'%' { o.push(u8::from_str_radix(std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?, 16).ok()?); i += 3; } else { o.push(b[i]); i += 1; } } String::from_utf8(o).ok() }
async fn work<T: Send + 'static>(f: impl FnOnce() -> R<T> + Send + 'static) -> R<T> { tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())? }

#[derive(Serialize)]
struct Info { version: String, pandoc: Option<String>, selftest: Option<String>, arch: &'static str }
#[tauri::command]
async fn info(app: AppHandle) -> R<Info> { let version = app.package_info().version.to_string(); work(move || Ok(Info { version, pandoc: pandoc::version(), selftest: if cfg!(feature = "selftest") { std::env::var("JT_SELFTEST").ok() } else { None }, arch: std::env::consts::ARCH })).await }
#[tauri::command]
fn take_opened(access: State<'_, Access>) -> Vec<Listing> { std::mem::take(&mut *access.opened.lock().unwrap()) }
/// 지금 화면이 소스 폴더를 받는 도구인지. 끌어다 놓은 폴더를 훑는 방법이 달라진다.
#[tauri::command]
fn expect_source(access: State<'_, Access>, on: bool) { access.source.store(on, std::sync::atomic::Ordering::Relaxed) }
#[tauri::command]
async fn pick(app: AppHandle, folder: bool, source: Option<bool>) -> R<Option<Listing>> {
    let a = app.clone(); let got = work(move || Ok(if folder { a.dialog().file().blocking_pick_folders() } else { a.dialog().file().blocking_pick_files() })).await?;
    Ok(got.map(|l| { let p = l.into_iter().filter_map(|f| f.into_path().ok()).collect(); files::admit_as(&app.state::<Access>(), p, source.unwrap_or(false)) }))
}
#[tauri::command]
async fn read_file(app: AppHandle, path: PathBuf) -> R<Response> { work(move || files::read(&app.state::<Access>(), &path)).await.map(Response::new) }

#[tauri::command]
async fn read_range(app: AppHandle, path: PathBuf, start: u64, end: u64) -> R<Response> { work(move || files::read_range(&app.state::<Access>(), &path, start, end)).await.map(Response::new) }
#[derive(Serialize)]
struct Temp { id: u64, path: PathBuf }
#[tauri::command]
fn temp_open(access: State<'_, Access>) -> R<Temp> { files::temp_open(&access).map(|(id, path)| Temp { id, path }) }
#[tauri::command]
fn temp_write(access: State<'_, Access>, request: Request<'_>) -> R<()> { files::temp_write(&access, header(&request, "x-id")?.parse().map_err(|_| "header")?, body(&request)?) }
#[tauri::command]
fn temp_close(access: State<'_, Access>, id: u64, keep: bool) -> R<()> { files::temp_close(&access, id, keep) }
#[tauri::command]
async fn write_ref(app: AppHandle, id: u64, name: String, path: PathBuf) -> R<PathBuf> { work(move || files::write_ref(&app.state::<Access>(), id, &name, &path)).await }

fn book_file(app: &AppHandle) -> R<PathBuf> { Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("bookframe")) }
#[tauri::command]
fn bookframe_get(app: AppHandle) -> R<Option<PathBuf>> { Ok(bookframe::load(&book_file(&app)?)) }
#[tauri::command]
async fn bookframe_choose(app: AppHandle) -> R<Option<PathBuf>> { let a = app.clone(); let Some(p) = work(move || Ok(a.dialog().file().blocking_pick_file())).await?.and_then(|f| f.into_path().ok()) else { return Ok(None) }; if !bookframe::valid(&p) { return Err("not-bookframe".into()); } let f = book_file(&app)?; std::fs::create_dir_all(f.parent().unwrap()).and_then(|_| std::fs::write(&f, p.to_string_lossy().as_bytes())).map_err(|e| e.to_string())?; Ok(Some(p)) }
#[tauri::command]
fn bookframe_forget(app: AppHandle) -> R<()> { let _ = std::fs::remove_file(book_file(&app)?); Ok(()) }
#[tauri::command]
async fn bookframe_build(app: AppHandle, request: Request<'_>) -> R<Response> { let b = body(&request)?.to_vec(); let bin = bookframe::load(&book_file(&app)?).ok_or("no-bookframe")?; work(move || bookframe::build(&bin, &b)).await.map(Response::new) }

#[derive(Serialize, Clone)]
struct Take { rule: watch::Rule, files: Listing }
#[tauri::command]
fn watch_list(w: State<'_, Watch>) -> Vec<watch::Rule> { w.list() }
#[tauri::command]
async fn watch_pick(app: AppHandle) -> R<Option<PathBuf>> { let a = app.clone(); match work(move || Ok(a.dialog().file().blocking_pick_folder())).await?.and_then(|f| f.into_path().ok()) { Some(p) => app.state::<Watch>().pick(&p).map(Some), None => Ok(None) } }
#[tauri::command]
fn watch_put(w: State<'_, Watch>, rule: watch::Rule) -> R<()> { w.put(rule) }
#[tauri::command]
fn watch_remove(w: State<'_, Watch>, id: String) -> R<()> { w.remove(&id) }
#[tauri::command]
fn watch_ready(w: State<'_, Watch>) { w.ready() }
#[tauri::command]
fn watch_save(w: State<'_, Watch>, access: State<'_, Access>, id: String) -> R<u64> { files::begin_in(&access, &w.target(&id).ok_or("no-rule")?) }
#[tauri::command]
fn watch_done(w: State<'_, Watch>, id: String, count: u32, error: Option<String>, at: u64) -> R<()> { w.done(&id, count, error, at) }
#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) { if !app.get_webview_window("main").and_then(|w| w.is_focused().ok()).unwrap_or(false) { notify::show(&title, &body); } }
/// 메뉴 막대 그림 옆에 돌고 있거나 기다리는 일의 수를 보인다.
#[tauri::command]
fn badge(app: AppHandle, running: u32, waiting: u32) { if let Some(t) = app.tray_by_id("main") { let n = running + waiting; let _ = t.set_title(if n > 0 { Some(n.to_string()) } else { None }); } }

fn dir_file(app: &AppHandle) -> R<PathBuf> { Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("output-dir")) }
fn default_dir(app: &AppHandle) -> R<PathBuf> { Ok(app.path().download_dir().map_err(|e| e.to_string())?.join("Jisong Toolbox")) }
fn current_dir(app: &AppHandle) -> R<PathBuf> {
    #[cfg(feature = "selftest")]
    if let Ok(d) = std::env::var("JT_SELFTEST_OUT") { return Ok(d.into()); }
    match std::fs::read_to_string(dir_file(app)?) { Ok(s) if PathBuf::from(&s).is_absolute() => Ok(PathBuf::from(s)), _ => default_dir(app) }
}
#[tauri::command]
fn output_dir(app: AppHandle) -> R<PathBuf> { current_dir(&app) }
#[tauri::command]
async fn choose_dir(app: AppHandle) -> R<Option<PathBuf>> {
    let a = app.clone(); let Some(p) = work(move || Ok(a.dialog().file().blocking_pick_folder())).await?.and_then(|f| f.into_path().ok()) else { return Ok(None) };
    let f = dir_file(&app)?; std::fs::create_dir_all(f.parent().unwrap()).and_then(|_| std::fs::write(&f, p.to_string_lossy().as_bytes())).map_err(|e| e.to_string())?; Ok(Some(p))
}
#[tauri::command]
fn reset_dir(app: AppHandle) -> R<PathBuf> { let _ = std::fs::remove_file(dir_file(&app)?); default_dir(&app) }

#[derive(Serialize)]
struct Target { id: u64, dir: PathBuf }
/// 저장할 폴더를 정한다. 화면은 폴더 경로를 넘길 수 없고, 설정한 폴더나 창에서 고른 폴더만 쓴다.
#[tauri::command]
async fn begin_save(app: AppHandle, ask: bool) -> R<Option<Target>> {
    let dir = if ask { let a = app.clone(); let start = current_dir(&app)?; match work(move || { let mut d = a.dialog().file(); if start.is_dir() { d = d.set_directory(start); } Ok(d.blocking_pick_folder()) }).await?.and_then(|f| f.into_path().ok()) { Some(p) => p, None => return Ok(None) } } else { current_dir(&app)? };
    let id = files::begin(&app.state::<Access>(), dir.clone())?; Ok(Some(Target { id, dir }))
}
#[tauri::command]
fn write_file(access: State<'_, Access>, request: Request<'_>) -> R<PathBuf> { let id = header(&request, "x-target")?.parse().map_err(|_| "header")?; files::write(&access, id, &header(&request, "x-name")?, body(&request)?) }
#[tauri::command]
fn end_save(access: State<'_, Access>, id: u64) { files::end(&access, id) }
#[tauri::command]
fn reveal(access: State<'_, Access>, path: PathBuf) -> R<()> { if !files::was_written(&access, &path) { return Err("not-allowed".into()); } std::process::Command::new("/usr/bin/open").arg("-R").arg(path).status().map(|_| ()).map_err(|e| e.to_string()) }
#[tauri::command]
fn open_url(url: String) -> R<()> { if !url.starts_with("https://") || url.contains(char::is_whitespace) { return Err("not-allowed".into()); } std::process::Command::new("/usr/bin/open").arg(url).status().map(|_| ()).map_err(|e| e.to_string()) }

#[tauri::command]
async fn pandoc_convert(request: Request<'_>) -> R<Response> { let b = body(&request)?.to_vec(); work(move || pandoc::convert(&b)).await.map(Response::new) }
#[tauri::command]
async fn vision_ocr(request: Request<'_>) -> R<ocr::Text> { let b = body(&request)?.to_vec(); let l: Vec<String> = header(&request, "x-langs")?.split(',').map(String::from).collect(); work(move || ocr::recognize(&b, &l)).await }
#[tauri::command]
fn quick_action(app: AppHandle, on: Option<bool>) -> R<bool> { let h = app.path().home_dir().map_err(|e| e.to_string())?; if let Some(on) = on { service::set(h.clone(), on)?; } Ok(service::installed(h)) }
/// 점검용 빌드가 결과를 남기고 끝내는 통로. 보통 빌드에는 들어가지 않는다.
#[tauri::command]
fn selftest_input(app: AppHandle) -> R<Listing> { #[cfg(feature = "selftest")] { let d = std::env::var("JT_SELFTEST").map_err(|e| e.to_string())?; return Ok(files::admit(&app.state::<Access>(), vec![d.into()])); } #[cfg(not(feature = "selftest"))] { let _ = app; Err("unavailable".into()) } }
/// 폴더 창과 파일 창을 누를 수 없는 점검에서만, 점검 폴더와 진짜 BookFrame을 고른 것으로 친다.
#[tauri::command]
fn selftest_setup(app: AppHandle) -> R<Vec<PathBuf>> { #[cfg(feature = "selftest")] { let d = PathBuf::from(std::env::var("JT_SELFTEST_OUT").map_err(|e| e.to_string())?); let w = app.state::<Watch>(); let mut o = vec![]; for n in ["watch-in", "watch-out"] { std::fs::create_dir_all(d.join(n)).map_err(|e| e.to_string())?; o.push(w.pick(&d.join(n))?); } if let Ok(b) = std::env::var("JT_SELFTEST_BOOK") { let f = book_file(&app)?; std::fs::create_dir_all(f.parent().unwrap()).and_then(|_| std::fs::write(f, b)).map_err(|e| e.to_string())?; } return Ok(o); } #[cfg(not(feature = "selftest"))] { let _ = app; Err("unavailable".into()) } }
#[tauri::command]
fn selftest_report(app: AppHandle, text: String, done: bool) { #[cfg(feature = "selftest")] { println!("{text}"); if done { app.exit(0); } } #[cfg(not(feature = "selftest"))] { let _ = (app, text, done); } }

fn menu(app: &AppHandle, ko: bool) -> tauri::Result<Menu<tauri::Wry>> {
    let t = |k: &'static str, e: &'static str| if ko { k } else { e }; let name = t("지송 툴박스", "Jisong Toolbox");
    let item = |id: &str, l: &str, key: Option<&str>| MenuItem::with_id(app, id, l, true, key);
    let app_menu = Submenu::with_items(app, name, true, &[&PredefinedMenuItem::about(app, None, Some(AboutMetadata { name: Some(name.into()), ..Default::default() }))?, &PredefinedMenuItem::separator(app)?, &item("settings", t("설정…", "Settings…"), Some("Cmd+,"))?, &PredefinedMenuItem::separator(app)?, &PredefinedMenuItem::hide(app, None)?, &PredefinedMenuItem::hide_others(app, None)?, &PredefinedMenuItem::show_all(app, None)?, &PredefinedMenuItem::separator(app)?, &PredefinedMenuItem::quit(app, None)?])?;
    let file = Submenu::with_items(app, t("파일", "File"), true, &[&item("open", t("열기…", "Open…"), Some("Cmd+O"))?, &item("w", t("자동화 Studio", "Automation Studio"), None)?, &item("queue", t("작업 큐", "Job queue"), None)?, &item("history", t("작업 기록", "Job history"), None)?, &PredefinedMenuItem::separator(app)?, &PredefinedMenuItem::close_window(app, None)?])?;
    let edit = Submenu::with_items(app, t("편집", "Edit"), true, &[&PredefinedMenuItem::undo(app, None)?, &PredefinedMenuItem::redo(app, None)?, &PredefinedMenuItem::separator(app)?, &PredefinedMenuItem::cut(app, None)?, &PredefinedMenuItem::copy(app, None)?, &PredefinedMenuItem::paste(app, None)?, &PredefinedMenuItem::select_all(app, None)?, &PredefinedMenuItem::separator(app)?, &item("find", t("도구 찾기", "Find a tool"), Some("Cmd+K"))?])?;
    let window = Submenu::with_items(app, t("윈도우", "Window"), true, &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::maximize(app, None)?, &PredefinedMenuItem::fullscreen(app, None)?])?;
    Menu::with_items(app, &[&app_menu, &file, &edit, &window])
}
fn tray(app: &AppHandle, ko: bool) -> tauri::Result<()> {
    let t = |k: &'static str, e: &'static str| if ko { k } else { e };
    let m = Menu::with_items(app, &[&MenuItem::with_id(app, "tray-show", t("툴박스 열기", "Open Toolbox"), true, None::<&str>)?, &MenuItem::with_id(app, "tray-open", t("파일 변환…", "Convert files…"), true, None::<&str>)?, &MenuItem::with_id(app, "tray-queue", t("작업 큐", "Job queue"), true, None::<&str>)?, &MenuItem::with_id(app, "tray-w", t("워크플로우", "Workflows"), true, None::<&str>)?, &PredefinedMenuItem::separator(app)?, &PredefinedMenuItem::quit(app, Some(t("끝내기", "Quit")))?])?;
    tauri::tray::TrayIconBuilder::with_id("main").icon_templated(tauri::include_image!("icons/tray.png")).tooltip(t("지송 툴박스", "Jisong Toolbox")).menu(&m).show_menu_on_left_click(true).build(app)?; Ok(())
}

pub fn run() {
    let app = tauri::Builder::default().plugin(tauri_plugin_dialog::init()).manage(Access::default()).manage(Watch::default())
        .invoke_handler(tauri::generate_handler![info, take_opened, expect_source, pick, read_file, read_range, temp_open, temp_write, temp_close, write_ref, bookframe_get, bookframe_choose, bookframe_forget, bookframe_build, watch_list, watch_pick, watch_put, watch_remove, watch_ready, watch_save, watch_done, notify, badge, output_dir, choose_dir, reset_dir, begin_save, write_file, end_save, reveal, open_url, pandoc_convert, vision_ocr, quick_action, selftest_input, selftest_setup, selftest_report])
        .setup(|app| { let ko = std::process::Command::new("/usr/bin/defaults").args(["read", "-g", "AppleLanguages"]).output().map(|o| String::from_utf8_lossy(&o.stdout).lines().nth(1).unwrap_or("").contains("ko")).unwrap_or(true); let h = app.handle(); app.set_menu(menu(h, ko)?)?; tray(h, ko)?; files::sweep(); app.state::<Watch>().open(app.path().app_config_dir()?); let a = h.clone(); std::thread::spawn(move || loop { std::thread::sleep(std::time::Duration::from_secs(3)); for (rule, l) in a.state::<Watch>().poll() { let files = files::admit(&a.state::<Access>(), l); let _ = a.emit("watch", Take { rule, files }); } }); Ok(()) })
        .on_menu_event(|app, e| { let id = e.id().as_ref(); show(app); match id { "tray-show" => {} "tray-open" => { let a = app.clone(); tauri::async_runtime::spawn_blocking(move || { if let Some(l) = a.dialog().file().blocking_pick_files() { offer(&a, l.into_iter().filter_map(|f| f.into_path().ok()).collect()); } }); } _ => { let _ = app.emit("menu", id.trim_start_matches("tray-")); } } })
        .on_window_event(|w, e| match e {
            WindowEvent::DragDrop(d) => match d { DragDropEvent::Enter { .. } => { let _ = w.emit("drag", true); } DragDropEvent::Drop { paths, .. } => { let _ = w.emit("drag", false); let (a, p) = (w.app_handle().clone(), paths.clone()); tauri::async_runtime::spawn_blocking(move || offer(&a, p)); } DragDropEvent::Leave => { let _ = w.emit("drag", false); } _ => {} },
            WindowEvent::CloseRequested { api, .. } => { api.prevent_close(); let _ = w.hide(); }
            _ => {}
        })
        .build(tauri::generate_context!()).expect("앱을 시작하지 못했습니다");
    app.run(|app, e| match e {
        RunEvent::Opened { urls } => { show(app); offer(app, urls.into_iter().filter_map(|u| u.to_file_path().ok()).collect()); }
        RunEvent::Exit => { let _ = std::fs::remove_dir_all(files::temp_dir()); }
        RunEvent::Reopen { .. } => show(app),
        _ => {}
    });
}
