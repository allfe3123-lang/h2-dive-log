-- =====================================================================
-- 2H 프리다이빙 강습관리 — 날짜가 비어 있는 회원 "등록일" 채우기 패치
--
--   ※ UI에 실제로 표시되는 날짜 컬럼 확인 결과
--     ① public.members.start_date
--        → 회원 목록 "등록일", 회원 상세 "최초 등록일"
--     ② public.registrations.start_date
--        → 회원 상세 "수강권 > 시작일", 수강생 페이지 수강권 카드 시작일
--     (end_date 만료일 / birth_date 생년월일은 수업 날짜로 추정할 수 없어 건드리지 않습니다)
--
--   ※ 채우는 값
--     - ① 회원의 public.lessons 중 status <> 'cancelled' 인 가장 이른 lesson_date (첫 수업 날짜)
--     - ② 그 수강권(registration_id)에 연결된 lessons 중 status <> 'cancelled' 인
--        가장 이른 lesson_date
--
--   ※ 안전장치
--     - 현재 값이 NULL 인 행만 채웁니다. 이미 날짜가 있는 행은 절대 덮어쓰지 않습니다.
--     - 취소(cancelled)된 수업은 첫 수업 날짜로 치지 않습니다.
--     - 수업이 하나도 없는 회원/수강권은 NULL 그대로 둡니다.
--     - 여러 번 실행해도 안전합니다 (멱등).
--
--   실행 방법: Supabase → SQL Editor → + New query → 전체 붙여넣기 → Run
-- =====================================================================

-- ---------------------------------------------------------------------
-- ①-A. 미리보기: members.start_date 가 비어 있는 회원 중 채워질 대상
--      (실행 전에 어떤 회원이 어떤 날짜로 채워지는지 먼저 확인하세요)
-- ---------------------------------------------------------------------
SELECT
  m.id                AS member_id,
  m.name              AS member_name,
  m.start_date        AS before_start_date,
  f.first_lesson_date AS new_start_date,
  f.lesson_count
FROM public.members m
JOIN (
  SELECT
    l.member_id,
    min(l.lesson_date) AS first_lesson_date,
    count(*)           AS lesson_count
  FROM public.lessons l
  WHERE l.member_id IS NOT NULL
    AND l.status <> 'cancelled'
    AND l.lesson_date IS NOT NULL
  GROUP BY l.member_id
) f ON f.member_id = m.id
WHERE m.start_date IS NULL
ORDER BY f.first_lesson_date, m.id;

-- ---------------------------------------------------------------------
-- ①-B. 실행: members.start_date 가 NULL 인 회원만 첫 수업 날짜로 채우기
-- ---------------------------------------------------------------------
UPDATE public.members m
SET start_date = f.first_lesson_date
FROM (
  SELECT
    l.member_id,
    min(l.lesson_date) AS first_lesson_date
  FROM public.lessons l
  WHERE l.member_id IS NOT NULL
    AND l.status <> 'cancelled'
    AND l.lesson_date IS NOT NULL
  GROUP BY l.member_id
) f
WHERE m.id = f.member_id
  AND m.start_date IS NULL;

-- ---------------------------------------------------------------------
-- ②-A. 미리보기: registrations.start_date 가 비어 있는 수강권 중 채워질 대상
-- ---------------------------------------------------------------------
SELECT
  r.id                AS registration_id,
  r.member_id,
  m.name              AS member_name,
  r.ticket_name,
  r.start_date        AS before_start_date,
  f.first_lesson_date AS new_start_date,
  f.lesson_count
FROM public.registrations r
JOIN (
  SELECT
    l.registration_id,
    min(l.lesson_date) AS first_lesson_date,
    count(*)           AS lesson_count
  FROM public.lessons l
  WHERE l.registration_id IS NOT NULL
    AND l.status <> 'cancelled'
    AND l.lesson_date IS NOT NULL
  GROUP BY l.registration_id
) f ON f.registration_id = r.id
LEFT JOIN public.members m ON m.id = r.member_id
WHERE r.start_date IS NULL
ORDER BY f.first_lesson_date, r.id;

-- ---------------------------------------------------------------------
-- ②-B. 실행: registrations.start_date 가 NULL 인 수강권만
--      그 수강권에 연결된 첫 수업 날짜로 채우기
-- ---------------------------------------------------------------------
UPDATE public.registrations r
SET start_date = f.first_lesson_date
FROM (
  SELECT
    l.registration_id,
    min(l.lesson_date) AS first_lesson_date
  FROM public.lessons l
  WHERE l.registration_id IS NOT NULL
    AND l.status <> 'cancelled'
    AND l.lesson_date IS NOT NULL
  GROUP BY l.registration_id
) f
WHERE r.id = f.registration_id
  AND r.start_date IS NULL;

-- ---------------------------------------------------------------------
-- ③ PostgREST 스키마 캐시 새로고침
-- ---------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';

-- =====================================================================
-- 완료! 회원 목록/상세의 "등록일"과 수강권 "시작일"의 빈 칸("-")이
-- 첫 수업 날짜로 채워집니다. (이미 값이 있던 칸은 그대로 유지)
-- =====================================================================
