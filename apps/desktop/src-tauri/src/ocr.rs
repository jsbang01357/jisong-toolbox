//! macOS 글자 인식(Vision). 기기 안에서만 돌고 그림을 밖으로 보내지 않는다.
use serde::Serialize;
#[derive(Serialize)]
pub struct Text { pub text: String, pub confidence: f32, pub words: Vec<Word> }
/// 줄 하나와 자리. 왼쪽 위가 0이고 그림 크기에 대한 비율이다.
#[derive(Serialize)]
pub struct Word { pub text: String, pub x: f64, pub y: f64, pub w: f64, pub h: f64 }

#[cfg(target_os = "macos")]
pub fn recognize(image: &[u8], langs: &[String]) -> Result<Text, String> {
    use objc2::{rc::autoreleasepool, runtime::AnyObject, AnyThread};
    use objc2_foundation::{NSArray, NSData, NSDictionary, NSString};
    use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel};
    autoreleasepool(|_| {
        let data = NSData::with_bytes(image);
        let options: objc2::rc::Retained<NSDictionary<NSString, AnyObject>> = NSDictionary::new();
        let request = VNRecognizeTextRequest::new();
        let codes: Vec<_> = langs.iter().filter_map(|l| match l.as_str() { "kor" => Some("ko-KR"), "eng" => Some("en-US"), _ => None }).map(NSString::from_str).collect();
        request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate); request.setUsesLanguageCorrection(true);
        request.setRecognitionLanguages(&NSArray::from_retained_slice(&codes));
        let handler = VNImageRequestHandler::initWithData_options(VNImageRequestHandler::alloc(), &data, &options);
        let base: &VNRequest = &request;
        handler.performRequests_error(&NSArray::from_slice(&[base])).map_err(|e| e.localizedDescription().to_string())?;
        // (위쪽, 왼쪽, 높이, 글) — Vision의 좌표는 왼쪽 아래가 0이다.
        let mut items: Vec<(f64, f64, f64, String)> = vec![]; let mut words = vec![]; let mut sum = 0f32;
        if let Some(found) = request.results() { for o in found.iter() { if let Some(c) = o.topCandidates(1).firstObject() { let b = unsafe { o.boundingBox() }; sum += c.confidence(); let (y, t) = (1.0 - b.origin.y - b.size.height, c.string().to_string()); words.push(Word { text: t.clone(), x: b.origin.x, y, w: b.size.width, h: b.size.height }); items.push((y, b.origin.x, b.size.height, t)); } } }
        let n = items.len(); Ok(Text { text: lines(items), confidence: if n == 0 { 0.0 } else { sum / n as f32 * 100.0 }, words })
    })
}
#[cfg(not(target_os = "macos"))]
pub fn recognize(_: &[u8], _: &[String]) -> Result<Text, String> { Err("unavailable".into()) }

/// 높이가 겹치는 조각은 한 줄로 잇고, 줄 사이가 넓으면 문단을 나눈다.
fn lines(mut items: Vec<(f64, f64, f64, String)>) -> String {
    items.sort_by(|a, b| a.0.total_cmp(&b.0)); let mut rows: Vec<Vec<(f64, f64, f64, String)>> = vec![];
    for it in items { match rows.last_mut() { Some(r) if (it.0 - r[0].0).abs() < r[0].2.min(it.2) * 0.5 => r.push(it), _ => rows.push(vec![it]) } }
    let mut out = String::new(); let mut prev: Option<(f64, f64)> = None;
    for mut r in rows { r.sort_by(|a, b| a.1.total_cmp(&b.1)); let (top, h) = (r[0].0, r[0].2); if let Some((bottom, ph)) = prev { out.push('\n'); if top - bottom > ph.max(h) * 1.1 { out.push('\n'); } } out.push_str(&r.iter().map(|x| x.3.as_str()).collect::<Vec<_>>().join(" ")); prev = Some((top + h, h)); }
    out
}
#[cfg(test)]
mod tests { use super::*; #[test] fn 줄을_위에서_아래로_잇는다() { let i = |t: f64, l: f64, s: &str| (t, l, 0.02, s.to_string()); assert_eq!(lines(vec![i(0.5, 0.1, "셋"), i(0.101, 0.5, "둘"), i(0.1, 0.1, "하나"), i(0.13, 0.1, "다음")]), "하나 둘\n다음\n\n셋"); } }
