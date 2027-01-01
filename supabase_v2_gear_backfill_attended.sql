-- ============================================================================
--  2H 프리다이빙 강습관리 v2 — 출석 완료 강습 풀장비 체크 일괄 반영 (2027-01-01)
-- ============================================================================
--  ▶ 언제 쓰나요?
--    - 이미 "출석" 처리된 강습(수강생 1명의 lessons 행)의 풀장비 수령 체크를
--      한 번에 모두 "받음(true)"으로 바꾸고 싶을 때 한 번 실행하세요.
--    - supabase_v2_lesson_gear_check.sql 을 아직 실행하지 않은 DB라도
--      이 파일 하나로 gear_received 컬럼 추가까지 함께 처리됩니다.
--
--  ▶ 사용 방법
--    1. Supabase 대시보드 → 왼쪽 메뉴 "SQL Editor" → "New query"
--    2. 이 파일 내용 전체를 붙여넣고 → 오른쪽 아래 "Run" 한 번
--    3. 여러 번 실행해도 안전합니다 (이미 true 인 행은 건드리지 않음)
--
--  ▶ 이 SQL이 하는 일
--    - lessons.gear_received 컬럼이 없으면 추가합니다 (boolean · 기본 false)
--    - status = 'attended' 인 모든 lessons 행의 gear_received 를 true 로 변경
--        · 출석 완료 건만 대상입니다. 예정(scheduled)·취소(cancelled)·결석 등은
--          그대로 두어 나중에 출석 처리할 때 직접 체크할 수 있습니다.
--        · 그룹레슨은 수강생마다 lessons 행이 하나씩 있으므로 학생별로 모두 반영됩니다.
--        · 이미 true 인 행은 다시 쓰지 않습니다 (멱등).
--    - 마지막 SELECT 결과의 checked_attended 가 출석 완료 건 중 체크된 건수입니다
--      (attended_total 과 같으면 전부 체크 완료).
-- ============================================================================

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS gear_received boolean NOT NULL DEFAULT false;

UPDATE public.lessons
   SET gear_received = true
 WHERE status = 'attended'
   AND COALESCE(gear_received, false) = false;

-- 결과 확인: 출석 완료 건수 / 그중 풀장비 체크된 건수 / 아직 미체크 건수
SELECT
  count(*) AS attended_total,
  count(*) FILTER (WHERE gear_received) AS checked_attended,
  count(*) FILTER (WHERE NOT COALESCE(gear_received, false)) AS unchecked_attended
FROM public.lessons
WHERE status = 'attended';

-- 새 컬럼이 PostgREST에 바로 인식되도록 스키마 캐시를 새로고침합니다.
NOTIFY pgrst, 'reload schema';

-- ============================================================================
--  완료!
--
--  ▶ 적용 후 확인
--    1. 강사용 앱 새로고침 (Ctrl+Shift+R)
--    2. 스케줄(강습관리)에서 날짜를 눌러 출석 완료된 강습 카드에
--       "✓ 풀장비" 로 표시되는지 확인합니다.
--    3. 트레이닝 일정에도 "☐ 풀장비 / ✓ 풀장비" 버튼이 나옵니다.
-- ============================================================================
