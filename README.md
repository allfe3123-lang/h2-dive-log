# 2H 프리다이빙 강습관리 v2

기존 `instructor-manager`(v1) 원본은 그대로 보존하고, v2 기능을 추가한 버전입니다.

- 강사(관리자) 화면: 홈 · 스케줄 · 회원 · 수강권/결제 + **신청 관리**(강습·코칭반 신청 / **🎁 추천인 혜택**) · **코칭반 일정/신청자 명단**
  - **스케줄 달력**: 수강생 이름 없이 `시간 + 장소(+ 인원/코칭 배지)`만 한 줄에 한 수업씩 표시. 날짜 칸 높이가 내용에 맞게 늘어나 하루에 수업이 2~4개 이상 있어도 여러 줄로 한눈에 보입니다(5개부터는 `+N건`). 이름·수정·삭제는 날짜를 누르면 아래 날짜별 상세에서 확인합니다.
  - **수업 등록/수정**: 폼 맨 위에서 강습생을 검색·선택하고 **`+ 추가`**로 참가자를 한 명씩 추가, `×`로 제거합니다. 참가자별 사용할 수강권은 자동 기본 선택됩니다. 1명이면 개인레슨, 2명 이상이면 자동으로 그룹레슨(같은 `group_id`)으로 저장됩니다. 수정할 때도 같은 참가자 목록에서 추가/제거/수강권 변경이 가능합니다.
  - **회원 상세 › 📝 진도 · 특이사항**: 회원 기본 메모(`members.memo`)와 모든 강습의 특이사항(`lessons.memo`), 직접 남긴 진도 기록(`member_progress_notes`)을 최신순 한 타임라인으로 보여주고 그 자리에서 추가·수정·삭제합니다. 수업 수정 폼의 `진도 · 특이사항` 입력칸도 같은 기록(`lessons.memo`)에 저장됩니다.
  - **결제 내역 삭제·회원 정렬**: `수강권 · 결제` 탭의 결제 내역과 `회원 › 결제 이력` 모두에서 결제 1건을 확인 팝업 후 삭제합니다(연결된 수강권은 그대로 유지 · PC·모바일 모두 1줄 표, 모바일은 가로 스크롤 + 맨 오른쪽 `삭제`/`수정` 버튼). 회원 상세에는 `결제완료 합계`가 표시되고, 어느 화면에서 삭제하든 두 화면이 함께 갱신됩니다. 회원 목록은 `등록일 최신순 · 등록일 오래된순 · 가나다 순`으로 정렬하며 등록일이 비어 있는 회원은 항상 맨 아래로 갑니다.
  - **오늘 날짜는 항상 한국 시간(KST) 기준**: PC·폰 시간대가 UTC 등이어도 홈 `오늘의 수업`, 달력 `오늘` 표시, `이번 달` 결제 조회, 신청일 표시가 모두 한국 날짜로 계산됩니다.
- 수강생 화면: **`#/student`**
  - **탭 3개 (📅 달력 · 📋 내 수업 · 🎁 추천인)** 로 나뉘어 세로로 길게 내리지 않아도 됩니다. 모바일에서는 화면 **하단 고정 탭바**, PC 에서는 상단 탭입니다.
  - **🔔 사이트 내 알림**: 헤더 오른쪽 종 아이콘 + 미읽음 빨간 숫자 배지. 열면 알림 드로어(안 읽음 강조 · KST `YYYY.MM.DD HH:mm` · `모두 읽음`)가 뜨고, 30초마다 새 알림을 확인합니다(새 알림이 오면 달력·내 수업도 자동으로 최신 상태로 갱신).
  - **달력이 가장 먼저** 보입니다 (비로그인도 조회 가능). 달력 칸에는 시간·풀장·인원이 표시됩니다 — 코칭반 `19:00 용인 (1/4)`(현재/정원) · 강습반 `10:00 잠실 (2명)`(인원 정보가 없으면 `(강습)`), **코칭반 = 청록 / 강습반 = 파랑** 색으로 구분되고 달력 위 작은 범례가 있습니다.
  - 날짜를 누르면 그날 일정 카드가 **코칭반 / 강습반** 배지와 함께 바로 나옵니다. **코칭반**은 정원이 남으면 **`참여 신청`** 버튼, **강습반**은 일행끼리만 수강하므로 버튼 대신 “강습반은 일행끼리만 수강할 수 있어요. 조인을 원하시면 강사에게 문의해 주세요.” 안내 배너가 뜹니다.
  - 로그인은 **카카오 / 구글 소셜 로그인** (Supabase Auth, PKCE).
  - 첫 로그인 때 한 번만 **이름 + 전화번호로 수강생 정보를 연결**하면, 이후에는 소셜 로그인만으로 내 수강권·신청 내역이 열립니다.
  - 로그인 후 **📋 내 수업** 탭: 내 수강권(잔여 횟수·유효기간), 예정된 내 수업, 신청 처리 내역(취소 버튼), 일반 강습 신청 폼, 출석·지난 수업 이력
  - 로그인 후 **🎁 추천인** 탭: 내 추천인 코드 보기·복사, 내 보상 받는 방법(모바일 상품권 / 현금 페이백) 저장, 친구 코드 입력하고 혜택 신청
  - **👁️ 강사 미리보기 (읽기 전용)**: 강사(이메일) 계정으로 `#/student` 에 들어오면 상단에 **`👁️ 강사 미리보기`** 바가 나타나고, 회원을 고르면 그 수강생이 보는 화면(3개 탭·수강권·수업·신청·추천인 혜택·🔔 알림)을 그대로 미리 봅니다. 미리보기 중에는 **참가 신청 · 강습 신청 · 취소 · 추천인 혜택 신청/보상 저장 · 알림 읽음 처리**가 DB 호출 없이 `미리보기 모드에서는 실제 신청·변경이 실행되지 않아요.` 안내만 뜹니다. `미리보기 종료` 를 누르면 원래 화면으로 돌아옵니다. (일반 수강생·비로그인 사용자에게는 보이지 않음)

## 1. Supabase 설정

### 1-1. SQL 실행 (한 번만)

- **새 프로젝트**: Supabase 대시보드 → 왼쪽 **SQL Editor** → **New query** → [`supabase_full_setup.sql`](./supabase_full_setup.sql) 내용 전체를 붙여넣고 **Run**
- **이미 v2 를 설치한 프로젝트**: `supabase_v2_social_calendar_patch.sql` 내용만 붙여넣고 **Run** (여러 번 실행해도 안전)
- **추천인 코드 기능 (신규·기존 모두)**: [`supabase_v2_referral_patch.sql`](./supabase_v2_referral_patch.sql) 내용을 한 번 더 붙여넣고 **Run** (여러 번 실행해도 안전 · 새 프로젝트도 이 파일을 한 번 실행해야 추천인 기능이 켜집니다)
- **진도 · 특이사항 직접 기록 (선택)**: [`supabase_v2_progress_patch.sql`](./supabase_v2_progress_patch.sql) 내용을 붙여넣고 **Run** (여러 번 실행해도 안전 · 기존 `is_admin()` 함수가 있는 v2 프로젝트에서 실행). 회원 상세의 `진도 · 특이사항`에서 날짜를 골라 남기는 **직접 진도 기록**(`member_progress_notes` 테이블)이 켜집니다. 이 SQL을 실행하지 않아도 기존 회원 메모와 강습 특이사항은 그대로 보이고 편집되며, 화면에 실행 안내가 표시됩니다.
- 기존 DB 에 `supabase_v2_setup.sql` 을 이미 실행한 상태라면 `supabase_v2_setup.sql` 전체를 다시 실행해도 이 파일과 같은 결과가 됩니다.
- **수강생 달력에서 '트레이닝' 일정 숨김**: [`supabase_v2_hide_training_patch.sql`](./supabase_v2_hide_training_patch.sql) 내용을 붙여넣고 **Run** (여러 번 실행해도 안전 · 기존 데이터는 수정·삭제하지 않음). 이름에 `트레이닝`이 포함된 더미 회원(예: `트레이닝`, `개인 트레이닝`)의 수업은 **강사 화면에는 그대로** 보이고 **수강생 공개 달력(`#/student`)에서는 완전히 숨겨집니다**(그룹수업에 섞여 있어도 그 회원 행과 인원수에서 제외). 이미 입력해 둔 일정도 다시 입력할 필요 없이 자동으로 숨겨집니다.
- **수업 RPC 복구**: [`supabase_v2_lesson_rpcs_fix.sql`](./supabase_v2_lesson_rpcs_fix.sql) 내용을 붙여넣고 **Run** — `mark_lesson_attended` · `change_lesson_status` · `delete_lesson_safe` 함수 3종이 없는 DB에서도 출석·취소·결석·예정·삭제 버튼이 정상 작동합니다.
- **빈 등록일 채우기 (선택)**: [`supabase_v2_backfill_member_dates.sql`](./supabase_v2_backfill_member_dates.sql) 내용을 붙여넣고 **Run** — `members.start_date`(회원 목록 "등록일" / 회원 상세 "최초 등록일")와 `registrations.start_date`(수강권 "시작일")가 **NULL인 행만** 스케줄(`lessons`)의 첫 수업 날짜(`status <> 'cancelled'` 중 가장 이른 `lesson_date`)로 채워집니다. 이미 날짜가 있는 행은 덮어쓰지 않습니다.
- **강사 전용 수강생 화면 미리보기**: [`supabase_v2_admin_preview_patch.sql`](./supabase_v2_admin_preview_patch.sql) 내용을 붙여넣고 **Run** (여러 번 실행해도 안전 · 기존 함수·데이터는 그대로). 강사(`is_admin()`)만 실행할 수 있는 읽기 전용 RPC 3개(`admin_list_preview_members` · `admin_preview_student_summary` · `admin_preview_referral_summary`)를 추가합니다. 일반 수강생·비로그인(anon)이 호출하면 권한 오류로 차단됩니다.
- **수업 삭제·취소 반영 버그 수리 + 수강생 알림 (최신 · 꼭 실행)**: [`supabase_v2_student_tabs_notify_fix.sql`](./supabase_v2_student_tabs_notify_fix.sql) 내용을 붙여넣고 **Run** (여러 번 실행해도 안전). 강사가 수업을 **삭제**하면 그 수업의 승인 신청(`lesson_requests`)이 함께 정리되고, **취소**하면 연결된 신청이 취소로 바뀌며, **일정을 바꾸면** 신청 행의 날짜·시간·장소도 함께 맞춰집니다. 또 승인 · 반려 · 취소 · 일정 변경 · 삭제 때 수강생 알림(`student_notifications`)이 자동으로 쌓이고, 수강생 RPC(`get_my_notifications` · `mark_notifications_read`) 와 강사 미리보기 RPC(`admin_preview_student_notifications`)가 추가됩니다. 예전 삭제 · 취소로 남아 있던 잔여 신청 행도 이 SQL 을 한 번 실행하면 정리됩니다.

이 SQL이 하는 일:

| 항목 | 내용 |
|---|---|
| `lessons` 컬럼 | `is_coaching`(코칭반 여부), `max_capacity`(정원) |
| `lesson_requests` 테이블 | 수강생의 일반 강습 신청(`lesson`)·코칭반 참여 신청(`coaching`) 저장 |
| `members.auth_user_id` | 소셜 로그인 계정(`auth.users.id`)과 회원 1:1 연결 (UNIQUE) |
| `admin_users` + `is_admin()` | 강사 테이블 접근을 관리자(이메일/비밀번호 강사 계정)만으로 제한. 기존 강사 계정은 자동 등록 |
| 수강생 RPC (`authenticated`만) | `link_student_account`, `my_student_summary`, `student_submit_request`, `student_cancel_request` — 모두 `auth.uid()` 기준 |
| 공개 달력 RPC (`anon` 허용) | `get_public_schedule_summary(p_from, p_to)` — 날짜·시간·풀장·참석인원수(+코칭반 정원)만 반환. 이름·연락처·메모·수업 종류 없음 |
| 강사 RPC (`authenticated` + `is_admin()`) | `admin_approve_lesson_request`, `admin_respond_lesson_request` |
| 보안 | 비로그인(anon)·수강생(authenticated) 모두 테이블 직접 접근 불가. 이름+전화번호만으로 조회되던 예전 RPC 4개는 삭제 |
| **추천인 코드** (`supabase_v2_referral_patch.sql`) | `members.referral_code` (2H-XXXXXX 자동 생성·UNIQUE, 기존 회원 백필) · `referral_claims`(추천인 혜택 신청) · `member_referral_payouts`(미리 정해 두는 내 보상 방법) |
| 추천인 RPC (`authenticated`만) | `my_referral_summary`, `save_my_referral_payout`, `submit_referral_claim` (로그인+회원 연결 필요 · 자기 추천·중복 신청 차단 · 페이백 계좌 필수) / 강사 전용 `admin_update_referral_claim` |
| 추천인 보안 | `referral_claims`·`member_referral_payouts` 는 **강사(is_admin())만 직접 조회**. 수강생은 RPC 로 본인 것만, 추천인은 친구 이름 마스킹만 확인(연락처·계좌 비노출) |
| **진도 기록** (`supabase_v2_progress_patch.sql`) | `member_progress_notes` 테이블(회원·날짜·내용, 빈 내용 불가) — 강사(is_admin())만 읽고 쓰기. 기존 `lessons.memo`·`members.memo` 데이터는 건드리지 않고, 화면에서 세 개를 한 타임라인으로 합쳐 보여줍니다 |
| **트레이닝 일정 숨김** (`supabase_v2_hide_training_patch.sql`) | `_is_training_name()`(회원 이름에서 공백을 뺀 값에 `트레이닝` 포함 여부) · 수강생 공개 달력 RPC `get_public_schedule_summary` 와 `_my_coaching_sessions` 에서 해당 회원 일정·신청 인원수 제외. 강사 달력(`Schedule.jsx`)은 그대로 표시 + `트레이닝` 배지·색상으로 구분 |
| **수업 RPC 복구** (`supabase_v2_lesson_rpcs_fix.sql`) | `mark_lesson_attended`(출석 + 수강권 1회 차감) · `change_lesson_status`(예정/취소/결석/출석) · `delete_lesson_safe`(차감된 수업 삭제 시 1회 복원) — 모두 `is_admin()` 확인 |
| **빈 등록일 채우기** (`supabase_v2_backfill_member_dates.sql`) | `members.start_date` · `registrations.start_date` 가 NULL인 행만 `lessons` 의 비취소(`status <> 'cancelled'`) 수업 중 가장 이른 `lesson_date` 로 채움 (이미 있는 값·`end_date`·`birth_date` 는 그대로) |
| **강사 미리보기 RPC** (`supabase_v2_admin_preview_patch.sql`) | `admin_list_preview_members()`(회원 목록 · 연락처는 가운데 마스킹 + 끝 4자리 · 트레이닝 더미는 맨 아래) · `admin_preview_student_summary(p_member_id)`(`my_student_summary()` 와 동일한 JSON 구조) · `admin_preview_referral_summary(p_member_id)`(`my_referral_summary()` 와 동일한 JSON 구조 · 추천인 코드가 없어도 생성·저장 안 함). 세 함수 모두 `is_admin()` 이 아니면 `RAISE EXCEPTION '관리자 권한이 필요합니다.'` 로 차단 · `anon`/`PUBLIC` 에서 EXECUTE 회수 · `authenticated` 에만 부여 · 읽기 전용(STABLE) |
| **삭제·취소 반영 수리 + 수강생 알림** (`supabase_v2_student_tabs_notify_fix.sql`) | `student_notifications` 테이블(본인 SELECT + `is_read`/`read_at` UPDATE · 관리자 ALL · `anon` 차단 RLS) · 트리거: `lesson_requests` pending→approved/rejected 알림, `lessons` 취소(`lesson_cancelled`)·일정 변경(`lesson_updated`)·삭제(`lesson_deleted`, BEFORE DELETE — 그 수업의 승인 신청 행도 함께 삭제) + 취소 시 연결 신청 취소 + 일정 변경 시 신청 일정 동기화 · RPC: `get_my_notifications()` · `mark_notifications_read(p_ids)` · `admin_preview_student_notifications(p_member_id)`(is_admin, 읽기 전용) · `my_student_summary`/`admin_preview_student_summary` 에 `past_lessons`(지난 출석·코칭반 이력) 추가 |

> 기존 데이터(`members`, `registrations`, `lessons`, `ticket_types`, `payments`)는 건드리지 않습니다.
> 관리자 계정을 나중에 추가하려면:
> `INSERT INTO public.admin_users(user_id) SELECT id FROM auth.users WHERE email = '강사이메일';`

### 1-2. 카카오 · 구글 소셜 로그인 설정 (한 번만)

**Supabase** (Authentication → Sign In / Providers)

1. Supabase 가 알려주는 **Callback URL** 을 확인합니다:
   - `https://pcoqxmbvjzxwjpioglcx.supabase.co/auth/v1/callback`
2. **Kakao**: `Authentication → Providers → Kakao` 켜기 → 카카오 디벨로퍼스 앱의 **REST API 키**를 Client ID, **카카오 로그인 → 보안 → Client Secret** 값을 Client Secret 에 입력.
   카카오 디벨로퍼스 → **카카오 로그인** 활성화 → **Redirect URI** 에 위 Supabase Callback URL 등록.
   (카카오 디벨로퍼스 → 제품 설정 → 카카오 로그인 → 동의항목에서 필요 시 이메일/닉네임 설정)
3. **Google**: `Authentication → Providers → Google` 켜기 → Google Cloud Console → **API 및 서비스 → OAuth 동의 화면** 구성 후 **사용자 인증 정보 → OAuth 클라이언트 ID(웹 애플리케이션)** 생성.
   **승인된 리디렉션 URI** 에 위 Supabase Callback URL 등록 → 발급된 Client ID / Client Secret 을 Supabase Google Provider 에 입력.
4. `Authentication → URL Configuration`:
   - **Site URL**: `https://h2-dive-log.vercel.app`
   - **Redirect URLs** 에 `https://h2-dive-log.vercel.app/#/student` 추가
   - (로컬에서 테스트할 때만) `http://localhost:5173/#/student`, `http://127.0.0.1:4173/#/student` 추가

> 앱은 로그인 후 `https://<사이트주소>/#/student` 로 돌아오도록 `redirectTo` 를 보냅니다.
> PKCE 흐름이라 돌아올 때 주소는 `…/?code=…#/student` 이고, supabase-js 가 code 를 교환한 뒤 `code` 만 지워 `#/student` 는 그대로 유지됩니다.

## 2. 실행

```bash
npm install
npm run dev      # 개발 서버
npm run build    # 배포용 빌드 (dist/)
npm run preview  # 빌드 미리보기
npm run lint     # oxlint
```

`.env` (또는 Vercel 환경변수):

```
VITE_SUPABASE_URL=https://<프로젝트>.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

## 3. 사용 흐름

### 강사
1. **회원**에서 신규 수강생을 등록합니다. (전화번호는 수강생 첫 연결에 쓰입니다 · 등록하면 추천인 코드 `2H-XXXXXX` 가 자동으로 붙습니다)
   - 회원 상세의 **📝 진도 · 특이사항**에서 기본 메모(`진도 요약 · 기본 메모`)를 적고, 강습 날짜별 특이사항·직접 진도 기록을 한 타임라인에서 추가·수정·삭제합니다.
2. **스케줄**에서 수업을 등록합니다. 폼 맨 위에서 강습생을 고르고 **`+ 추가`**로 참가자를 쌓은 뒤(`×`로 제거) 날짜·시간·장소를 정합니다. 참가자가 2명 이상이면 자동으로 그룹레슨으로 저장됩니다. 달력에는 `시간 · 장소 · 인원`만 압축되어 보이고, 수강생 페이지 달력에는 시간 · 풀장 · 인원이 그대로 보입니다(코칭반 `19:00 용인 (1/4)` = 현재/정원 · 강습반 `10:00 잠실 (2명)`).
3. **스케줄 → `+ 코칭반 등록`** 으로 날짜·시간·풀장·정원·안내를 등록하면 수강생 달력에 코칭반 일정이 뜹니다 (정원 마감 시 `정원 마감` 표시).
4. 수강생이 보낸 신청은 **신청 관리**에서 확인합니다.
   - **승인**: 날짜·시간·풀장·수업 종류를 확인/수정 후 승인 → 스케줄(`lessons`)에 자동 등록 + 수강생에게 **승인 알림**
   - **조율 메모**: 안내 메모만 남기고 대기 유지 (수강생 화면에 표시)
   - **반려**: 사유 메모와 함께 반려 + 수강생에게 **반려 알림**(사유 포함)
   - 수업을 **삭제**하면 승인으로 만들어진 신청 기록도 함께 사라지고 수강생에게 삭제 알림이, **취소**하면 신청이 취소로 바뀌고 취소 알림이, 날짜·시간·장소를 **수정**하면 변경 알림이 수강생 화면 🔔 에 쌓입니다.
5. **신청 관리 → 🎁 추천인 혜택** 탭에서 추천인 코드로 들어온 혜택 신청을 처리합니다.
   - 각 신청: 신청일 · 추천인(이름/코드) · 피추천인(이름/연락처) · 선택 보상(모바일 상품권 / 현금 페이백 + 은행·계좌번호·예금주, 복사 버튼) · 추천인 보상 · 지급일
   - 상태: **대기 → 출석확인(승인) → 지급완료** / **반려**(사유 메모 필수). 되돌리기도 가능
   - 정규 과정 첫 강습 출석을 확인한 뒤 승인, 실제 10,000원 지급 후 지급완료를 누릅니다.
6. **👁️ 강사 미리보기**: 강사로 로그인한 상태에서 `#/student` 로 들어오면 상단 `👁️ 강사 미리보기` 바에서 회원을 골라 그 수강생이 보는 화면(내 수강권·수업·신청 내역·추천인 혜택)을 그대로 확인합니다. 읽기 전용이라 어떤 신청·취소·저장 버튼을 눌러도 실행되지 않고, `미리보기 종료` 로 돌아옵니다.

### 수강생 (`#/student`)
1. 주소 `…/#/student` 접속 → **로그인 없이도 이번 달 달력**이 바로 보입니다. 달력 칸에는 시간·풀장·인원이 `10:00 잠실 (2명)`(강습반) · `19:00 용인 (1/4)`(코칭반 = 현재/정원) 형태로 표시되고, **코칭반 = 청록 / 강습반 = 파랑** 색으로 구분됩니다 (달력 위 작은 범례).
2. 날짜를 누르면 아래에 그날 일정 카드가 **코칭반 / 강습반** 배지와 함께 바로 나옵니다.
   - **코칭반**: 정원이 남아 있으면 **`참여 신청`** 버튼 (정원이 차면 `정원 마감`). 강사 미리보기(읽기 전용)에서는 눌러도 실제 신청되지 않습니다.
   - **강습반**: 일행끼리만 수강하는 반이라 신청 버튼 없이 안내 배너만 표시 — “강습반은 일행끼리만 수강할 수 있어요. 조인을 원하시면 강사에게 문의해 주세요.”
3. 아직 로그인 전이면 **카카오로 로그인 / Google로 로그인** 모달이 뜨고, 로그인 후에는 하려던 참여 신청으로 자동으로 이어집니다.
4. 첫 로그인(소셜 계정에 수강생 정보가 아직 연결되지 않은 경우)에는 **이름 + 전화번호**로 한 번만 회원 연결을 합니다.
5. 참여 신청:
   - 코칭반 일정 → 카드의 **`참여 신청`** → 확인 후 바로 신청 (정원 내 자동 확정)
   - 일반 강습 → 아래 **일반 강습 신청** 폼(또는 날짜 패널의 `이 날짜로 강습 신청하기 ›`)으로 원하는 날짜·시간·풀장을 신청하고 사용할 **수강권을 선택** (강사 승인 후 확정)
6. 로그인 후에는 탭으로 나뉘어 보입니다 — **📋 내 수업** 탭: 내 수강권(잔여 횟수·유효기간) · 예정된 내 수업 · 신청 처리 내역(취소 버튼) · 일반 강습 신청 폼 · 출석·지난 수업 이력.
7. **🎁 추천인** 탭
   - **내 추천인 코드**(`2H-XXXXXX`) 확인·복사 → 친구에게 전달
   - **내 보상 받는 방법**: 모바일 상품권 / 현금 페이백 택 1 (페이백은 은행·계좌번호·예금주 필수)
   - **추천인 코드 입력하고 혜택 받기**: 친구 코드 + 본인 이름·연락처 + 받을 보상 선택
     - 현금 페이백 선택 시 **입금받을 은행·계좌번호(예금주 포함) 입력 필수** + 본인 명의 확인 체크(필수)
     - 보상: **추천인 · 신규(피추천인) 각 10,000원**, **정규 과정 첫 강습 출석 확인 후 지급**
   - 내 코드로 신청한 친구는 이름 마스킹(예: 김*수)과 진행 상태만 보입니다. (연락처·계좌 비노출)
8. 헤더 오른쪽 **🔔 알림** — 안 읽은 알림 수가 빨간 배지로 표시됩니다. 열면 승인 · 반려 · 수업 취소 · 일정 변경 · 삭제 알림을 최신순으로 보고, 알림을 누르거나 `모두 읽음` 으로 읽음 처리합니다. (30초마다 자동 확인 · 탭을 바꾸거나 앱으로 돌아와도 최신 상태로 다시 불러옴)

### 추천인 코드 제도 규칙 (DB에서 강제)
- 자기 자신 추천 불가 (본인 회원 / 본인 연락처로 신청 차단)
- 같은 피추천인(회원·연락처) 중복 신청 불가 (반려된 뒤에는 다시 신청 가능)
- 현금 페이백은 은행·계좌번호·예금주 없으면 저장 불가
- 신청자 이름·연락처는 로그인한 수강생(회원) 정보와 일치해야 함
- 타인의 계좌번호·연락처는 강사(관리자)만 조회 가능 (RLS)

## 4. 풀장 목록

`시흥 · 용인 · 일산 · 잠실 · 성남 · 가평 · 부천 · 기타(직접입력)` — 스케줄 화면과 동일합니다.
