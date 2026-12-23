//! 끝난 일을 알린다. 처음 쓸 때 macOS가 허락을 묻고, 거절하면 조용히 넘어간다.
#[cfg(target_os = "macos")]
pub fn show(title: &str, body: &str) {
    use block2::RcBlock; use objc2::runtime::Bool; use objc2_foundation::{NSBundle, NSError, NSString}; use objc2_user_notifications::{UNAuthorizationOptions, UNMutableNotificationContent, UNNotificationRequest, UNUserNotificationCenter};
    if NSBundle::mainBundle().bundleIdentifier().is_none() { return; } // .app 밖에서는 알림을 쓸 수 없고 부르면 멈춘다
    let (title, body): (String, String) = (title.chars().take(100).collect(), body.chars().take(200).collect());
    UNUserNotificationCenter::currentNotificationCenter().requestAuthorizationWithOptions_completionHandler(UNAuthorizationOptions::Alert, &RcBlock::new(move |ok: Bool, _: *mut NSError| {
        if !ok.as_bool() { return; } let c = UNMutableNotificationContent::new(); c.setTitle(&NSString::from_str(&title)); c.setBody(&NSString::from_str(&body));
        let id = format!("jt-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)); let r = UNNotificationRequest::requestWithIdentifier_content_trigger(&NSString::from_str(&id), &c, None); UNUserNotificationCenter::currentNotificationCenter().addNotificationRequest_withCompletionHandler(&r, None);
    }));
}
#[cfg(not(target_os = "macos"))]
pub fn show(_: &str, _: &str) {}
