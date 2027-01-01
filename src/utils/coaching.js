// ============================================================================
//  코칭반 정원 규칙
//  · 정원은 **강사(본인)를 제외한 수강생 기준**으로 셉니다.
//  · 코칭반 기본 정원은 4명이에요.
// ============================================================================

export const DEFAULT_COACHING_CAPACITY = 4

// 코칭반 일정인지 판별
//   · 수강생 달력의 joinable 과 같은 기준인 DB 컬럼 lessons.is_coaching 을 먼저 봅니다.
//   · 예전 데이터 호환을 위해 lesson_type 이 '코칭반' 인 일정도 코칭반으로 봅니다.
export function isCoachingLesson(lesson) {
  return !!lesson && (lesson.is_coaching === true || lesson.lesson_type === '코칭반')
}

// 강사 개인 훈련용 더미 회원(이름에 '트레이닝' 포함, 예: '트레이닝')인지 판별
export function isTrainingMemberName(name) {
  return String(name || '')
    .replace(/\s+/g, '')
    .includes('트레이닝')
}

// 코칭반 정원(강사 제외) — 값이 비어 있으면 기본 4명으로 봅니다.
//   lesson 은 get_public_schedule_summary(capacity) · _my_coaching_sessions(max_capacity)
//   · lessons(max_capacity) 어느 형태든 받아서 정원 숫자를 돌려줍니다.
export function coachingCapacityOf(lesson) {
  const raw = lesson?.capacity ?? lesson?.max_capacity

  if (raw === null || raw === undefined || raw === '') {
    return DEFAULT_COACHING_CAPACITY
  }

  const value = Number(raw)

  return Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_COACHING_CAPACITY
}
