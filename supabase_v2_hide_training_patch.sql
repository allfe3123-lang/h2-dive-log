-- ============================================================================
--  H2프리다이빙 강습관리 v2 — [패치] 수강생 달력에서 '트레이닝' 일정 숨김 (2026-12-30)
-- ============================================================================
--  ▶ 언제 쓰나요?
--    - 강사가 개인 훈련 기록용으로 만든 더미 회원(이름에 '트레이닝' 포함, 예: '트레이닝')의
--      수업 일정을 "강사 화면에는 그대로 보이되, 수강생 공개 달력(#/student)에서는
--      완전히 숨기고 싶을 때" 실행합니다.
--    - 이미 supabase_full_setup.sql / supabase_v2_setup.sql /
--      supabase_v2_social_calendar_patch.sql (및 referral / progress 패치)을 실행한
--      Supabase 프로젝트에 이 파일 하나만 SQL Editor 에서 한 번 실행하면 됩니다.
--    - 여러 번 실행해도 안전합니다. (CREATE OR REPLACE / 멱등)
--    - 기존 데이터(members · lessons · lesson_requests 등)는 일절 수정·삭제하지 않습니다.
--      이미 입력해 둔 '트레이닝' 일정도 다시 입력할 필요 없이 자동으로 숨겨집니다.
--
--  ▶ 사용 방법
--    1) Supabase 대시보드 → 왼쪽 메뉴 "SQL Editor" → "+ New query"
--    2) 이 파일 내용 전체를 붙여넣기 → 오른쪽 아래 "Run" 한 번
--    3) 수강생 페이지(#/student)를 새로고침하면 달력에서 '트레이닝' 일정이 사라집니다.
--
--  ▶ 숨김 기준 (단 하나의 기준)
--    - 회원 이름에서 공백을 모두 뺀 값에 '트레이닝'이 포함되면 숨김.
--      · '트레이닝'          → 숨김 (기존 더미 회원)
--      · '트레이닝 '         → 숨김 (뒤 공백)
--      · '개인 트레이닝'     → 숨김
--      · '개인트레이닝'      → 숨김
--      · '트레이닝 1'        → 숨김
--      · '전현정', '김현진'  → 그대로 표시 (실제 수강생)
--    - 코칭반 일정(member_id = NULL)은 회원 이름이 없으므로 그대로 표시됩니다.
--    - 그룹수업에 일반 수강생과 '트레이닝' 회원이 섞여 있으면 그 '트레이닝' 행(회원)만
--      빠지고, 인원수(attendee_count)와 lesson_ids 에서도 빠집니다.
--      (일반 수강생만 남은 그룹수업은 그대로 표시)
--
--  ▶ 이 패치가 바꾸는 것 (수강생이 일정을 볼 수 있는 서버 경로 전부)
--    1) public._is_training_name(text) — 위 숨김 기준을 판정하는 내부 도우미 함수
--    2) public.get_public_schedule_summary(date, date) — 수강생 공개 달력 RPC
--       · 비로그인(anon)·수강생(authenticated) 모두 이 RPC 로만 달력을 봅니다.
--       · 숨김 회원의 일정은 결과에서 제외, 인원수 집계에서도 제외.
--       · 코칭반 신청 인원수에서도 숨김 회원의 신청은 제외.
--    3) public._my_coaching_sessions(bigint) — 로그인 수강생의 코칭반 목록
--       · 숨김 회원의 코칭반 일정·신청 인원수는 제외.
--    ※ 강사 화면(Schedule.jsx)은 lessons 테이블을 직접 읽으므로(관리자 RLS)
--       '트레이닝' 일정이 그대로 보입니다. DB의 데이터 자체는 바뀌지 않습니다.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. 숨김 판정 도우미: 회원 이름(공백 제거)에 '트레이닝'이 포함되면 true
--    - 이름이 NULL 이면 false (코칭반처럼 회원이 없는 일정은 숨기지 않음)
--    - 내부 함수라 anon / authenticated 가 직접 실행할 수 없습니다.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._is_training_name(p_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(coalesce(p_name, ''), '[[:space:]]+', '', 'g') LIKE '%트레이닝%';
$$;

REVOKE ALL ON FUNCTION public._is_training_name(text) FROM PUBLIC, anon, authenticated;


-- ----------------------------------------------------------------------------
-- 2. [수강생 공개 달력 RPC] get_public_schedule_summary
--    - 이전 정의(supabase_v2_social_calendar_patch.sql / supabase_v2_setup.sql /
--      supabase_full_setup.sql 의 16번 섹션)와 반환 형식은 완전히 같고,
--      '트레이닝' 회원 일정만 제외합니다.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_schedule_summary(
  p_from date DEFAULT NULL,
  p_to   date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_from   date := coalesce(p_from, date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul')::date)::date);
  v_to     date := coalesce(p_to, (date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul')::date) + interval '1 month - 1 day')::date);
  v_result jsonb;
BEGIN
  IF v_to < v_from THEN
    RETURN '[]'::jsonb;
  END IF;

  -- 한 번에 최대 1년 범위까지만 조회 (전체 기간 무제한 조회 방지)
  IF v_to > (v_from + 366) THEN
    v_to := v_from + 366;
  END IF;

  WITH base AS (
    SELECT
      l.id,
      l.group_id,
      l.lesson_date,
      l.start_time,
      l.end_time,
      l.location,
      coalesce(l.is_coaching, false) AS is_coaching,
      l.max_capacity
    FROM public.lessons l
    LEFT JOIN public.members m ON m.id = l.member_id
    WHERE l.lesson_date >= v_from
      AND l.lesson_date <= v_to
      AND coalesce(l.status, 'scheduled') <> 'cancelled'
      -- 숨김 기준: 회원 이름에 '트레이닝'이 포함된 일정은 수강생 달력에서 제외.
      -- 그룹수업에 섞여 있으면 이 행만 빠지고 인원수(attendee_count)에도 빠집니다.
      -- 코칭반(member_id = NULL)은 m.name 이 NULL 이라 그대로 표시됩니다.
      AND NOT public._is_training_name(m.name)
  ),
  coaching AS (
    SELECT
      b.lesson_date                           AS lesson_date,
      b.start_time                            AS start_time,
      b.end_time                              AS end_time,
      b.location                              AS location,
      true                                    AS joinable,
      b.id                                    AS id,
      jsonb_build_array(b.id)                 AS lesson_ids,
      (
        SELECT count(*)::int
        FROM public.lesson_requests q
        LEFT JOIN public.members qm ON qm.id = q.member_id
        WHERE q.request_type = 'coaching'
          AND q.coaching_lesson_id = b.id
          AND q.status IN ('pending', 'approved')
          AND NOT public._is_training_name(qm.name)
      )                                        AS attendee_count,
      b.max_capacity                          AS capacity
    FROM base b
    WHERE b.is_coaching = true
  ),
  classes AS (
    SELECT
      b.lesson_date                           AS lesson_date,
      min(b.start_time)                       AS start_time,
      max(b.end_time)                         AS end_time,
      min(b.location)                         AS location,
      false                                   AS joinable,
      min(b.id)                               AS id,
      jsonb_agg(b.id ORDER BY b.id)           AS lesson_ids,
      count(*)::int                           AS attendee_count,
      NULL::integer                           AS capacity
    FROM base b
    WHERE b.is_coaching = false
    GROUP BY b.lesson_date,
             b.start_time,
             coalesce(b.group_id::text, 'single-' || b.id::text)
  ),
  combined AS (
    SELECT * FROM coaching
    UNION ALL
    SELECT * FROM classes
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'key',            c.lesson_date::text || '-' || to_char(c.start_time, 'HH24:MI') || '-' || c.id::text,
        'date',           c.lesson_date::text,
        'start_time',     to_char(c.start_time, 'HH24:MI'),
        'end_time',       CASE WHEN c.end_time IS NULL THEN NULL ELSE to_char(c.end_time, 'HH24:MI') END,
        'location',       c.location,
        'attendee_count', c.attendee_count,
        'capacity',       c.capacity,
        'joinable',       c.joinable,
        'id',             c.id,
        'lesson_ids',     c.lesson_ids
      )
      ORDER BY c.lesson_date ASC, c.start_time ASC, c.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM combined c;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_schedule_summary(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_schedule_summary(date, date) TO anon, authenticated;


-- ----------------------------------------------------------------------------
-- 3. [수강생 로그인용 RPC] _my_coaching_sessions
--    - my_student_summary() 가 호출하는 코칭반 목록.
--    - '트레이닝' 회원의 일정과 신청은 목록·인원수에서 제외합니다.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._my_coaching_sessions(p_member_id bigint)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    jsonb_agg(s.payload ORDER BY s.lesson_date ASC, s.start_time ASC),
    '[]'::jsonb
  )
  FROM (
    SELECT
      l.lesson_date,
      l.start_time,
      jsonb_build_object(
        'id', l.id,
        'lesson_date', l.lesson_date,
        'start_time', l.start_time,
        'end_time', l.end_time,
        'location', l.location,
        'max_capacity', l.max_capacity,
        'enrolled_count', (
          SELECT count(*)::int
          FROM public.lesson_requests q
          LEFT JOIN public.members qm ON qm.id = q.member_id
          WHERE q.request_type = 'coaching'
            AND q.coaching_lesson_id = l.id
            AND q.status IN ('pending', 'approved')
            AND NOT public._is_training_name(qm.name)
        ),
        'my_request_id', (
          SELECT q.id
          FROM public.lesson_requests q
          WHERE q.request_type = 'coaching'
            AND q.coaching_lesson_id = l.id
            AND q.member_id = p_member_id
            AND q.status IN ('pending', 'approved')
          ORDER BY q.id DESC
          LIMIT 1
        ),
        'my_status', (
          SELECT q.status
          FROM public.lesson_requests q
          WHERE q.request_type = 'coaching'
            AND q.coaching_lesson_id = l.id
            AND q.member_id = p_member_id
            AND q.status IN ('pending', 'approved')
          ORDER BY q.id DESC
          LIMIT 1
        )
      ) AS payload
    FROM public.lessons l
    LEFT JOIN public.members m ON m.id = l.member_id
    WHERE coalesce(l.is_coaching, false) = true
      AND l.lesson_date >= (now() AT TIME ZONE 'Asia/Seoul')::date
      AND coalesce(l.status, 'scheduled') = 'scheduled'
      AND NOT public._is_training_name(m.name)
  ) s;
$$;

REVOKE ALL ON FUNCTION public._my_coaching_sessions(bigint) FROM PUBLIC, anon, authenticated;


-- ----------------------------------------------------------------------------
-- 4. PostgREST 스키마 캐시 새로고침 (새 함수가 바로 인식되도록)
-- ----------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';

-- ============================================================================
--  완료!
--   - 수강생 페이지(#/student) 달력에서 '트레이닝' 일정이 사라집니다.
--   - 강사 화면(스케줄)에는 그대로 보이고, 달력 칸에 '트레이닝' 배지로 구분됩니다.
--   - 다시 되돌리려면 supabase_v2_social_calendar_patch.sql 을 실행하면 됩니다.
-- ============================================================================
