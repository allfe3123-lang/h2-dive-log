-- =====================================================================
-- 2H 프리다이빙 강습관리 — 누락된 수업 RPC 함수 3종 복구 패치
--   1. public.mark_lesson_attended(p_lesson_id bigint)
--   2. public.change_lesson_status(p_lesson_id bigint, p_status text)
--   3. public.delete_lesson_safe(p_lesson_id bigint)
--
-- 실행 방법: Supabase → SQL Editor → + New query → 전체 붙여넣기 → Run
-- 여러 번 실행해도 안전합니다.
-- =====================================================================

-- 1. 출석 처리 + 수강권 1회 차감
CREATE OR REPLACE FUNCTION public.mark_lesson_attended(p_lesson_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lesson public.lessons%ROWTYPE;
  v_reg    public.registrations%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;

  SELECT *
    INTO v_lesson
    FROM public.lessons
   WHERE id = p_lesson_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '해당 수업을 찾을 수 없습니다.';
  END IF;

  -- 이미 출석 차감된 수업이면 상태만 보장하고 종료
  IF coalesce(v_lesson.status, 'scheduled') = 'attended'
     AND coalesce(v_lesson.count_deducted, false) = true THEN
    RETURN;
  END IF;

  -- 수강권이 연결돼 있고 아직 차감 안 된 경우에만 1회 차감
  IF v_lesson.registration_id IS NOT NULL
     AND coalesce(v_lesson.count_deducted, false) = false THEN
    SELECT *
      INTO v_reg
      FROM public.registrations
     WHERE id = v_lesson.registration_id
       FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION '연결된 수강권을 찾을 수 없습니다.';
    END IF;

    IF coalesce(v_reg.remaining_count, 0) <= 0 THEN
      RAISE EXCEPTION '잔여 수강권 횟수가 0회입니다. 수강권을 확인해 주세요.';
    END IF;

    UPDATE public.registrations
       SET remaining_count = remaining_count - 1
     WHERE id = v_reg.id;

    UPDATE public.lessons
       SET status = 'attended',
           count_deducted = true
     WHERE id = p_lesson_id;
  ELSE
    UPDATE public.lessons
       SET status = 'attended'
     WHERE id = p_lesson_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_lesson_attended(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_lesson_attended(bigint) TO authenticated;

-- 2. 수업 상태 변경 (scheduled / cancelled / absent / attended)
CREATE OR REPLACE FUNCTION public.change_lesson_status(
  p_lesson_id bigint,
  p_status    text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lesson public.lessons%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;

  IF p_status NOT IN ('scheduled', 'cancelled', 'absent', 'attended') THEN
    RAISE EXCEPTION '지원하지 않는 수업 상태입니다: %', p_status;
  END IF;

  IF p_status = 'attended' THEN
    PERFORM public.mark_lesson_attended(p_lesson_id);
    RETURN;
  END IF;

  SELECT *
    INTO v_lesson
    FROM public.lessons
   WHERE id = p_lesson_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '해당 수업을 찾을 수 없습니다.';
  END IF;

  -- 기존에 출석으로 1회 차감됐던 수업을 예정/취소/결석으로 되돌리면 1회 복원
  IF coalesce(v_lesson.count_deducted, false) = true
     AND v_lesson.registration_id IS NOT NULL THEN
    UPDATE public.registrations
       SET remaining_count = LEAST(total_count, coalesce(remaining_count, 0) + 1)
     WHERE id = v_lesson.registration_id;
  END IF;

  UPDATE public.lessons
     SET status = p_status,
         count_deducted = false
   WHERE id = p_lesson_id;
END;
$$;

REVOKE ALL ON FUNCTION public.change_lesson_status(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_lesson_status(bigint, text) TO authenticated;

-- 3. 안전한 수업 삭제 (출석 차감된 수업이면 수강권 1회 복원 후 삭제)
CREATE OR REPLACE FUNCTION public.delete_lesson_safe(p_lesson_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lesson public.lessons%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;

  SELECT *
    INTO v_lesson
    FROM public.lessons
   WHERE id = p_lesson_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF coalesce(v_lesson.count_deducted, false) = true
     AND v_lesson.registration_id IS NOT NULL THEN
    UPDATE public.registrations
       SET remaining_count = LEAST(total_count, coalesce(remaining_count, 0) + 1)
     WHERE id = v_lesson.registration_id;
  END IF;

  DELETE FROM public.lessons
   WHERE id = p_lesson_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_lesson_safe(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_lesson_safe(bigint) TO authenticated;

-- 4. PostgREST 스키마 캐시 즉시 새로고침
NOTIFY pgrst, 'reload schema';

-- =====================================================================
-- 완료! 이제 출석 · 취소 · 결석 · 예정 · 삭제 버튼이 모두 정상 작동합니다.
-- =====================================================================
