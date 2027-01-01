// ============================================================================
//  풀장별 운영 시간표 — 수강생 '일반 강습 신청' 폼에 쓰입니다.
// ============================================================================
//  · 풀장(또는 weekday/weekend 블록)마다 mode 가 있습니다.
//      - mode: 'sessions' → 부제 풀장. 부(세션) 목록을 드롭다운 옵션으로 보여줍니다.
//          예: 시흥 파라다이브 `1부 08:00~11:00` ~ `5부 20:00~23:00` · 일산 `1부 10:00~13:00` · `2부 14:00~17:00`
//      - mode: 'open'     → 상시 풀장. 운영시간 안의 시작 시간을 드롭다운 옵션으로 보여줍니다.
//          예: 오산 `07:00~10:00` ~ `20:00~23:00` · 성남 평일 `06:00~09:00` ~ `19:00~22:00` · 가평 `09:00~12:00` ~
//          부제·상시 모두 같은 <select> 드롭다운이고, 마감된 항목은 `· 마감` disabled 로 표시합니다.
//          openStart ~ (openEnd - durationHours) 까지 stepMinutes 간격으로 시작 시간을 만들고,
//          기존 수업과 [시작, 시작+수업시간) 이 겹치는 시작 시간은 마감(disabled) 처리합니다.
//  · 여기 값만 고치면 수강생 화면의 시간대 드롭다운 · 마감 표시 · 하단 요약이 한 번에 바뀝니다.
//  · 날짜(평일 / 주말·공휴일)에 따라 시간표가 달라지는 풀장은
//    { weekday: { ... }, weekend: { ... } } 로 나눠 적습니다. (mode 도 블록마다 다를 수 있음)
//    → getPoolSchedule(poolKey, dateStr) 이 날짜를 보고 알맞은 쪽을 자동으로 돌려줍니다.
//    → 평일·주말이 같은 풀장은 예전처럼 { mode, note, ... } 만 적으면 됩니다.
//  · sessions: { name: '부 이름', start: 'HH:MM', end: 'HH:MM' } 목록 (mode: 'sessions')
//      - end 는 **키 반납 기준 시각**입니다. 실제 출수는 끝시간 30분 전이에요.
//        (예: 3부 14:00~17:00 → 실제 출수 16:30 · 키 반납 17:00)
//      - 3시간 미만의 짧은 부는 넣지 않습니다. (일반 수업은 기본 3시간 기준)
//  · openStart / openEnd / stepMinutes / durationHours (mode: 'open')
//      - 시작 시간 옵션: openStart 부터 (openEnd - durationHours) 까지 stepMinutes 간격
//        (예: 오산 07:00~23:00 · 3시간 → 07:00 ~ 20:00)
//      - 종료(키 반납) 시각 = 시작 + durationHours, 실제 출수 = 종료 30분 전
//  · note: 시간표 아래 작은 안내 문구 (딱 1줄, 없으면 빈 문자열)
//      - 평일/주말이 갈리는 풀장은 '평일 기준' / '주말·공휴일 기준' 을 앞에 붙입니다.
//  · extraEntryNote: 키 반납 안내 1줄 뒤에 덧붙이는 짧은 문구
//      (용인 — 빠른입장·늦은입장은 카톡으로 문의받아요 → '빠입/늦입은 카톡 문의')
//  · label: 화면에 보여줄 풀장 풀네임 ('지역명 + 풀장명'. 예: '시흥 파라다이브')
//    풀장 드롭다운은 값(value)으로 DB 호환 키('시흥' 등)를 쓰고, 화면 라벨만 이 풀네임을 씁니다.
//    poolLocationLabel(poolKey) 로 드롭다운 라벨을 가져옵니다.
//  · POOL_SCHEDULES 에 없는 풀장(기타 직접입력 등)은
//    DEFAULT_POOL_SCHEDULE(상시 · 06:00~23:00 · 매 정각 3시간 구간)을 씁니다.
// ============================================================================

import { weekdayOf } from './kst'

// 모든 풀장 공통: 기재된 종료 시간은 키 반납 기준 → 실제 출수는 30분 전
export const EXIT_BEFORE_END_MINUTES = 30

// 풀장 시간표 방식
//   · sessions: 운영 부(세션) — 드롭다운 옵션 `1부 08:00~11:00`
//   · open    : 운영시간 안의 시작 시간 — 드롭다운 옵션 `08:00~11:00`
export const POOL_MODE_SESSIONS = 'sessions'
export const POOL_MODE_OPEN = 'open'

// 상시(open) 풀장 기본값 — 일반 수업은 기본 3시간 기준 · 시작 시간은 매 정각
export const DEFAULT_LESSON_DURATION_HOURS = 3
export const DEFAULT_OPEN_STEP_MINUTES = 60

// 부 안내 영역에 딱 1줄로 보여주는 공통 안내
export const KEY_RETURN_NOTE = '※ 종료는 키 반납 기준(출수 30분 전)'

// ============================================================================
//  2027년 대한민국 법정 공휴일 (대체공휴일 포함)
//  출처: 우주항공청 「2027년 월력요항」(2026-06-29) · 관공서의 공휴일에 관한 규정
//    - 2026년부터 노동절(5/1) · 제헌절(7/17)이 공휴일로 지정됐습니다.
//    - 토·일요일은 이 목록에 없어도 isHolidayOrWeekend() 에서 주말로 판정합니다.
//    - 정부가 임시공휴일을 정하면 여기에 한 줄 추가하세요. (예: '2027-06-03': '임시공휴일')
// ============================================================================
export const HOLIDAYS_2027 = {
  '2027-01-01': '신정',
  '2027-02-06': '설날 연휴',
  '2027-02-07': '설날',
  '2027-02-08': '설날 연휴',
  '2027-02-09': '대체공휴일(설날)',
  '2027-03-01': '삼일절',
  '2027-05-01': '노동절',
  '2027-05-03': '대체공휴일(노동절)',
  '2027-05-05': '어린이날',
  '2027-05-13': '부처님오신날',
  '2027-06-06': '현충일',
  '2027-07-17': '제헌절',
  '2027-07-19': '대체공휴일(제헌절)',
  '2027-08-15': '광복절',
  '2027-08-16': '대체공휴일(광복절)',
  '2027-09-14': '추석 연휴',
  '2027-09-15': '추석',
  '2027-09-16': '추석 연휴',
  '2027-10-03': '개천절',
  '2027-10-04': '대체공휴일(개천절)',
  '2027-10-09': '한글날',
  '2027-10-11': '대체공휴일(한글날)',
  '2027-12-25': '성탄절',
  '2027-12-27': '대체공휴일(성탄절)',
}

// 토·일요일이거나 2027년 법정 공휴일이면 true (주말·공휴일 시간표를 쓰는 날)
export function isHolidayOrWeekend(dateStr) {
  if (!dateStr) return false

  const date = String(dateStr).slice(0, 10)

  if (HOLIDAYS_2027[date]) return true

  const weekday = weekdayOf(date)

  return Number.isNaN(weekday) ? false : weekday === 0 || weekday === 6
}

export const POOL_SCHEDULES = {
  // 시흥 파라다이브 — 2027-01-04(월) 개편
  //   평일만 1·2·3부 시간이 바뀌고(16:00~16:50 정비 신설) 주말·공휴일은 기존 그대로
  시흥: {
    label: '시흥 파라다이브',
    weekday: {
      mode: 'sessions',
      note: '평일 기준 · 16:00~16:50 정비 시간',
      sessions: [
        { name: '1부', start: '08:00', end: '11:00' },
        { name: '2부', start: '10:00', end: '13:00' },
        { name: '3부', start: '13:00', end: '16:00' },
        { name: '4부', start: '17:00', end: '20:00' },
        { name: '5부', start: '20:00', end: '23:00' },
      ],
    },
    weekend: {
      mode: 'sessions',
      note: '주말·공휴일 기준',
      sessions: [
        { name: '1부', start: '08:00', end: '11:00' },
        { name: '2부', start: '11:00', end: '14:00' },
        { name: '3부', start: '14:00', end: '17:00' },
        { name: '4부', start: '17:00', end: '20:00' },
        { name: '5부', start: '20:00', end: '23:00' },
      ],
    },
  },

  // 용인 딥스테이션 — 평일·주말·공휴일 모두 1~5부 (08:00~23:00 연중무휴)
  //   빠른입장·늦은입장은 카톡으로 문의받아요
  용인: {
    label: '용인 딥스테이션',
    mode: 'sessions',
    note: '',
    extraEntryNote: '빠입/늦입은 카톡 문의',
    sessions: [
      { name: '1부', start: '08:00', end: '11:00' },
      { name: '2부', start: '11:00', end: '14:00' },
      { name: '3부', start: '14:00', end: '17:00' },
      { name: '4부', start: '17:00', end: '20:00' },
      { name: '5부', start: '20:00', end: '23:00' },
    ],
  },

  // 수원 월드컵 다이빙풀 — 평일 09:00~22:00 상시(종일제) / 주말·공휴일 2부제
  //   매월 둘째 수요일 휴관 · 2026.11 공지 기준(구 3부제와 엇갈려 사용자 확인 필요)
  수원: {
    label: '수원 월드컵 다이빙풀',
    weekday: {
      mode: 'open',
      openStart: '09:00',
      openEnd: '22:00',
      stepMinutes: 60,
      durationHours: 3,
      note: '평일 기준 · 09:00~22:00 종일제 (매월 둘째 수요일 휴관)',
    },
    weekend: {
      mode: 'sessions',
      note: '주말·공휴일 기준 · 2부제 (2026.11 공지 기준)',
      sessions: [
        { name: '1부', start: '09:00', end: '14:00' },
        { name: '2부', start: '15:00', end: '20:00' },
      ],
    },
  },

  // 오산 테마잠수풀 — 평일·주말·공휴일 모두 07:00~23:00 (매시 정각 입장 · 4시간권)
  //   공식 부 구분이 없어 '운영시간 안에 시작 시간 직접 선택'(mode: 'open')으로 운영
  //   4시간권이지만 수업은 강사와 함께 입·퇴장하며 기본 3시간 기준 → 07:00 ~ 20:00 시작 가능
  오산: {
    label: '오산 테마잠수풀',
    mode: 'open',
    openStart: '07:00',
    openEnd: '23:00',
    stepMinutes: 60,
    durationHours: 3,
    note: '운영시간 07:00~23:00 · 매 정각 입장(4시간권, 수업은 기본 3시간)',
  },

  // 일산 수작코리아 — 공식 홈페이지: 평일 10:00~19:00 / 토 10:00~17:00 / 일·공휴일 사전 협의
  //   일산은 '부제' 풀장 → 드롭다운 옵션 1부 10:00~13:00 · 2부 14:00~17:00 으로 운영
  //   (사용자 링크 확인 중) 화·수 야간 개장(18:30~21:30)이 확인되면 아래 sessions 에
  //   { name: '야간', start: '18:30', end: '21:30' } 를 추가하세요. (기존 1부·2부는 그대로)
  일산: {
    label: '일산 수작코리아',
    mode: 'sessions',
    note: '평일 10:00~19:00 · 토 10:00~17:00 · 일·공휴일 사전 협의',
    sessions: [
      { name: '1부', start: '10:00', end: '13:00' },
      { name: '2부', start: '14:00', end: '17:00' },
    ],
  },

  // 잠실 KUA 다이빙풀장(잠실종합운동장 제2수영장) — 서울시 체육시설관리사업소 공식
  //   평일 1~3부 / 주말·공휴일 1~2부, 매월 셋째 주 월요일 휴관, 마감 30분 전 퇴수
  잠실: {
    label: '잠실 종합운동장',
    weekday: {
      mode: 'sessions',
      note: '평일 기준 · 매월 셋째 주 월요일 휴관',
      sessions: [
        { name: '1부', start: '10:00', end: '13:30' },
        { name: '2부', start: '14:00', end: '17:30' },
        { name: '3부', start: '18:00', end: '21:30' },
      ],
    },
    weekend: {
      mode: 'sessions',
      note: '주말·공휴일 기준',
      sessions: [
        { name: '1부', start: '10:00', end: '13:30' },
        { name: '2부', start: '14:00', end: '17:30' },
      ],
    },
  },

  // 성남 아쿠아라인 — 평일 06:00~22:00 상시 입장(부 구분 없음) → 시작 시간 직접 선택(open)
  //   주말·공휴일 1부 09:00~13:00 · 2부 14:00~18:00 (13:00~14:00 재정비), 매월 2·4째 일요일 휴관 → 부제(sessions)
  성남: {
    label: '성남 아쿠아라인',
    weekday: {
      mode: 'open',
      openStart: '06:00',
      openEnd: '22:00',
      stepMinutes: 60,
      durationHours: 3,
      note: '평일 기준 · 06:00~22:00 상시 입장',
    },
    weekend: {
      mode: 'sessions',
      note: '주말·공휴일 기준 · 매월 2·4째 일요일 휴관',
      sessions: [
        { name: '1부', start: '09:00', end: '13:00' },
        { name: '2부', start: '14:00', end: '18:00' },
      ],
    },
  },

  // 가평 K-26 — 공식 이용안내: 평일 09:00~22:00 / 토·공휴일 07:00~21:00 / 일요일 휴무
  //   공식 부 구분이 없어 '운영시간 안에 시작 시간 직접 선택'(mode: 'open')으로 운영
  가평: {
    label: '가평 K-26',
    weekday: {
      mode: 'open',
      openStart: '09:00',
      openEnd: '22:00',
      stepMinutes: 60,
      durationHours: 3,
      note: '평일 기준 · 09:00~22:00',
    },
    weekend: {
      mode: 'open',
      openStart: '07:00',
      openEnd: '21:00',
      stepMinutes: 60,
      durationHours: 3,
      note: '주말·공휴일 기준 · 07:00~21:00 (일요일 휴무)',
    },
  },
}

// 풀장 드롭다운 목록 — value 로 쓰는 DB 호환 키 (수업·신청의 location 값과 동일)
//   '기타'는 직접 입력 풀장이라 아래 목록에 넣지 않고 드롭다운 맨 끝에 따로 붙입니다.
export const POOL_LOCATIONS = [
  '시흥',
  '용인',
  '수원',
  '오산',
  '일산',
  '잠실',
  '성남',
  '가평',
]

// 직접 입력 풀장 키 · 드롭다운 라벨
export const ETC_POOL_KEY = '기타'
export const ETC_POOL_LABEL = '기타 (직접 입력)'

// 드롭다운에 보여줄 풀장 풀네임 ('지역명 + 풀장명')
//   예) '시흥' → '시흥 파라다이브' · '수원' → '수원 월드컵 다이빙풀' · '기타' → '기타 (직접 입력)'
export function poolLocationLabel(poolKey) {
  if (poolKey === ETC_POOL_KEY) return ETC_POOL_LABEL
  if (POOL_SCHEDULES[poolKey] && POOL_SCHEDULES[poolKey].label) {
    return POOL_SCHEDULES[poolKey].label
  }
  return poolKey || ''
}

// 위 표에 없는 풀장(기타 직접입력 등)의 기본 시간표 — 상시(open) · 06:00~23:00 · 매 정각 3시간 구간
export const DEFAULT_POOL_SCHEDULE = {
  label: '',
  mode: 'open',
  openStart: '06:00',
  openEnd: '23:00',
  stepMinutes: 60,
  durationHours: 3,
  note: '기타 풀장 · 운영시간에 맞는 시작 시간 선택 (다른 시간은 메모 기재)',
  sessions: [],
}

// 선택한 풀장의 운영 시간표를 날짜에 맞춰 돌려줍니다.
//   · dateStr 이 토·일요일이거나 2027년 공휴일이면 주말·공휴일 시간표를,
//     아니면 평일 시간표를 돌려줍니다. (날짜가 없으면 평일 기준)
//   · 평일·주말이 같은 풀장은 늘 같은 시간표를 돌려줍니다.
//   · 표에 없는 풀장(기타 직접입력 등)은 DEFAULT_POOL_SCHEDULE 을 씁니다.
//   · 반환값(공통): { label, note, extraEntryNote, mode, dayType: 'weekday' | 'weekend', sessions }
//       - mode: 'sessions' | 'open'
//       - mode: 'open' 이면 sessions 는 빈 배열이고 openStart · openEnd · stepMinutes · durationHours 가 붙습니다.
//       - 고를 수 있는 시간 목록은 poolSessionChoices(schedule) 로 가져옵니다.
export function getPoolSchedule(poolKey, dateStr) {
  const dayType = isHolidayOrWeekend(dateStr) ? 'weekend' : 'weekday'
  const pool = POOL_SCHEDULES[poolKey] || DEFAULT_POOL_SCHEDULE

  const variant =
    pool.weekday && pool.weekend ? pool[dayType] : pool
  const mode = variant.mode || POOL_MODE_SESSIONS

  const base = {
    label: pool.label || '',
    note: variant.note || '',
    extraEntryNote: pool.extraEntryNote || '',
    mode,
    dayType,
  }

  if (mode === POOL_MODE_OPEN) {
    return {
      ...base,
      sessions: [],
      openStart: variant.openStart,
      openEnd: variant.openEnd,
      stepMinutes: variant.stepMinutes || DEFAULT_OPEN_STEP_MINUTES,
      durationHours: variant.durationHours || DEFAULT_LESSON_DURATION_HOURS,
    }
  }

  return {
    ...base,
    sessions: variant.sessions || [],
  }
}

// 상시(open) 풀장인지
export function isOpenSchedule(schedule) {
  return Boolean(schedule && schedule.mode === POOL_MODE_OPEN)
}

// 상시(open) 풀장의 시작 시간 슬롯 목록
//   openStart 부터 (openEnd - durationHours) 까지 stepMinutes 간격으로 만듭니다.
//   예) 오산 07:00~23:00 · 3시간 · 60분 → 07:00 ~ 20:00 (각 슬롯 종료 = 시작 + 3시간)
export function buildOpenStartSlots(schedule) {
  if (!isOpenSchedule(schedule)) return []

  const openStart = timeTextToMinutes(schedule.openStart)
  const openEnd = timeTextToMinutes(schedule.openEnd)
  const step = Number(schedule.stepMinutes) || DEFAULT_OPEN_STEP_MINUTES
  const durationHours =
    Number(schedule.durationHours) || DEFAULT_LESSON_DURATION_HOURS

  if (openStart == null || openEnd == null || step <= 0) return []

  const lastStart = openEnd - durationHours * 60
  const slots = []

  for (let minutes = openStart; minutes <= lastStart; minutes += step) {
    slots.push({
      key: minutesToTimeText(minutes),
      start: minutesToTimeText(minutes),
      end: minutesToTimeText(minutes + durationHours * 60),
    })
  }

  return slots
}

// 지금 시간표에서 고를 수 있는 시간 목록
//   · 부제(sessions) → 운영 부(세션) 목록
//   · 상시(open)     → 시작 시간 슬롯 목록
//   각 항목은 { key, name?, start, end } 모양이고 sessionKeyOf() 로 키를 뽑습니다.
export function poolSessionChoices(schedule) {
  if (!schedule) return []
  if (isOpenSchedule(schedule)) return buildOpenStartSlots(schedule)
  return schedule.sessions || []
}

function timeTextToMinutes(value) {
  if (!value) return null

  const parts = String(value).slice(0, 5).split(':')
  const hour = Number(parts[0])
  const minute = Number(parts[1])

  if (Number.isNaN(hour) || Number.isNaN(minute)) return null

  return hour * 60 + minute
}

function minutesToTimeText(totalMinutes) {
  const minutes = ((totalMinutes % 1440) + 1440) % 1440
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

// 시간을 구분하는 키 (예: 부제 "2부-10:00" · 상시 시작 시간 "14:00")
export function sessionKeyOf(session) {
  if (!session) return ''
  if (session.key) return session.key
  return `${session.name}-${session.start}`
}

// "HH:MM" 에 분을 더하거나 뺀 시각 문자열을 돌려줍니다. (예: shiftTimeText('14:00', -30) → '13:30')
export function shiftTimeText(time, minutes) {
  if (!time) return ''

  const parts = String(time).slice(0, 5).split(':')
  const hour = Number(parts[0])
  const minute = Number(parts[1])

  if (Number.isNaN(hour) || Number.isNaN(minute)) return ''

  const total = (((hour * 60 + minute + (Number(minutes) || 0)) % 1440) + 1440) % 1440

  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

// 부의 실제 출수 시각 (기재된 끝시간 = 키 반납 기준보다 30분 전)
export function sessionExitTime(session) {
  if (!session) return ''
  return shiftTimeText(session.end, -EXIT_BEFORE_END_MINUTES)
}
