-- ============================================================================
--  2H 프리다이빙 강습관리 v2 — [패치] 추천인 코드 등록 기한: 가입 후 3일 이내 (2027-01-01)
-- ============================================================================
--  ▶ 언제 쓰나요?
--    - supabase_v2_referral_patch.sql (추천인 코드 제도) 을 이미 실행한 Supabase 프로젝트에
--      "추천인 코드는 사이트 가입 후 3일(72시간) 이내에만 등록" 제한을 추가합니다.
--    - 이 파일 하나만 SQL Editor 에서 한 번 실행하면 됩니다. (여러 번 실행해도 안전)
--
--  ▶ 사용 방법
--    1) Supabase 대시보드 → 왼쪽 메뉴 "SQL Editor" → "+ New query"
--    2) 이 파일 내용 전체를 붙여넣기 → 오른쪽 아래 "Run" 한 번
--
--  ▶ 이 패치가 하는 일
--    - public.submit_referral_claim(...) 함수를 CREATE OR REPLACE 로 바꿉니다.
--      · 기준 시각: 지금 로그인한 계정의 사이트 가입 시각
--                   = auth.users.created_at (auth.uid() 계정) + interval '3 days'
--      · now() 가 그 시각을 지나면 아래 JSON 을 돌려주고 등록을 거부합니다.
--          { "ok": false, "code": "signup_window_expired",
--            "message": "가입 후 3일이 지나 추천인 코드를 등록할 수 없어요." }
--      · 그 밖의 기존 로직은 100% 그대로입니다.
--          (로그인 확인 · 회원 연결 확인 · 입력값 검증 · 본인 이름/연락처 일치 확인 ·
--           추천인 코드 유효성 · 본인 코드 금지 · 중복 신청 금지 · 현금 페이백 계좌 필수 ·
--           추천인 보상 방법 스냅샷 복사 · pending 접수)
--    - 프론트엔드(수강생 화면 🎁 추천인 탭)도 같은 기준(auth 계정 created_at + 3일)으로
--      3일이 지나면 입력칸·신청 버튼을 잠그고 안내를 보여줍니다. 이 RPC 는 그 최종 방어선입니다.
--
--  ▶ 참고
--    - 기준은 "회원 등록일(members.created_at)"이 아니라 "사이트 가입 시각(auth.users.created_at)"입니다.
--    - 함수 권한(REVOKE/GRANT)은 기존과 동일하게 다시 지정합니다: authenticated 만 실행 가능.
-- ============================================================================


CREATE OR REPLACE FUNCTION public.submit_referral_claim(
  p_code text,
  p_referee_name text,
  p_referee_phone text,
  p_reward_type text,
  p_bank_name text DEFAULT NULL,
  p_account_number text DEFAULT NULL,
  p_account_holder text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid        uuid := auth.uid();
  v_member_id  bigint;
  v_me         public.members%ROWTYPE;
  v_referrer   public.members%ROWTYPE;
  v_payout     public.member_referral_payouts%ROWTYPE;
  v_code       text := public.normalize_referral_code(p_code);
  v_name       text := nullif(btrim(coalesce(p_referee_name, '')), '');
  v_phone      text := public.normalize_phone(p_referee_phone);
  v_type       text := lower(btrim(coalesce(p_reward_type, '')));
  v_bank       text := nullif(btrim(coalesce(p_bank_name, '')), '');
  v_account    text := nullif(regexp_replace(coalesce(p_account_number, ''), '\s+', '', 'g'), '');
  v_holder     text := nullif(btrim(coalesce(p_account_holder, '')), '');
  v_claim_id   bigint;
  v_signup_at  timestamptz;
BEGIN
  IF v_uid IS NULL OR coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_authenticated', 'message', '로그인이 필요해요.');
  END IF;

  -- [3일 제한] 사이트 가입(auth.users.created_at) 후 3일(72시간)이 지나면 추천인 코드 등록 불가
  SELECT u.created_at INTO v_signup_at FROM auth.users u WHERE u.id = v_uid;

  IF v_signup_at IS NOT NULL AND now() > v_signup_at + interval '3 days' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'signup_window_expired',
      'message', '가입 후 3일이 지나 추천인 코드를 등록할 수 없어요.'
    );
  END IF;

  v_member_id := public._my_member_id();

  IF v_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_linked', 'message', '아직 수강생 정보와 연결되지 않았어요. 먼저 회원 연결을 해주세요.');
  END IF;

  IF v_code IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_input', 'message', '추천인 코드를 입력해주세요.');
  END IF;

  IF v_name IS NULL OR coalesce(v_phone, '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_input', 'message', '본인 이름과 연락처를 모두 입력해주세요.');
  END IF;

  IF length(v_phone) < 10 OR length(v_phone) > 11 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_input', 'message', '연락처를 확인해주세요.');
  END IF;

  IF v_type NOT IN ('giftcard', 'payback') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_input', 'message', '받을 보상 방법을 선택해주세요.');
  END IF;

  IF v_type = 'payback' THEN
    IF v_bank IS NULL OR v_account IS NULL OR v_holder IS NULL THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'bank_required',
        'message', '현금 페이백 선택 시 입금받을 은행·계좌번호·예금주를 모두 입력해 주세요.'
      );
    END IF;
  ELSE
    v_bank := NULL;
    v_account := NULL;
    v_holder := NULL;
  END IF;

  SELECT * INTO v_me FROM public.members m WHERE m.id = v_member_id;

  -- 로그인한 회원 본인의 이름·연락처와 일치하는지 확인
  IF lower(regexp_replace(coalesce(v_me.name, ''), '\s+', '', 'g'))
       <> lower(regexp_replace(v_name, '\s+', '', 'g'))
     OR coalesce(public.normalize_phone(v_me.phone), '') <> v_phone THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'member_mismatch',
      'message', '로그인한 수강생 정보의 이름·전화번호와 일치하지 않아요. 강사에게 등록된 정보를 확인해주세요.'
    );
  END IF;

  SELECT * INTO v_referrer
  FROM public.members m
  WHERE upper(btrim(coalesce(m.referral_code, ''))) = v_code
    AND coalesce(m.active, true) = true
  ORDER BY m.id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_code', 'message', '추천인 코드를 찾을 수 없어요. 코드를 다시 확인해주세요.');
  END IF;

  -- 자기 자신 추천 방지 (본인 회원 / 본인 연락처와 같은 추천인)
  IF v_referrer.id = v_member_id
     OR (
       coalesce(v_referrer.phone, '') <> ''
       AND public.normalize_phone(v_referrer.phone) = v_phone
     ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'self_referral', 'message', '본인 추천인 코드는 사용할 수 없어요.');
  END IF;

  -- 동일 피추천인(회원 / 연락처) 중복 신청 방지
  IF EXISTS (
       SELECT 1 FROM public.referral_claims c
       WHERE c.referee_member_id = v_member_id
         AND c.status <> 'rejected'
     )
     OR EXISTS (
       SELECT 1 FROM public.referral_claims c
       WHERE c.referee_phone = v_phone
         AND c.status <> 'rejected'
     ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_claimed', 'message', '이미 추천인 혜택을 신청했어요. 처리 결과는 아래 신청 내역에서 확인할 수 있어요.');
  END IF;

  SELECT * INTO v_payout
  FROM public.member_referral_payouts p
  WHERE p.member_id = v_referrer.id;

  BEGIN
    INSERT INTO public.referral_claims (
      referrer_member_id, referrer_code,
      referee_member_id, referee_auth_user_id,
      referee_name, referee_phone,
      reward_type, bank_name, account_number, account_holder,
      referrer_reward_type, referrer_bank_name, referrer_account_number, referrer_account_holder,
      status
    ) VALUES (
      v_referrer.id, v_referrer.referral_code,
      v_member_id, v_uid,
      v_name, v_phone,
      v_type, v_bank, v_account, v_holder,
      v_payout.reward_type, v_payout.bank_name, v_payout.account_number, v_payout.account_holder,
      'pending'
    )
    RETURNING id INTO v_claim_id;
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', false, 'code', 'already_claimed', 'message', '이미 추천인 혜택을 신청했어요. 처리 결과는 아래 신청 내역에서 확인할 수 있어요.');
    WHEN check_violation THEN
      RETURN jsonb_build_object('ok', false, 'code', 'invalid_input', 'message', '입력한 내용을 다시 확인해주세요. (현금 페이백은 은행·계좌번호·예금주 필수)');
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'claim_id', v_claim_id,
    'message', '추천인 혜택 신청이 완료되었어요. 정규 과정 첫 강습 출석 확인 후 10,000원을 지급해요.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_referral_claim(text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_referral_claim(text, text, text, text, text, text, text) TO authenticated;
