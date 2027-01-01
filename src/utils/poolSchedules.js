// ============================================================================
//  풀장별 운영 부(세션) 시간표 — 수강생 '일반 강습 신청' 폼의 부 버튼에 쓰입니다.
// ============================================================================
//  · 여기 값만 고치면 수강생 화면의 부 버튼 · 마감 표시 · 하단 요약이 한 번에 바뀝니다.
//  · sessions: { name: '부 이름', start: 'HH:MM', end: 'HH:MM' } 목록
//      - 부 이름/시간은 풀장 사정에 맞게 자유롭게 수정하세요.
//      - end 는 **키 반납 기준 시각**입니다. 실제 출수는 끝시간 30분 전이에요.
//        (예: 3부 14:00~17:00 → 실제 출수 16:30 · 키 반납 17:00)
//      - 3시간 미만의 짧은 부는 넣지 않습니다. (일반 수업은 기본 3시간 기준)
//  · note: 부 버튼 아래 작은 안내 문구 (없으면 빈 문자열)
//  · extraEntryNote: 키 반납 안내 1줄 뒤에 덧붙이는 짧은 문구
//      (용인 — 빠른입장·늦은입장은 카톡으로 문의받아요 → '빠입/늦입은 카톡 문의')
//  · label: 화면에 보여줄 풀장 이름 (없으면 선택한 풀장 이름을 그대로 씁니다)
//  · POOL_SCHEDULES 에 없는 풀장(잠실·성남·가평·부천·기타 직접입력 등)은
//    DEFAULT_POOL_SCHEDULE(3시간 단위 기본 부)을 씁니다.
// ============================================================================

// 모든 풀장 공통: 기재된 종료 시간은 키 반납 기준 → 실제 출수는 30분 전
export const EXIT_BEFORE_END_MINUTES = 30

// 부 안내 영역에 딱 1줄로 보여주는 공통 안내
export const KEY_RETURN_NOTE = '※ 종료는 키 반납 기준(출수 30분 전)'

export const POOL_SCHEDULES = {
  // 시흥 파라다이브 — 2027-01-04(월) 개편 평일 기준
  시흥: {
    label: '시흥 파라다이브',
    note: '2027-01-04(월) 개편 평일 기준 · 16:00~16:50 정비 시간',
    sessions: [
      { name: '2부', start: '10:00', end: '13:00' },
      { name: '3부', start: '13:00', end: '16:00' },
      { name: '4부', start: '17:00', end: '20:00' },
      { name: '5부', start: '20:00', end: '23:00' },
    ],
  },

  // 용인 딥스테이션 — 3시간 단위 · 빠른입장·늦은입장은 카톡으로 문의받아요
  용인: {
    label: '용인 딥스테이션',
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

  // 오산 테마잠수풀 — 4시간권이지만 수업은 기본 3시간 진행
  오산: {
    label: '오산 테마잠수풀',
    note: '4시간권이지만 수업은 강사와 함께 입·퇴장하며 기본 3시간으로 진행해요.',
    sessions: [
      { name: '오전', start: '09:00', end: '13:00' },
      { name: '오후', start: '13:00', end: '17:00' },
    ],
  },
}

// 위 표에 없는 풀장(잠실 · 성남 · 가평 · 부천 · 기타 직접입력 등)의 기본 3시간 부
export const DEFAULT_POOL_SCHEDULE = {
  label: '',
  note: '',
  sessions: [
    { name: '1부', start: '07:00', end: '10:00' },
    { name: '2부', start: '10:00', end: '13:00' },
    { name: '3부', start: '13:00', end: '16:00' },
    { name: '4부', start: '16:00', end: '19:00' },
    { name: '5부', start: '19:00', end: '22:00' },
  ],
}

// 선택한 풀장의 운영 부 시간표를 돌려줍니다.
export function getPoolSchedule(poolKey) {
  return POOL_SCHEDULES[poolKey] || DEFAULT_POOL_SCHEDULE
}

// 부를 구분하는 키 (예: "2부-10:00")
export function sessionKeyOf(session) {
  if (!session) return ''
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
