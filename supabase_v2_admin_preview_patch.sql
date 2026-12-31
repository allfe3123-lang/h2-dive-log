-- ============================================================================
--  2H 프리다이빙 강습관리 v2 — [패치] 강사 전용 '수강생 화면 미리보기' RPC (2026-12-31)
-- ============================================================================
--  ▶ 언제 쓰나요?
--    - 강사(관리자, is_admin())가 수강생 페이지(#/student)에서 회원을 골라
--      "그 수강생에게 보이는 화면 그대로" 미리 보고 싶을 때 사용합니다.
--    - supabase_full_setup.sql / supabase_v2_social_calendar_patch.sql 과
--      supabase_v2_referral_patch.sql 을 이미 실행한 DB에서 이 파일 하나만 SQL Editor 에서
--      한 번 실행하면 됩니다. (여러 번 실행해도 안전 · 기존 함수·데이터는 그대로)
--
--  ▶ 이 패치가 추가하는 함수 3개 (모두 강사 전용 · 읽기 전용)
--    1) public.admin_list_preview_members()
--       - 미리 볼 회원 목록: id, name, phone(가운데 마스킹 + 끝 4자리), start_date,
--         is_training(이름에 '트레이닝' 포함 더미 회원 여부), active
--       - 트레이닝 더미 회원은 항상 맨 아래에 옵니다.
--    2) public.admin_preview_student_summary(p_member_id bigint)
--       - my_student_summary() 와 "완전히 같은 JSON 구조"를 p_member_id 회원 기준으로 반환
--         (회원 기본 정보 · 수강권 · 예정 수업 · 코칭 세션 · 신청 내역 · today)
--    3) public.admin_preview_referral_summary(p_member_id bigint)
--       - my_referral_summary() 와 "완전히 같은 JSON 구조"를 p_member_id 회원 기준으로 반환
--         (추천인 코드 · 보상 받는 방법 · 내가 신청한 혜택 · 내 코드로 온 친구(이름 마스킹))
--       - 추천인 코드가 없는 회원이면 referral_code = NULL 을 그대로 반환합니다.
--         ※ 코드 생성·저장 등 DB에 쓰기(INSERT/UPDATE)는 절대 하지 않습니다 (STABLE 함수).
--
--  ▶ 보안 (필수!)
--    - 세 함수 모두 첫 줄에서 public.is_admin() 을 확인하고, 아니면
--      RAISE EXCEPTION '관리자 권한이 필요합니다.' (ERRCODE 42501) 로 차단합니다.
--      → 일반 수강생(카카오·구글 로그인) 계정이 호출해도 데이터가 나오지 않습니다.
--    - EXECUTE 권한은 authenticated 에만 주고 PUBLIC · anon 에서는 회수합니다.
--      → 비로그인(anon)은 실행 자체가 불가능합니다.
--    - 기존 my_student_summary(), my_referral_summary(), link_student_account(), is_admin() 의
--      정의·권한·보안 규칙은 이 패치가 전혀 건드리지 않습니다.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. [강사 전용] 미리 볼 회원 목록
--    반환: id, name, phone(마스킹), start_date, is_training, active
--    정렬: 실제 회원 → 트레이닝 더미 회원(맨 아래), 활성 → 비활성, 이름 가나다 순
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_preview_members()
RETURNS TABLE (
  id          bigint,
  name        text,
  phone       text,
  start_date  date,
  is_training boolean,
  active      boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    m.id,
    m.name,
    CASE
      WHEN coalesce(regexp_replace(coalesce(m.phone, ''), '[^0-9]', '', 'g'), '') = '' THEN NULL
      WHEN length(regexp_replace(m.phone, '[^0-9]', '', 'g')) = 11 THEN
        substr(regexp_replace(m.phone, '[^0-9]', '', 'g'), 1, 3) || '-****-' ||
        right(regexp_replace(m.phone, '[^0-9]', '', 'g'), 4)
      WHEN length(regexp_replace(m.phone, '[^0-9]', '', 'g')) = 10 THEN
        substr(regexp_replace(m.phone, '[^0-9]', '', 'g'), 1, 3) || '-***-' ||
        right(regexp_replace(m.phone, '[^0-9]', '', 'g'), 4)
      ELSE '****' || right(regexp_replace(m.phone, '[^0-9]', '', 'g'), 4)
    END AS phone,
    m.start_date,
    (regexp_replace(coalesce(m.name, ''), '[[:space:]]+', '', 'g') LIKE '%트레이닝%') AS is_training,
    coalesce(m.active, true) AS active
  FROM public.members m
  ORDER BY
    (regexp_replace(coalesce(m.name, ''), '[[:space:]]+', '', 'g') LIKE '%트레이닝%') ASC,
    coalesce(m.active, true) DESC,
    m.name ASC NULLS LAST,
    m.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_preview_members() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_preview_members() TO authenticated;


-- ----------------------------------------------------------------------------
-- 2. [강사 전용] 수강생 화면 요약 미리보기
--    반환 JSON 구조는 public.my_student_summary() 와 완전히 동일합니다.
--      { ok, today, member:{id,name}, registrations[], lessons[],
--        coaching_sessions[], my_requests[] }
--    ※ 조회만 합니다 (STABLE · INSERT/UPDATE/DELETE 없음)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_preview_student_summary(p_member_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_member_id bigint := p_member_id;
  v_today     date   := (now() AT TIME ZONE 'Asia/Seoul')::date;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.' USING ERRCODE = '42501';
  END IF;

  IF v_member_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.members m WHERE m.id = v_member_id
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'not_found',
      'message', '미리 볼 회원을 찾을 수 없어요.'
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'today', to_char(v_today, 'YYYY-MM-DD'),
    'member', (
      SELECT jsonb_build_object('id', m.id, 'name', m.name)
      FROM public.members m
      WHERE m.id = v_member_id
    ),
    'registrations', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'ticket_name', r.ticket_name,
          'total_count', r.total_count,
          'remaining_count', r.remaining_count,
          'start_date', r.start_date,
          'end_date', r.end_date
        )
        ORDER BY (coalesce(r.remaining_count, 0) > 0) DESC, r.end_date ASC NULLS LAST, r.id DESC
      )
      FROM public.registrations r
      WHERE r.member_id = v_member_id
        AND coalesce(r.active, true) = true
    ), '[]'::jsonb),
    'lessons', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', l.id,
          'lesson_date', l.lesson_date,
          'start_time', l.start_time,
          'end_time', l.end_time,
          'lesson_type', l.lesson_type,
          'location', l.location,
          'status', l.status,
          'group_id', l.group_id,
          'is_coaching', coalesce(l.is_coaching, false)
        )
        ORDER BY l.lesson_date ASC, l.start_time ASC
      )
      FROM public.lessons l
      WHERE l.member_id = v_member_id
        AND l.lesson_date >= v_today
        AND coalesce(l.status, 'scheduled') <> 'cancelled'
    ), '[]'::jsonb),
    'coaching_sessions', public._my_coaching_sessions(v_member_id),
    'my_requests', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', q.id,
          'request_type', q.request_type,
          'status', q.status,
          'requested_date', q.requested_date,
          'start_time', q.start_time,
          'end_time', q.end_time,
          'location', q.location,
          'lesson_type', q.lesson_type,
          'ticket_name', (
            SELECT r.ticket_name
            FROM public.registrations r
            WHERE r.id = q.registration_id
          ),
          'memo', q.memo,
          'admin_memo', q.admin_memo,
          'coaching_lesson_id', q.coaching_lesson_id,
          'approved_lesson_id', q.approved_lesson_id,
          'created_at', q.created_at,
          'responded_at', q.responded_at
        )
        ORDER BY q.created_at DESC
      )
      FROM public.lesson_requests q
      WHERE q.member_id = v_member_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_preview_student_summary(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_preview_student_summary(bigint) TO authenticated;


-- ----------------------------------------------------------------------------
-- 3. [강사 전용] 추천인 혜택 탭 미리보기
--    반환 JSON 구조는 public.my_referral_summary() 와 완전히 동일합니다.
--      { ok, member_id, name, phone, referral_code,
--        payout:{...}|null, my_claims[], friends[] }
--    ※ 조회만 합니다. 추천인 코드가 없어도 새로 만들지 않습니다 (NULL 그대로).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_preview_referral_summary(p_member_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_member_id bigint := p_member_id;
  v_member    public.members%ROWTYPE;
  v_payout    public.member_referral_payouts%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_member
  FROM public.members m
  WHERE m.id = v_member_id;

  IF v_member.id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'not_found',
      'message', '미리 볼 회원을 찾을 수 없어요.'
    );
  END IF;

  SELECT * INTO v_payout
  FROM public.member_referral_payouts p
  WHERE p.member_id = v_member_id;

  RETURN jsonb_build_object(
    'ok', true,
    'member_id', v_member_id,
    'name', v_member.name,
    'phone', v_member.phone,
    'referral_code', v_member.referral_code,
    'payout', CASE WHEN v_payout.member_id IS NULL THEN NULL ELSE jsonb_build_object(
      'reward_type', v_payout.reward_type,
      'bank_name', v_payout.bank_name,
      'account_number', v_payout.account_number,
      'account_holder', v_payout.account_holder,
      'updated_at', v_payout.updated_at
    ) END,
    'my_claims', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'referrer_code', c.referrer_code,
          'referrer_name', (SELECT m.name FROM public.members m WHERE m.id = c.referrer_member_id),
          'reward_type', c.reward_type,
          'status', c.status,
          'memo', c.memo,
          'created_at', c.created_at,
          'paid_at', c.paid_at
        )
        ORDER BY c.created_at DESC
      )
      FROM public.referral_claims c
      WHERE c.referee_member_id = v_member_id
    ), '[]'::jsonb),
    'friends', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'referee_name_masked', public.mask_name(c.referee_name),
          'reward_type', c.reward_type,
          'status', c.status,
          'created_at', c.created_at
        )
        ORDER BY c.created_at DESC
      )
      FROM public.referral_claims c
      WHERE c.referrer_member_id = v_member_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_preview_referral_summary(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_preview_referral_summary(bigint) TO authenticated;


-- ----------------------------------------------------------------------------
-- 4. PostgREST 스키마 캐시 새로고침 (새 RPC 가 바로 보이도록)
-- ----------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
