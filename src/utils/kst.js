// =========================================================
//  한국 시간(Asia/Seoul, KST) 기준 날짜 유틸
//  - PC·폰·브라우저의 시스템 시간대가 UTC 등이어도
//    '오늘'은 항상 한국 시간(KST) 기준 YYYY-MM-DD 로 계산합니다.
// =========================================================

export const KST_TIME_ZONE = 'Asia/Seoul'

function pad(value) {
  return String(value).padStart(2, '0')
}

// KST 기준 'YYYY-MM-DD'
export function getKstDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: KST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

// KST 기준 연/월/일/시/분 (숫자)
export function getKstDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: KST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)

  const map = {}

  parts.forEach((part) => {
    map[part.type] = part.value
  })

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
  }
}

// KST 기준 이번 달 1일을 달력 컴포넌트용 Date 로 반환
export function getKstMonthDate(date = new Date()) {
  const { year, month } = getKstDateParts(date)
  return new Date(year, month - 1, 1)
}

// 'YYYY-MM-DD' 에 일수를 더한 'YYYY-MM-DD' (시간대 영향 없음)
export function addDays(dateString, days) {
  const [year, month, day] = dateString.split('-').map(Number)
  const dt = new Date(Date.UTC(year, month - 1, day + days))

  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

// 'YYYY-MM-DD' 의 요일 (0=일 ... 6=토)
export function weekdayOf(dateString) {
  const [year, month, day] = dateString.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

// timestamptz 값을 KST 'YYYY.MM.DD HH:mm' 로 표시
export function formatKstDateTime(value) {
  if (!value) return '-'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10)

  const { year, month, day, hour, minute } = getKstDateParts(date)

  return `${year}.${pad(month)}.${pad(day)} ${pad(hour)}:${pad(minute)}`
}
