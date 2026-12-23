// @ts-nocheck CleanText에서 복사함. 직접 고치지 말고 npm run sync:cleantext를 쓴다.
const DEPT_NAMES = [
  "내분비대사내과",
  "진단검사의학과",
  "핵의학",
  "병리과",
  "수혈의학",
  "건강의학센터",
  "영상의학과",
  "심장혈관센터",
  "재활의학과",
  "호흡기센터",
  "이비인후-두경부외과",
  "이비인후-두경부센터",
  "소화기병센터",
  "내분비내과",
  "진단유전(감염질환)",
]

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function getAlphaLabel(index: number): string {
  let label = ""
  let q = index
  do {
    label = String.fromCharCode(65 + (q % 26)) + label
    q = Math.floor(q / 26) - 1
  } while (q >= 0)
  return label
}

export type RemovedCounts = {
  dates: number
  depts: number
  authors: number
  ids: number
  patientNames: number
  staffNames: number
  sensitive: number
}

export type ResultPayload = {
  clean_text: string
  removed: RemovedCounts
}

export function deidentifyText(text: string): ResultPayload {
  const removed: RemovedCounts = { 
    dates: 0, depts: 0, authors: 0, ids: 0, 
    patientNames: 0, staffNames: 0, sensitive: 0 
  }

  let output = text.replace(/\u3000/g, " ") // 전각 공백 정규화

  // --- 1. 날짜/시간 (정렬 및 라벨링 위해 먼저 처리) ---
  const dateRegex = /\b\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?\b/g
  const matchedDates = output.match(dateRegex) || []
  const uniqueDates = Array.from(new Set(matchedDates)).sort()
  
  const dayDict: Record<string, string[]> = {}
  uniqueDates.forEach(dateStr => {
    const day = dateStr.substring(0, 10)
    if (!dayDict[day]) dayDict[day] = []
    dayDict[day].push(dateStr)
  })

  const sortedDays = Object.keys(dayDict).sort()
  const dayToAlpha: Record<string, string> = {}
  sortedDays.forEach((day, i) => {
    dayToAlpha[day] = getAlphaLabel(i)
  })

  const dateMap: Record<string, string> = {}
  Object.entries(dayDict).forEach(([day, datesList]) => {
    const alpha = dayToAlpha[day]
    datesList.forEach((dateStr, idx) => {
      dateMap[dateStr] = `[DATE_${alpha}-${idx + 1}]`
    })
  })

  output = output.replace(dateRegex, (match) => { 
    removed.dates += 1
    return dateMap[match] || "[DATE]" 
  })

  // --- 2. 민감 정보 (전화번호, 주민등록번호) ---
  output = output.replace(/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g, () => {
    removed.sensitive += 1
    return "[SENSITIVE]"
  })
  output = output.replace(/\d{6}[-.\s]?[1-4]\d{6}/g, () => {
    removed.sensitive += 1
    return "[SENSITIVE]"
  })

  // --- 3. 성함 (의료진 및 직원) ---
  const staffPrefixRegex = /(?:판독의|검사자|보고자|전문의|작성자|의뢰의사|처방의|연구원|담당의|주치의)\s*[:：]?(?:\s+)?([가-힣]{2,4}(?:\s*\/[가-힣]{2,4})*)/g
  output = output.replace(staffPrefixRegex, (match, namesGroup) => {
    const names = namesGroup.split("/").map((n: string) => n.trim())
    removed.staffNames += names.length
    return match.replace(namesGroup, names.map(() => "[STAFF]").join("/"))
  })

  output = output.replace(/\b[A-Z]{2,4}\(([가-힣]{2,4})\)/g, (match, name) => {
    removed.staffNames += 1
    return match.replace(name, "[STAFF]")
  })

  output = output.replace(/(?:\(Pf\)|전문의|교수|의사|연구원|주치의)\s+([가-힣]{2,4})\b/g, (match, name) => {
    removed.staffNames += 1
    return match.replace(name, "[STAFF]")
  })

  output = output.replace(/서울의과학연구소\s+병리?전문의\s+([가-힣]{2,4})\b/g, (match, name) => {
    removed.staffNames += 1
    return match.replace(name, "[STAFF]")
  })

  // --- 4. 성함 (환자) ---
  const patientPrefixRegex = /(?:성명|환자명|PT\s*Name|Patient\s*Name)\s*[:：]\s*([가-힣]{2,4})/g
  output = output.replace(patientPrefixRegex, (match, name) => {
    removed.patientNames += 1
    return match.replace(name, "[PATIENT]")
  })

  output = output.replace(/([가-힣]{2,4})(?=\s*\([MF]\/\d{1,3}\))/g, () => {
    removed.patientNames += 1
    return "[PATIENT]"
  })

  output = output.replace(/HCC\(헬스케어센터\)\s{2,}([가-힣]{2,4})\b/g, (match, name) => {
    removed.patientNames += 1
    return match.replace(name, "[PATIENT]")
  })

  // --- 5. 기타 비식별화 ---
  output = output.replace(/\bIM[NI]\([^)]+\)/g, () => { 
    removed.staffNames += 1
    return "[STAFF]" 
  })

  const deptPattern = new RegExp(`\\[(?:${DEPT_NAMES.map(escapeRegExp).join("|")})\\]`, "g")
  output = output.replace(deptPattern, () => { removed.depts += 1; return "[DEPT]" })

  output = output.split(/\r?\n/).map((line) => {
    if (/(채혈:|접수:|보고:)/.test(line)) {
      return line.replace(/(?<![.\d~\-/])\b(\d{7,8})\b(?![.\d~\-/])/g, () => { removed.ids += 1; return "[ID]" })
    }
    return line
  }).join("\n")

  return { clean_text: output, removed }
}
