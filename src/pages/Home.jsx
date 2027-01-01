import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import * as XLSX from 'xlsx'
import {
  addDays,
  getKstDateString,
  weekdayOf,
} from '../utils/kst'
import { isCoachingLesson } from '../utils/coaching'
async function handleFullBackup() {
  try {
    const tables = [
      {
        name: '회원',
        table: 'members',
        columns: {
          id: '회원번호',
          created_at: '등록일시',
          name: '이름',
          phone: '연락처',
          birth_date: '생년월일',
          start_date: '시작일',
          acquisition_channel: '유입경로',
          acquisition_detail: '유입경로 상세',
          memo: '메모',
          member_status: '회원상태',
          active: '활성여부',
        },
      },
      {
        name: '수강권',
        table: 'registrations',
        columns: {
          id: '수강권번호',
          created_at: '등록일시',
          member_id: '회원번호',
          ticket_name: '수강권명',
          total_count: '총 횟수',
          remaining_count: '잔여 횟수',
          start_date: '시작일',
          end_date: '종료일',
          price: '금액',
          payment_method: '결제수단',
          memo: '메모',
          active: '활성여부',
        },
      },
      {
        name: '수업이력',
        table: 'lessons',
        columns: {
          id: '수업번호',
          created_at: '등록일시',
          member_id: '회원번호',
          registration_id: '수강권번호',
          lesson_date: '수업일',
          start_time: '시작시간',
          end_time: '종료시간',
          lesson_type: '수업종류',
          location: '장소',
          status: '수업상태',
          count_deducted: '횟수차감여부',
          memo: '특이사항',
        },
      },
      {
        name: '결제이력',
        table: 'payments',
        columns: {
          id: '결제번호',
          created_at: '등록일시',
          member_id: '회원번호',
          registration_id: '수강권번호',
          payment_date: '결제일',
          amount: '결제금액',
          payment_method: '결제수단',
          payment_status: '결제상태',
          memo: '메모',
        },
      },
      {
        name: '수강권종류',
        table: 'ticket_types',
        columns: {
          id: '수강권종류번호',
          created_at: '등록일시',
          name: '수강권명',
          total_count: '총 횟수',
          price: '금액',
          validity_days: '유효기간(일)',
          memo: '메모',
          active: '활성여부',
        },
      },
    ]

    const workbook = XLSX.utils.book_new()

    for (const item of tables) {
      const { data, error } = await supabase
        .from(item.table)
        .select('*')
        .order('id', { ascending: true })

      if (error) {
        throw error
      }

      // 영어 DB 컬럼명을 한글 제목으로 변경
      const koreanData = (data || []).map((row) => {
        const converted = {}

        Object.entries(item.columns).forEach(([englishKey, koreanKey]) => {
          converted[koreanKey] = row[englishKey] ?? ''
        })

        return converted
      })

      const worksheet = XLSX.utils.json_to_sheet(koreanData)

      // 보기 좋게 열 너비 설정
      worksheet['!cols'] = Object.values(item.columns).map((title) => ({
        wch: Math.max(title.length + 4, 14),
      }))

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        item.name
      )
    }

    const dateText = getKstDateString()

    XLSX.writeFile(
      workbook,
      `강습관리_전체백업_${dateText}.xlsx`
    )

    alert('전체 데이터 백업이 완료되었습니다.')
  } catch (error) {
    console.error(error)
    alert('백업 중 오류가 발생했습니다.')
  }
}
function Home({ members, setPage, pendingRequestCount = 0 }) {
  const [lessons, setLessons] = useState([])
  const [loading, setLoading] = useState(true)
  // 풀장비 수령 체크 저장 중인 lesson id (두 번 눌림 방지)
  const [gearPendingIds, setGearPendingIds] = useState([])

  useEffect(() => {
    loadLessons()
  }, [])

  // 풀장비 수령 체크 (강사용 · 원탭 토글) — 스케줄 화면과 같은 lessons.gear_received
  async function toggleGearReceived(lesson) {
    if (!lesson?.id) return

    const id = String(lesson.id)

    if (gearPendingIds.includes(id)) return

    const nextValue = lesson.gear_received !== true

    const applyLocal = (value) => {
      setLessons((prev) =>
        prev.map((item) =>
          String(item.id) === id ? { ...item, gear_received: value } : item
        )
      )
    }

    setGearPendingIds((prev) => [...prev, id])
    applyLocal(nextValue)

    const { error } = await supabase
      .from('lessons')
      .update({ gear_received: nextValue })
      .eq('id', lesson.id)

    if (error) {
      console.error(error)
      applyLocal(!nextValue)

      const message = String(error.message || '')
      const isColumnError =
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        message.toLowerCase().includes('gear_received')

      if (isColumnError) {
        alert(
          '풀장비 체크는 DB 업데이트가 먼저 필요해요.\nSupabase SQL Editor에서 supabase_v2_lesson_gear_check.sql 을 실행해주세요.'
        )
      } else {
        alert(`풀장비 체크 저장 실패: ${message || '알 수 없는 오류'}`)
      }
    }

    setGearPendingIds((prev) => prev.filter((item) => item !== id))
  }

  function renderGearToggle(lesson) {
    const checked = lesson?.gear_received === true
    const pending = gearPendingIds.includes(String(lesson?.id))

    return (
      <button
        type="button"
        className={`gear-toggle${checked ? ' on' : ''}`}
        aria-pressed={checked}
        aria-label={`${checked ? '받음' : '안 받음'} · 풀장비`}
        title={checked ? '눌러서 체크 해제' : '눌러서 풀장비 받음 체크'}
        disabled={pending}
        onClick={() => toggleGearReceived(lesson)}
      >
        {checked ? '✓ 풀장비' : '☐ 풀장비'}
      </button>
    )
  }

  async function loadLessons() {
    setLoading(true)

    const { data, error } = await supabase
      .from('lessons')
      .select(`
        *,
        members (
          id,
          name
        ),
        registrations!lessons_registration_id_fkey (
          id,
          ticket_name,
          remaining_count,
          total_count
        )
      `)
      .order('lesson_date', { ascending: true })
      .order('start_time', { ascending: true })

    if (error) {
      console.error(error)
      setLoading(false)
      return
    }

    setLessons(data || [])
    setLoading(false)
  }

  function formatTime(time) {
    if (!time) return '-'
    return time.slice(0, 5)
  }

  function getStatusText(status) {
    if (status === 'attended') return '출석'
    if (status === 'cancelled') return '취소'
    if (status === 'absent') return '결석'
    return '예정'
  }

  function getStatusClass(status) {
    if (status === 'attended') {
      return 'lesson-status attended'
    }

    if (status === 'cancelled') {
      return 'lesson-status cancelled'
    }

    if (status === 'absent') {
      return 'lesson-status absent'
    }

    return 'lesson-status scheduled'
  }

  function getPreviousMemo(currentLesson) {
    const previousLessons = lessons
      .filter((item) => {
        if (item.member_id !== currentLesson.member_id) {
          return false
        }

        if (!item.memo) {
          return false
        }

        if (item.lesson_date < currentLesson.lesson_date) {
          return true
        }

        if (
          item.lesson_date === currentLesson.lesson_date &&
          item.start_time &&
          currentLesson.start_time &&
          item.start_time < currentLesson.start_time
        ) {
          return true
        }

        return false
      })
      .sort((a, b) => {
        if (a.lesson_date !== b.lesson_date) {
          return b.lesson_date.localeCompare(a.lesson_date)
        }

        return (b.start_time || '').localeCompare(
          a.start_time || ''
        )
      })

    return previousLessons[0]?.memo || '-'
  }

  const activeMembers = members.filter(
    (member) => member.active !== false
  )

  // '오늘'은 PC/폰 시간대와 상관없이 항상 한국 시간(KST) 기준!
  const today = getKstDateString()

  const todayLessons = lessons.filter(
    (lesson) => lesson.lesson_date === today
  )

  const dayOfWeek = weekdayOf(today)

  const mondayString = addDays(
    today,
    -(dayOfWeek === 0 ? 6 : dayOfWeek - 1)
  )

  const sundayString = addDays(mondayString, 6)

  const weekLessons = lessons.filter(
    (lesson) =>
      lesson.lesson_date >= mondayString &&
      lesson.lesson_date <= sundayString
  )

  const lowRemainingMembers = members.filter((member) => {
    const activeRegistrations =
      member.registrations?.filter(
        (registration) =>
          registration.active !== false &&
          Number(registration.remaining_count || 0) > 0
      ) || []

    if (activeRegistrations.length === 0) {
      return false
    }

    const totalRemaining = activeRegistrations.reduce(
      (sum, registration) =>
        sum + Number(registration.remaining_count || 0),
      0
    )

    return totalRemaining <= 3
  })

  return (
    <>
      <div className="page-header">
        <div>
          <h1>👋 안녕하세요</h1>
          <p>오늘의 수업과 회원 현황을 확인하세요.</p>
        </div>
      </div>

      {pendingRequestCount > 0 && (
        <button
          type="button"
          className="home-request-banner"
          onClick={() => setPage('requests')}
        >
          <span className="home-request-banner-icon">📝</span>

          <span className="home-request-banner-text">
            <strong>수강생 신청 {pendingRequestCount}건이 확인을 기다리고 있어요</strong>
            <small>눌러서 승인 · 조율 · 반려를 처리해주세요</small>
          </span>

          <span className="home-request-banner-arrow">→</span>
        </button>
      )}

      <div className="summary-grid">
        <div className="summary-card">
          <span>📅 오늘 수업</span>
          <strong>{todayLessons.length}</strong>
          <small>건</small>
        </div>

        <div className="summary-card">
          <span>🗓️ 이번 주 수업</span>
          <strong>{weekLessons.length}</strong>
          <small>건</small>
        </div>

        <div className="summary-card">
          <span>👥 활동 회원</span>
          <strong>{activeMembers.length}</strong>
          <small>명</small>
        </div>

        <div className="summary-card">
          <span>🎫 수강권 3회 이하</span>
          <strong>{lowRemainingMembers.length}</strong>
          <small>명</small>
        </div>
      </div>

      <section className="panel home-today-lessons">
        <div className="panel-title member-list-title">
          <h2>⏰ 오늘의 수업</h2>
          <span>{todayLessons.length}건</span>
        </div>

        {loading ? (
          <div className="empty">
            오늘 수업을 불러오는 중...
          </div>
        ) : todayLessons.length === 0 ? (
          <div className="empty">
            오늘 등록된 수업이 없습니다.
          </div>
        ) : (
          <div className="member-table-wrap">
            <table className="member-table">
              <thead>
                <tr>
                  <th>시간</th>
                  <th>회원</th>
                  <th>수업</th>
                  <th>장소</th>
                  <th>수강권</th>
                  <th>상태</th>
                  <th>풀장비</th>
                  <th>직전 특이사항</th>
                </tr>
              </thead>

              <tbody>
                {todayLessons.map((lesson) => {
                  const coachingLesson = isCoachingLesson(lesson)

                  return (
                  <tr
                    key={lesson.id}
                    className={coachingLesson ? 'coaching-row' : undefined}
                  >
                    <td>
  <strong className="home-lesson-time">
    {formatTime(lesson.start_time)}
    <span> ~ </span>
    {formatTime(lesson.end_time)}
  </strong>
</td>

                    <td>
  {coachingLesson ? (
    <span>-</span>
  ) : (
    <button
      type="button"
      className="member-link"
      onClick={() => {
        localStorage.setItem(
          'openMemberId',
          String(lesson.member_id)
        )

        setPage('members')
      }}
    >
      {lesson.members?.name || '-'}
    </button>
  )}
</td>

                    <td>
                      {coachingLesson ? (
                        <span className="coaching-badge">
                          {lesson.lesson_type || '코칭반'}
                        </span>
                      ) : (
                        lesson.lesson_type || '-'
                      )}
                    </td>

                    <td>
                      {lesson.location || '-'}
                    </td>

                    <td>
                      {lesson.registrations?.ticket_name || '-'}
                    </td>

                    <td>
                      <span
                        className={getStatusClass(
                          lesson.status
                        )}
                      >
                        {getStatusText(lesson.status)}
                      </span>
                    </td>

                    <td className="gear-cell">
                      {renderGearToggle(lesson)}
                    </td>

                    <td>
                      {getPreviousMemo(lesson)}
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel home-quick-links">
  <div className="panel-title">
    <h2>🔗 바로가기</h2>
  </div>

  <div className="quick-link-grid">
    <a
      href="https://soomgo.com/profile/users/2024671?quoteId=239766624&from=chatroom"
      target="_blank"
      rel="noreferrer"
      className="quick-link-card soomgo-link"
    >
      <div className="quick-link-icon">💬</div>

      <div>
        <strong>숨고</strong>
        <span>숨고 프로필 바로가기</span>
      </div>

      <span className="quick-link-arrow">↗</span>
    </a>

    <a
      href="https://eos.aidainternational.org/Login"
      target="_blank"
      rel="noreferrer"
      className="quick-link-card aida-link"
    >
      <div className="quick-link-icon">🌊</div>

      <div>
        <strong>AIDA EOS</strong>
        <span>프리다이빙 교육 시스템</span>
      </div>

      <span className="quick-link-arrow">↗</span>
    </a>

    <a
  href="https://www.paradive.co.kr/service/pc/index.php?mode=login&url=/service/pc/page/reservation01.php"
  target="_blank"
  rel="noreferrer"
  className="quick-link-card paradive-link"
>
  <div className="quick-link-icon">🤿</div>

  <div>
    <strong>파라다이브</strong>
    <span>파라다이브 예약 바로가기</span>
  </div>

  <span className="quick-link-arrow">↗</span>
</a>

    <button
      type="button"
      className="quick-link-card student-request-link"
      onClick={() => setPage('requests')}
    >
      <div className="quick-link-icon">📝</div>

      <div>
        <strong>
          수강생 신청
          {pendingRequestCount > 0 && (
            <span className="quick-link-badge">{pendingRequestCount}</span>
          )}
        </strong>
        <span>강습 · 코칭반 신청 확인하기</span>
      </div>

      <span className="quick-link-arrow">→</span>
    </button>

    <a
      href="#/student"
      target="_blank"
      rel="noreferrer"
      className="quick-link-card student-page-link"
    >
      <div className="quick-link-icon">🧑‍🎓</div>

      <div>
        <strong>수강생 페이지</strong>
        <span>수강생용 예약 · 코칭반 화면 열기</span>
      </div>

      <span className="quick-link-arrow">↗</span>
    </a>
  </div>
</section>

<div className="home-backup-section">
  <div>
    <strong>📦 데이터 백업</strong>
    <p>회원, 수강권, 수업, 결제 데이터를 엑셀로 보관합니다.</p>
  </div>

  <button
    type="button"
    className="backup-button"
    onClick={handleFullBackup}
  >
    전체 데이터 백업
  </button>
</div>
    </>
  )
}

export default Home