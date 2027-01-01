-- ============================================================================
--  2H 프리다이빙 강습관리 v2 — [패치] 강사 + 수강생 겸용 로그인 (2027-01-01)
-- ============================================================================
--  ▶ 언제 쓰나요?
--    - 이미 v2 세팅을 마친 Supabase 프로젝트에
--      "admin_users 에 등록된 강사 계정은 카카오·구글 로그인이어도 강사 화면에 들어오고,
--       본인 회원에 연결해 수강생 화면도 함께 쓸 수 있게" 해 줍니다.
--    - 이 파일 하나만 SQL Editor 에서 한 번 실행하면 됩니다. (여러 번 실행해도 안전)
--
--  ▶ 이 패치가 하는 일
--    1) public.is_admin() 을 "public.admin_users 에 등록된 auth.uid() 만 true" 로 통일
--       · kakao / google / email provider 와 관계없이 admin_users 명단에 있으면 강사!
--       · 명단에 없는 계정(일반 수강생, 이메일 가입자 포함)은 provider 가 무엇이든 false
--       · 예전에 이메일/비밀번호로 강사 화면을 쓰던 계정은 (첫 실행 때 1회) admin_users 로 옮겨 유지
--    2) public.link_student_account() 에서 "강사 계정은 수강생 연결 불가" 가드 해제
--       · 강사 본인도 자기 회원(같은 이름 + 전화번호)에 연결해 수강생 화면을 쓸 수 있음
--       · 이미 다른 계정에 연결된 회원을 가로채는 것은 그대로 차단
--    3) admin_users 에 강사 계정 등록 (멱등 · auth.users 에 있는 계정만)
--       · hhhhhh44@naver.com
--       · kaka7474@naver.com
--    4) members.auth_user_id 연결은 그대로 유지합니다 (겸용이므로 끊지 않음)
--
--  ▶ 핵심 보안 원칙 (변하지 않음)
--    - 강사 테이블(members · registrations · lessons · ticket_types · payments ·
--      lesson_requests · referral_claims · member_referral_payouts · member_progress_notes ·
--      student_notifications)은 모두 is_admin() 로 막혀 있고,
--      이제 is_admin() 은 오직 admin_users 명단만 봅니다.
--    - 명단에 없는 일반 수강생은 kakao · google · email 어느 provider 로 로그인해도
--      is_admin() = false → 강사 테이블 직접 SELECT/INSERT/UPDATE/DELETE 전부 차단(RLS),
--      강사 전용 RPC 도 전부 차단됩니다.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. admin_users 에 강사 계정 등록 (멱등)
--    (a) [처음 실행할 때 1회만 이관]
--        예전 is_admin() 은 "kakao/google 이 아닌 계정"을 모두 강사로 봤기 때문에,
--        그 계정들(이메일/비밀번호 강사 계정 등)을 admin_users 로 옮겨 두면
--        기존 강사 화면 접근이 그대로 유지됩니다.
--        · 아래 DO 블록은 예전 is_admin() 함수에 provider 우회가 남아 있을 때만 실행됩니다.
--          → 패치를 다시 실행해도 이 이관은 다시 일어나지 않고,
--            패치 뒤에 새로 생기는 이메일 계정은 자동으로 강사가 되지 않습니다(더 안전).
--        · 이미 admin_users 에 들어 있던 이메일 강사 계정은 그대로 남습니다.
--    (b) 카카오 · 구글 소셜 계정 강사 2개를 명단에 추가합니다.
--        · auth.users 에 아직 없는 이메일이면 그냥 아무 것도 넣지 않습니다(오류 없음).
--        · 두 계정이 이미 등록돼 있어도 ON CONFLICT DO NOTHING 으로 조용히 넘어갑니다.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'is_admin'
      AND p.prosrc LIKE '%provider%'
  ) THEN
    INSERT INTO public.admin_users (user_id)
    SELECT u.id
    FROM auth.users u
    WHERE coalesce(u.raw_app_meta_data ->> 'provider', 'email') NOT IN ('kakao', 'google')
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
END $$;

INSERT INTO public.admin_users (user_id)
SELECT u.id
FROM auth.users u
WHERE lower(u.email) IN ('hhhhhh44@naver.com', 'kaka7474@naver.com')
ON CONFLICT (user_id) DO NOTHING;


-- ----------------------------------------------------------------------------
-- 2. is_admin(): admin_users 명단에 있는 계정만 강사
--    - provider(kakao / google / email) 무관 → 겸용 강사 로그인 허용
--    - 명단에 없으면 provider 가 무엇이든 false → 일반 수강생은 절대 강사 불가
--    - auth.role() = 'authenticated' 인 로그인 요청에서만 true (비로그인 anon 차단)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(auth.role(), '') = 'authenticated'
     AND EXISTS (
       SELECT 1
       FROM public.admin_users a
       WHERE a.user_id = auth.uid()
     );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;


-- ----------------------------------------------------------------------------
-- 3. link_student_account(): 강사 계정의 수강생 회원 연결 허용
--    - 예전에는 "IF public.is_admin() THEN RETURN ok:false ('강사 계정으로는 수강생 연결을
--      할 수 없어요')" 로 강사 계정을 막았습니다. 이 가드를 없앱니다.
--    - 이름 + 전화번호가 등록된 회원과 일치하고, 그 회원이 아직 어떤 계정에도
--      연결돼 있지 않을 때만 auth.uid() 를 연결합니다. (기존 규칙 그대로)
--      → 이미 다른 계정에 연결된 회원을 가로채는 것은 여전히 차단
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.link_student_account(p_name text, p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid       uuid := auth.uid();
  v_name      text := lower(regexp_replace(coalesce(p_name, ''), '\s+', '', 'g'));
  v_phone     text := public.normalize_phone(p_phone);
  v_member_id bigint;
  v_linked    uuid;
BEGIN
  IF v_uid IS NULL OR coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_authenticated', 'message', '로그인이 필요해요.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.members m WHERE m.auth_user_id = v_uid) THEN
    RETURN jsonb_build_object('ok', true, 'already_linked', true, 'message', '이미 연결된 계정이에요.');
  END IF;

  IF v_name = '' OR coalesce(v_phone, '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_input', 'message', '이름과 전화번호를 모두 입력해주세요.');
  END IF;

  SELECT m.id, m.auth_user_id
    INTO v_member_id, v_linked
  FROM public.members m
  WHERE lower(regexp_replace(coalesce(m.name, ''), '\s+', '', 'g')) = v_name
    AND public.normalize_phone(m.phone) = v_phone
    AND coalesce(m.active, true) = true
  ORDER BY m.created_at DESC NULLS LAST, m.id DESC
  LIMIT 1;

  IF v_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found', 'message', '등록된 수강생 정보를 찾을 수 없어요. 이름과 전화번호를 확인해주세요.');
  END IF;

  IF v_linked IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_linked', 'message', '이미 다른 계정에 연결된 수강생 정보예요. 강사에게 문의해주세요.');
  END IF;

  UPDATE public.members
     SET auth_user_id = v_uid
   WHERE id = v_member_id
     AND auth_user_id IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_linked', 'message', '이미 다른 계정에 연결된 수강생 정보예요. 강사에게 문의해주세요.');
  END IF;

  RETURN jsonb_build_object('ok', true, 'message', '수강생 정보 연결이 완료되었어요.');
END;
$$;

REVOKE ALL ON FUNCTION public.link_student_account(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_student_account(text, text) TO authenticated;


-- ----------------------------------------------------------------------------
-- 4. 확인용 (실행은 선택 · 결과만 눈으로 보고 싶을 때 주석을 풀고 Run)
--    · 강사 명단:   SELECT a.user_id, u.email, u.raw_app_meta_data ->> 'provider' AS provider
--                    FROM public.admin_users a LEFT JOIN auth.users u ON u.id = a.user_id;
--    · 내 계정:     SELECT public.is_admin();
-- ----------------------------------------------------------------------------


-- ============================================================================
--  [추가 패치] 코칭반 정원 4명(강사 제외) · 용인 딥스테이션 입장 옵션 기준 (2027-01-01)
-- ============================================================================
--  ▶ 언제 쓰나요?
--    - 이미 v2 세팅(소셜 달력 · 숨김 패치 · dual_role_admin)을 마친 Supabase 프로젝트에
--      "코칭반 정원은 강사(본인) 제외 수강생 4명" 규칙을 반영합니다.
--    - 이 파일(supabase_v2_dual_role_admin.sql) 전체를 다시 실행해도 안전합니다.
--
--  ▶ 이 추가 패치가 하는 일
--    1) 코칭반 기본 정원(max_capacity)이 비어 있으면 4명으로 채웁니다.
--    2) public._my_coaching_sessions · public.get_public_schedule_summary :
--       코칭반 정원(capacity)이 NULL 이면 4명으로 돌려주고,
--       신청 인원(attendee_count / enrolled_count)에서 강사 개인 훈련용 더미 회원
--       ('트레이닝' 이름 포함)을 제외합니다.
--    3) public.student_submit_request : 코칭반 정원 확인 시
--       · 강사(트레이닝) 신청을 인원수에서 제외
--       · max_capacity 가 NULL 이면 기본 4명으로 마감 확인
--    4) PostgREST 스키마 캐시를 새로고침합니다.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- A. 코칭반 기본 정원 4명 (강사 제외 수강생 기준)
-- ----------------------------------------------------------------------------
UPDATE public.lessons
   SET max_capacity = 4
 WHERE coalesce(is_coaching, false) = true
   AND max_capacity IS NULL;

-- ----------------------------------------------------------------------------
-- B. 공통 도우미 함수 (여러 번 실행해도 안전)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._is_training_name(p_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(coalesce(p_name, ''), '[[:space:]]+', '', 'g') LIKE '%트레이닝%';
$$;

REVOKE ALL ON FUNCTION public._is_training_name(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._my_member_id()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.id
  FROM public.members m
  WHERE m.auth_user_id = auth.uid()
    AND coalesce(m.active, true) = true
  ORDER BY m.id DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public._my_member_id() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- C. 수강생 로그인용 RPC — 코칭반 정원 4명(강사 제외) 반영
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
        'max_capacity', coalesce(l.max_capacity, 4),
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

CREATE OR REPLACE FUNCTION public.student_submit_request(
  p_request_type text,
  p_registration_id bigint DEFAULT NULL,
  p_requested_date date DEFAULT NULL,
  p_start_time time DEFAULT NULL,
  p_end_time time DEFAULT NULL,
  p_location text DEFAULT NULL,
  p_lesson_type text DEFAULT NULL,
  p_memo text DEFAULT NULL,
  p_coaching_lesson_id bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_member_id bigint;
  v_today     date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_reg       public.registrations%ROWTYPE;
  v_session   public.lessons%ROWTYPE;
  v_count     int;
  v_id        bigint;
  v_status    text;
BEGIN
  v_member_id := public._my_member_id();

  IF auth.uid() IS NULL OR v_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_linked', 'message', '본인 확인에 실패했어요. 소셜 로그인 후 수강생 연결을 확인해주세요.');
  END IF;

  /* ── 코칭반 참여 신청 ── */
  IF p_request_type = 'coaching' THEN
    IF p_coaching_lesson_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'message', '신청할 코칭반 일정을 선택해주세요.');
    END IF;

    SELECT * INTO v_session
    FROM public.lessons l
    WHERE l.id = p_coaching_lesson_id;

    IF NOT FOUND OR coalesce(v_session.is_coaching, false) = false THEN
      RETURN jsonb_build_object('ok', false, 'message', '코칭반 일정을 찾을 수 없어요.');
    END IF;

    IF v_session.lesson_date < v_today THEN
      RETURN jsonb_build_object('ok', false, 'message', '이미 지난 일정이에요.');
    END IF;

    IF coalesce(v_session.status, 'scheduled') <> 'scheduled' THEN
      RETURN jsonb_build_object('ok', false, 'message', '신청할 수 없는 일정이에요.');
    END IF;

    SELECT q.id, q.status
      INTO v_id, v_status
    FROM public.lesson_requests q
    WHERE q.request_type = 'coaching'
      AND q.member_id = v_member_id
      AND q.coaching_lesson_id = p_coaching_lesson_id
      AND q.status IN ('pending', 'approved')
    LIMIT 1;

    IF v_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'message', '이미 신청한 코칭반 일정이에요.');
    END IF;

    -- 코칭반 정원은 강사(본인) 제외 수강생 기준 · 비어 있으면 기본 4명.
    -- 강사 개인 훈련용 더미 회원('트레이닝')의 신청은 인원수에서 뺍니다.
    SELECT count(*)
      INTO v_count
    FROM public.lesson_requests q
    LEFT JOIN public.members qm ON qm.id = q.member_id
    WHERE q.request_type = 'coaching'
      AND q.coaching_lesson_id = p_coaching_lesson_id
      AND q.status IN ('pending', 'approved')
      AND NOT public._is_training_name(qm.name);

    IF v_count >= coalesce(v_session.max_capacity, 4) THEN
      RETURN jsonb_build_object('ok', false, 'message', '정원이 마감된 코칭반 일정이에요.');
    END IF;

    INSERT INTO public.lesson_requests (
      request_type, member_id, coaching_lesson_id,
      requested_date, start_time, end_time, location, lesson_type,
      memo, status, responded_at
    ) VALUES (
      'coaching', v_member_id, p_coaching_lesson_id,
      v_session.lesson_date, v_session.start_time, v_session.end_time, v_session.location, '코칭반',
      nullif(btrim(coalesce(p_memo, '')), ''), 'approved', now()
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
      'ok', true,
      'request_id', v_id,
      'status', 'approved',
      'message', '코칭반 참여 신청이 완료되었어요.'
    );
  END IF;

  /* ── 일반 강습 일정 신청 ── */
  IF p_request_type <> 'lesson' THEN
    RETURN jsonb_build_object('ok', false, 'message', '잘못된 신청 유형이에요.');
  END IF;

  IF p_requested_date IS NULL OR p_start_time IS NULL OR coalesce(btrim(p_location), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', '날짜, 희망 시간, 풀장을 모두 선택해주세요.');
  END IF;

  IF p_requested_date < v_today THEN
    RETURN jsonb_build_object('ok', false, 'message', '오늘 이후 날짜로 신청해주세요.');
  END IF;

  IF p_registration_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', '사용할 수강권을 선택해주세요.');
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations r
  WHERE r.id = p_registration_id;

  IF NOT FOUND OR v_reg.member_id <> v_member_id THEN
    RETURN jsonb_build_object('ok', false, 'message', '본인 수강권만 선택할 수 있어요.');
  END IF;

  IF coalesce(v_reg.active, true) = false OR coalesce(v_reg.remaining_count, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'message', '잔여 횟수가 있는 수강권을 선택해주세요.');
  END IF;

  SELECT q.id
    INTO v_id
  FROM public.lesson_requests q
  WHERE q.member_id = v_member_id
    AND q.request_type = 'lesson'
    AND q.status = 'pending'
    AND q.requested_date = p_requested_date
    AND q.start_time = p_start_time
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', '같은 날짜·시간으로 이미 대기 중인 신청이 있어요.');
  END IF;

  INSERT INTO public.lesson_requests (
    request_type, member_id, registration_id,
    requested_date, start_time, end_time, location, lesson_type, memo, status
  ) VALUES (
    'lesson', v_member_id, p_registration_id,
    p_requested_date, p_start_time, p_end_time,
    btrim(p_location),
    coalesce(nullif(btrim(coalesce(p_lesson_type, '')), ''), '개인레슨'),
    nullif(btrim(coalesce(p_memo, '')), ''),
    'pending'
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_id,
    'status', 'pending',
    'message', '참가 신청이 접수되었어요. 강사 확인 후 승인/안내가 표시돼요.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.student_submit_request(text, bigint, date, time, time, text, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_submit_request(text, bigint, date, time, time, text, text, text, bigint) TO authenticated;

-- ----------------------------------------------------------------------------
-- D. 공개 달력 RPC — 코칭반 정원 4명(강사 제외) 반영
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
      -- 회원 이름에 '트레이닝'이 포함된 일정(강사 개인 훈련)은 수강생 달력에서 제외.
      -- 그룹수업에 섞여 있으면 이 행만 빠지고 인원수에도 빠집니다.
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
      coalesce(b.max_capacity, 4)             AS capacity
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

-- PostgREST 스키마 캐시 새로고침
NOTIFY pgrst, 'reload schema';
