-- ============================================================================
--  2H 프리다이빙 강습관리 v2 — 강습별 풀장비 수령 체크 패치 (2027-01-01)
-- ============================================================================
--  ▶ 언제 쓰나요?
--    - 강사용 스케줄(강습관리) 화면에서 강습(수강생)별로
--      "풀장비 받았는지"를 원탭으로 체크하려면 한 번 실행하세요.
--    - 이미 v2 를 설치한 프로젝트라면 이 파일 하나만 실행하면 됩니다.
--    - 새 프로젝트(supabase_full_setup.sql) / v2 재설치(supabase_v2_setup.sql)에도
--      같은 컬럼이 이미 들어 있으므로 따로 실행하지 않아도 됩니다.
--
--  ▶ 사용 방법
--    1. Supabase 대시보드 → 왼쪽 메뉴 "SQL Editor" → "New query"
--    2. 이 파일 내용 전체를 붙여넣고 → 오른쪽 아래 "Run" 한 번
--    3. 여러 번 실행해도 안전합니다 (ADD COLUMN IF NOT EXISTS)
--
--  ▶ 이 SQL이 하는 일
--    - lessons 테이블에 gear_received 컬럼을 추가합니다.
--        gear_received : 이 강습(수강생 한 명의 lessons 행)에서
--                        풀장비(대여 장비)를 받았는지 여부 · 기본값 false
--    - 그룹레슨은 수강생마다 lessons 행이 하나씩 있으므로
--      학생별로 따로 체크됩니다. (A는 받음 · B는 개인장비라 미체크)
--    - 강사 전용 항목입니다. lessons 테이블은 이미 is_admin() RLS 정책만 있어서
--      강사(관리자)만 읽고 수정할 수 있고, 수강생·비로그인(anon)은 접근할 수 없습니다.
--      수강생 화면(RPC)에도 이 컬럼은 반환되지 않습니다.
--    - 기존 강습 데이터는 건드리지 않습니다 (모두 false 로 시작 — 필요할 때 다시 체크).
-- ============================================================================

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS gear_received boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.lessons.gear_received IS
  '강사용 · 이 강습에서 풀장비(대여 장비)를 수령했는지 체크 (기본 false)';

-- lessons 접근 권한은 설치 때 만든 is_admin() RLS 정책(lessons_admin_all)을 그대로 씁니다.
-- (정책이 하나도 없는 DB일 때만 같은 정책을 새로 만듭니다 · 이미 있는 정책은 건드리지 않음)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = 'lessons'
  ) THEN
    EXECUTE 'CREATE POLICY "lessons_admin_all" ON public.lessons
               FOR ALL TO authenticated
               USING (public.is_admin())
               WITH CHECK (public.is_admin())';
  END IF;
END $$;

REVOKE ALL ON TABLE public.lessons FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.lessons TO authenticated;

-- 새 컬럼이 PostgREST에 바로 인식되도록 스키마 캐시를 새로고침합니다.
NOTIFY pgrst, 'reload schema';

-- ============================================================================
--  완료!
--
--  ▶ 적용 후 확인
--    1. 강사용 앱 새로고침 (Ctrl+Shift+R)
--    2. 스케줄(강습관리) → 날짜를 눌러 강습 카드에서 "☐ 풀장비" 버튼을 한 번 누르면
--       "✓ 풀장비" 로 바뀌고 바로 저장됩니다.
--    3. 그룹레슨은 수강생마다 따로 체크할 수 있습니다.
-- ============================================================================
