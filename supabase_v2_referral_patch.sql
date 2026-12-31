-- ============================================================================
--  2H 프리다이빙 강습관리 v2 — [패치] 추천인 코드 · 혜택 신청 (2026-12-30)
-- ============================================================================
--  ▶ 언제 쓰나요?
--    - 이미 supabase_full_setup.sql / supabase_v2_social_calendar_patch.sql 을
--      실행한 Supabase 프로젝트에 "추천인 코드 제도" 기능을 추가합니다.
--    - 이 파일 하나만 SQL Editor 에서 한 번 실행하면 됩니다. (여러 번 실행해도 안전)
--
--  ▶ 사용 방법
--    1) Supabase 대시보드 → 왼쪽 메뉴 "SQL Editor" → "+ New query"
--    2) 이 파일 내용 전체를 붙여넣기 → 오른쪽 아래 "Run" 한 번
--
--  ▶ 이 패치가 하는 일
--    1) members.referral_code — 회원마다 고유 추천인 코드 (2H-XXXXXX, 자동 생성)
--       · 새 회원을 등록하면 자동으로 코드가 붙습니다 (트리거).
--       · 기존 회원 중 코드가 없는 회원도 지금 코드가 자동으로 채워집니다.
--    2) referral_claims — 추천인 코드로 들어온 혜택 신청 (각 10,000원,
--       모바일 상품권 / 현금 페이백 택1, 정규 과정 첫 강습 출석 확인 후 지급)
--       · 자기 자신 추천 불가 (CHECK + RPC 검증)
--       · 같은 피추천인(회원 / 연락처) 중복 신청 불가 (부분 UNIQUE 인덱스)
--       · 현금 페이백 선택 시 은행·계좌번호·예금주 입력 필수 (CHECK + RPC 검증)
--    3) member_referral_payouts — 수강생이 미리 정해 두는 "내 보상 받는 방법"
--       · 친구가 내 코드로 신청하면 그 시점의 설정을 claim 에 복사해 둡니다.
--    4) RLS & 보안
--       · referral_claims / member_referral_payouts : 강사(is_admin())만 조회·수정
--         → 타인의 계좌번호·연락처·이름은 절대 공개 조회되지 않습니다.
--       · 수강생은 SECURITY DEFINER RPC 로만 본인 데이터에 접근합니다:
--           my_referral_summary()      내 코드 · 내 신청 · 내 코드로 온 친구(이름 마스킹)
--           save_my_referral_payout()  내 보상 받는 방법 저장
--           submit_referral_claim()    추천인 코드로 혜택 신청 (로그인·회원 연결 필요)
--       · 강사 전용: admin_update_referral_claim() 상태 변경
--           pending(대기) → approved(출석확인) → paid(지급완료) / rejected(반려)
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. members.referral_code 컬럼 + 코드 생성 도우미
--    - 코드 형식: '2H-' + 헷갈리는 글자(O/0, I/1)를 뺀 영문 대문자·숫자 6자리
--      예) 2H-K7M2QX
-- ----------------------------------------------------------------------------
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS referral_code text;

CREATE OR REPLACE FUNCTION public.normalize_referral_code(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_code IS NULL THEN NULL
    ELSE (
      WITH c AS (
        SELECT upper(regexp_replace(btrim(p_code), '\s+', '', 'g')) AS v
      )
      SELECT CASE
        WHEN v = '' THEN NULL
        WHEN v LIKE '2H-%' THEN v
        WHEN length(v) = 6 THEN '2H-' || v
        ELSE v
      END
      FROM c
    )
  END
$$;

REVOKE ALL ON FUNCTION public.normalize_referral_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.normalize_referral_code(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.generate_referral_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_result   text := '';
  v_i        integer;
BEGIN
  FOR v_i IN 1..6 LOOP
    v_result := v_result || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
  END LOOP;
  RETURN '2H-' || v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_referral_code() FROM PUBLIC, anon, authenticated;


-- 이름 마스킹 (추천인이 내 코드로 온 친구를 볼 때: 김*민)
CREATE OR REPLACE FUNCTION public.mask_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_name IS NULL OR btrim(p_name) = '' THEN ''
    WHEN length(btrim(p_name)) = 1 THEN '*'
    WHEN length(btrim(p_name)) = 2 THEN substr(btrim(p_name), 1, 1) || '*'
    ELSE substr(btrim(p_name), 1, 1)
         || repeat('*', length(btrim(p_name)) - 2)
         || right(btrim(p_name), 1)
  END
$$;

REVOKE ALL ON FUNCTION public.mask_name(text) FROM PUBLIC, anon;


-- ----------------------------------------------------------------------------
-- 2. 회원 추천인 코드 자동 생성 트리거 + 기존 회원 백필 + UNIQUE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.members_set_referral_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code text;
  v_try  integer := 0;
BEGIN
  IF NEW.referral_code IS NOT NULL AND btrim(NEW.referral_code) <> '' THEN
    NEW.referral_code := upper(btrim(NEW.referral_code));
    RETURN NEW;
  END IF;

  LOOP
    v_code := public.generate_referral_code();
    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.members m
      WHERE upper(coalesce(m.referral_code, '')) = v_code
        AND (TG_OP <> 'UPDATE' OR m.id <> NEW.id)
    );

    v_try := v_try + 1;
    IF v_try > 30 THEN
      RAISE EXCEPTION '추천인 코드를 생성하지 못했어요. 다시 시도해주세요.';
    END IF;
  END LOOP;

  NEW.referral_code := v_code;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_members_set_referral_code ON public.members;
CREATE TRIGGER trg_members_set_referral_code
  BEFORE INSERT OR UPDATE ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.members_set_referral_code();

-- 기존 회원 중 추천인 코드가 없는 회원 채우기
DO $$
DECLARE
  v_row  record;
  v_code text;
  v_try  integer;
BEGIN
  FOR v_row IN
    SELECT m.id
    FROM public.members m
    WHERE m.referral_code IS NULL OR btrim(m.referral_code) = ''
    ORDER BY m.id
  LOOP
    v_try := 0;
    LOOP
      v_code := public.generate_referral_code();
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.members m2
        WHERE upper(coalesce(m2.referral_code, '')) = v_code
      );
      v_try := v_try + 1;
      IF v_try > 30 THEN
        RAISE EXCEPTION '추천인 코드 백필에 실패했어요.';
      END IF;
    END LOOP;

    UPDATE public.members
       SET referral_code = v_code
     WHERE id = v_row.id;
  END LOOP;
END;
$$;

-- 코드는 대소문자 구분 없이 유일해야 합니다.
CREATE UNIQUE INDEX IF NOT EXISTS uq_members_referral_code
  ON public.members (upper(referral_code))
  WHERE referral_code IS NOT NULL AND btrim(referral_code) <> '';


-- ----------------------------------------------------------------------------
-- 3. referral_claims — 추천인 혜택 신청
--    · 추천인(referrer) : 코드를 가진 기존 회원
--    · 피추천인(referee) : 그 코드로 혜택을 신청한 로그인 회원
--    · reward_type       : 피추천인(신청자)이 고른 보상 방법
--    · referrer_reward_* : 신청 시점에 추천인이 정해 둔 보상 방법 스냅샷
--    · status            : pending(대기) → approved(출석확인) → paid(지급완료)
--                          / rejected(반려)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_claims (
  id                      bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  referrer_member_id      bigint      NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  referrer_code           text        NOT NULL,
  referee_member_id       bigint      NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  referee_auth_user_id    uuid,
  referee_name            text        NOT NULL,
  referee_phone           text        NOT NULL,          -- 숫자만 (normalize_phone)
  reward_type             text        NOT NULL,          -- 피추천인 보상: 'giftcard' | 'payback'
  bank_name               text,
  account_number          text,
  account_holder          text,
  referrer_reward_type    text,                          -- 추천인 보상: 'giftcard' | 'payback' | null(미설정)
  referrer_bank_name      text,
  referrer_account_number text,
  referrer_account_holder text,
  status                  text        NOT NULL DEFAULT 'pending',
  memo                    text,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  paid_at                 timestamptz,
  CONSTRAINT referral_claims_reward_type_check
    CHECK (reward_type IN ('giftcard', 'payback')),
  CONSTRAINT referral_claims_referrer_reward_type_check
    CHECK (referrer_reward_type IS NULL OR referrer_reward_type IN ('giftcard', 'payback')),
  CONSTRAINT referral_claims_status_check
    CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
  CONSTRAINT referral_claims_no_self_check
    CHECK (referrer_member_id <> referee_member_id),
  -- 현금 페이백 선택 시 은행·계좌번호·예금주 필수
  CONSTRAINT referral_claims_payback_account_check
    CHECK (
      reward_type <> 'payback' OR (
        coalesce(btrim(bank_name), '') <> '' AND
        coalesce(btrim(account_number), '') <> '' AND
        coalesce(btrim(account_holder), '') <> ''
      )
    ),
  CONSTRAINT referral_claims_referrer_payback_account_check
    CHECK (
      referrer_reward_type IS DISTINCT FROM 'payback' OR (
        coalesce(btrim(referrer_bank_name), '') <> '' AND
        coalesce(btrim(referrer_account_number), '') <> '' AND
        coalesce(btrim(referrer_account_holder), '') <> ''
      )
    )
);

CREATE INDEX IF NOT EXISTS idx_referral_claims_referrer
  ON public.referral_claims (referrer_member_id, status);

CREATE INDEX IF NOT EXISTS idx_referral_claims_status
  ON public.referral_claims (status, created_at);

-- 같은 피추천인(회원)은 반려된 신청을 제외하면 1번만 신청할 수 있습니다.
CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_claims_referee_member
  ON public.referral_claims (referee_member_id)
  WHERE status <> 'rejected';

-- 같은 연락처(피추천인)로도 반려된 신청을 제외하면 1번만 신청할 수 있습니다.
CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_claims_referee_phone
  ON public.referral_claims (referee_phone)
  WHERE status <> 'rejected';


-- ----------------------------------------------------------------------------
-- 4. member_referral_payouts — 수강생이 미리 정해 두는 "내 보상 받는 방법"
--    · 내 추천인 코드로 친구가 신청하면, 그 시점의 설정이 claim 에 복사됩니다.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.member_referral_payouts (
  member_id      bigint PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  reward_type    text        NOT NULL,
  bank_name      text,
  account_number text,
  account_holder text,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT member_referral_payouts_reward_type_check
    CHECK (reward_type IN ('giftcard', 'payback')),
  CONSTRAINT member_referral_payouts_payback_account_check
    CHECK (
      reward_type <> 'payback' OR (
        coalesce(btrim(bank_name), '') <> '' AND
        coalesce(btrim(account_number), '') <> '' AND
        coalesce(btrim(account_holder), '') <> ''
      )
    )
);


-- ----------------------------------------------------------------------------
-- 5. RLS · 권한 — 강사(관리자)만 테이블 직접 접근, 수강생은 RPC 로만
--    (타인의 계좌번호·연락처·개인정보가 공개 조회되지 않도록)
-- ----------------------------------------------------------------------------
ALTER TABLE public.referral_claims           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_referral_payouts   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referral_claims_admin_all" ON public.referral_claims;
CREATE POLICY "referral_claims_admin_all"
  ON public.referral_claims
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "member_referral_payouts_admin_all" ON public.member_referral_payouts;
CREATE POLICY "member_referral_payouts_admin_all"
  ON public.member_referral_payouts
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.referral_claims, public.member_referral_payouts FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.referral_claims,
  public.member_referral_payouts
TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.referral_claims_id_seq TO authenticated;


-- ----------------------------------------------------------------------------
-- 6. [수강생용 RPC] 내 추천인 현황 한 번에 불러오기 (auth.uid() 기준)
--    반환: {
--      ok, member_id, name, phone, referral_code,
--      payout: { reward_type, bank_name, account_number, account_holder } | null,
--      my_claims: [ 내가 피추천인으로 신청한 내역 (본인 것만) ],
--      friends:   [ 내 코드로 신청한 친구 (이름 마스킹, 연락처/계좌 없음) ]
--    }
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_referral_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid       uuid := auth.uid();
  v_member_id bigint;
  v_member    public.members%ROWTYPE;
  v_payout    public.member_referral_payouts%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_authenticated', 'message', '로그인이 필요해요.');
  END IF;

  v_member_id := public._my_member_id();

  IF v_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_linked', 'message', '아직 수강생 정보와 연결되지 않았어요.');
  END IF;

  SELECT * INTO v_member FROM public.members m WHERE m.id = v_member_id;
  SELECT * INTO v_payout FROM public.member_referral_payouts p WHERE p.member_id = v_member_id;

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

REVOKE ALL ON FUNCTION public.my_referral_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_referral_summary() TO authenticated;


-- ----------------------------------------------------------------------------
-- 7. [수강생용 RPC] 내 보상 받는 방법 저장 (모바일 상품권 / 현금 페이백)
--    - 현금 페이백 선택 시 은행·계좌번호·예금주 모두 필수
--    - 아직 지급 전(pending/approved)인 내 추천 신청의 추천인 보상 정보도 함께 갱신
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_my_referral_payout(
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
  v_uid       uuid := auth.uid();
  v_member_id bigint;
  v_type      text := lower(btrim(coalesce(p_reward_type, '')));
  v_bank      text := nullif(btrim(coalesce(p_bank_name, '')), '');
  v_account   text := nullif(regexp_replace(coalesce(p_account_number, ''), '\s+', '', 'g'), '');
  v_holder    text := nullif(btrim(coalesce(p_account_holder, '')), '');
BEGIN
  IF v_uid IS NULL OR coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_authenticated', 'message', '로그인이 필요해요.');
  END IF;

  v_member_id := public._my_member_id();

  IF v_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_linked', 'message', '아직 수강생 정보와 연결되지 않았어요.');
  END IF;

  IF v_type NOT IN ('giftcard', 'payback') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_input', 'message', '보상 방법을 선택해주세요.');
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
    -- 모바일 상품권을 고르면 예전에 적어 둔 계좌 정보는 지웁니다.
    v_bank := NULL;
    v_account := NULL;
    v_holder := NULL;
  END IF;

  INSERT INTO public.member_referral_payouts (
    member_id, reward_type, bank_name, account_number, account_holder, updated_at
  ) VALUES (
    v_member_id, v_type, v_bank, v_account, v_holder, now()
  )
  ON CONFLICT (member_id) DO UPDATE SET
    reward_type    = EXCLUDED.reward_type,
    bank_name      = EXCLUDED.bank_name,
    account_number = EXCLUDED.account_number,
    account_holder = EXCLUDED.account_holder,
    updated_at     = now();

  -- 아직 지급 전인 내 추천 신청의 "추천인 보상" 스냅샷 갱신
  UPDATE public.referral_claims
     SET referrer_reward_type    = v_type,
         referrer_bank_name      = v_bank,
         referrer_account_number = v_account,
         referrer_account_holder = v_holder,
         updated_at              = now()
   WHERE referrer_member_id = v_member_id
     AND status IN ('pending', 'approved');

  RETURN jsonb_build_object(
    'ok', true,
    'message', CASE
      WHEN v_type = 'payback' THEN '현금 페이백 받는 방법을 저장했어요.'
      ELSE '모바일 상품권으로 받는 방법을 저장했어요.'
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_my_referral_payout(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_referral_payout(text, text, text, text) TO authenticated;


-- ----------------------------------------------------------------------------
-- 8. [수강생용 RPC] 추천인 코드로 혜택 신청 (로그인 + 회원 연결 필요)
--    - 추천인: 입력한 코드의 주인 (등록된 활성 회원)
--    - 피추천인: 지금 로그인한 회원 (이름·연락처가 회원 정보와 일치해야 함)
--    - 자기 자신 추천 불가 (본인 회원 / 본인 연락처)
--    - 같은 피추천인 중복 신청 불가
--    - 현금 페이백 선택 시 은행·계좌번호·예금주 필수
--    - 추천인이 미리 정해 둔 보상 방법을 referrer_* 에 복사 (미설정이면 null)
-- ----------------------------------------------------------------------------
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
BEGIN
  IF v_uid IS NULL OR coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_authenticated', 'message', '로그인이 필요해요.');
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


-- ----------------------------------------------------------------------------
-- 9. [강사용 RPC] 추천인 혜택 신청 상태 변경 (관리자 전용)
--    · pending(대기) → approved(출석확인) → paid(지급완료)
--    · pending / approved → rejected(반려, 사유 메모 필수)
--    · paid → approved(지급 취소) / rejected → pending(되돌리기)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_referral_claim(
  p_claim_id bigint,
  p_status text,
  p_memo text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_claim public.referral_claims%ROWTYPE;
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_memo   text := nullif(btrim(coalesce(p_memo, '')), '');
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 로그인이 필요합니다.';
  END IF;

  IF v_status NOT IN ('pending', 'approved', 'paid', 'rejected') THEN
    RETURN jsonb_build_object('ok', false, 'message', '허용되지 않는 상태예요.');
  END IF;

  SELECT * INTO v_claim
  FROM public.referral_claims c
  WHERE c.id = p_claim_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', '추천인 혜택 신청 내역을 찾을 수 없어요.');
  END IF;

  IF v_status = 'paid' AND v_claim.status <> 'approved' THEN
    RETURN jsonb_build_object('ok', false, 'message', '출석 확인(승인) 후 지급완료로 변경해주세요.');
  END IF;

  IF v_status = 'rejected' AND v_memo IS NULL AND coalesce(btrim(v_claim.memo), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', '반려 사유를 메모로 남겨주세요.');
  END IF;

  UPDATE public.referral_claims
     SET status     = v_status,
         memo       = coalesce(v_memo, memo),
         paid_at    = CASE WHEN v_status = 'paid' THEN coalesce(paid_at, now()) ELSE NULL END,
         updated_at = now()
   WHERE id = p_claim_id;

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_status,
    'message', CASE v_status
      WHEN 'approved' THEN '출석 확인(승인)으로 변경했어요.'
      WHEN 'paid'     THEN '지급완료로 변경했어요.'
      WHEN 'rejected' THEN '반려 처리했어요.'
      ELSE '대기 상태로 되돌렸어요.'
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_referral_claim(bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_referral_claim(bigint, text, text) TO authenticated;


-- ============================================================================
--  완료! 이제 앱에서:
--    · 수강생 페이지(#/student) → 로그인 후 맨 아래 "🎁 추천인 혜택" 에서
--      내 추천인 코드 확인, 보상 받는 방법 저장, 친구 코드로 혜택 신청
--    · 강사 화면 → 신청 관리 → "🎁 추천인 혜택" 탭에서
--      신청 확인 · 출석확인(승인) · 지급완료 · 반려 처리
-- ============================================================================
