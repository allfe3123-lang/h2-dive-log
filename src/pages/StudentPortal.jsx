import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'

const POOL_LOCATIONS = ['시흥', '용인', '일산', '잠실', '성남', '가평', '부천']

const TIME_SLOTS = [
  '07:00', '07:30',
  '08:00', '08:30',
  '09:00', '09:30',
  '10:00', '10:30',
  '11:00', '11:30',
  '12:00', '12:30',
  '13:00', '13:30',
  '14:00', '14:30',
  '15:00', '15:30',
  '16:00', '16:30',
  '17:00', '17:30',
  '18:00', '18:30',
  '19:00', '19:30',
  '20:00',
]

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

const STATUS_LABEL = {
  pending: '대기',
  approved: '승인',
  rejected: '반려',
  cancelled: '취소',
}

function timeText(time) {
  if (!time) return ''
  return String(time).slice(0, 5)
}

function dateLabel(dateString) {
  if (!dateString) return '-'
  const date = new Date(`${dateString}T00:00:00`)
  if (Number.isNaN(date.getTime())) return dateString
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]})`
}

function fullDateLabel(dateString) {
  if (!dateString) return '-'
  const date = new Date(`${dateString}T00:00:00`)
  if (Number.isNaN(date.getTime())) return dateString
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')} (${WEEKDAYS[date.getDay()]})`
}

function formatPhoneInput(value) {
  const digits = String(value).replace(/\D/g, '').slice(0, 11)

  if (digits.length <= 3) return digits
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
  }
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`
}

function initialAuth() {
  const name = sessionStorage.getItem('studentName')
  const phone = sessionStorage.getItem('studentPhone')

  if (name && phone) {
    return { name, phone }
  }

  return null
}

function StudentPortal({ onExit }) {
  const [auth, setAuth] = useState(initialAuth)
  const [portal, setPortal] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [actionLoading, setActionLoading] = useState('')

  const [nameInput, setNameInput] = useState('')
  const [phoneInput, setPhoneInput] = useState('')

  const [lessonForm, setLessonForm] = useState({
    date: '',
    time: '',
    location: '',
    customLocation: '',
    registration_id: '',
    memo: '',
  })
  const [formError, setFormError] = useState('')
  const [formNotice, setFormNotice] = useState('')

  useEffect(() => {
    document.title = 'H2프리다이빙 · 수강생 예약'

    return () => {
      document.title = '강습관리'
    }
  }, [])

  // 로그인/새로고침: 이름 + 전화번호로 본인 확인 후 내 데이터 불러오기
  useEffect(() => {
    if (!auth) return

    let cancelled = false

    async function run() {
      setLoading(true)
      setError('')

      const { data, error: rpcError } = await supabase.rpc(
        'student_login_summary',
        {
          p_name: auth.name,
          p_phone: auth.phone,
        }
      )

      if (cancelled) return

      if (rpcError) {
        console.error(rpcError)
        setError('정보를 불러오지 못했어요. 잠시 후 다시 시도해주세요.')
        setLoading(false)
        return
      }

      if (!data?.ok) {
        sessionStorage.removeItem('studentName')
        sessionStorage.removeItem('studentPhone')
        setAuth(null)
        setPortal(null)
        setError(data?.message || '등록된 수강생 정보를 찾을 수 없어요.')
        setLoading(false)
        return
      }

      setPortal(data)
      setLoading(false)
    }

    run()

    return () => {
      cancelled = true
    }
  }, [auth])

  const refreshPortal = useCallback(async () => {
    if (!auth) return null

    const { data, error: rpcError } = await supabase.rpc(
      'student_login_summary',
      {
        p_name: auth.name,
        p_phone: auth.phone,
      }
    )

    if (rpcError) {
      console.error(rpcError)
      return null
    }

    if (!data?.ok) {
      sessionStorage.removeItem('studentName')
      sessionStorage.removeItem('studentPhone')
      setAuth(null)
      setPortal(null)
      setError(data?.message || '다시 로그인해주세요.')
      return null
    }

    setPortal(data)
    return data
  }, [auth])

  function handleLogin(e) {
    e.preventDefault()

    const name = nameInput.trim()
    const phone = phoneInput.trim()

    if (!name) {
      setError('이름을 입력해주세요.')
      return
    }

    if (!phone) {
      setError('전화번호를 입력해주세요.')
      return
    }

    setError('')
    setNotice('')
    setFormNotice('')
    setFormError('')

    sessionStorage.setItem('studentName', name)
    sessionStorage.setItem('studentPhone', phone)
    setAuth({ name, phone })
  }

  function handleLogout() {
    sessionStorage.removeItem('studentName')
    sessionStorage.removeItem('studentPhone')
    setAuth(null)
    setPortal(null)
    setError('')
    setNotice('')
    setFormNotice('')
    setFormError('')
    setNameInput('')
    setPhoneInput('')
    setLessonForm({
      date: '',
      time: '',
      location: '',
      customLocation: '',
      registration_id: '',
      memo: '',
    })
  }

  async function handleCoachingAction(session) {
    if (!auth) return

    setNotice('')
    setError('')
    setActionLoading(`coaching-${session.id}`)

    let result

    if (session.my_request_id) {
      if (!window.confirm('코칭반 참여 신청을 취소할까요?')) {
        setActionLoading('')
        return
      }

      result = await supabase.rpc('student_cancel_request', {
        p_request_id: session.my_request_id,
        p_name: auth.name,
        p_phone: auth.phone,
      })
    } else {
      result = await supabase.rpc('student_submit_request', {
        p_name: auth.name,
        p_phone: auth.phone,
        p_request_type: 'coaching',
        p_registration_id: null,
        p_requested_date: null,
        p_start_time: null,
        p_end_time: null,
        p_location: null,
        p_lesson_type: null,
        p_memo: null,
        p_coaching_lesson_id: session.id,
      })
    }

    setActionLoading('')

    if (result.error) {
      console.error(result.error)
      setError('처리에 실패했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!result.data?.ok) {
      setError(result.data?.message || '처리에 실패했어요.')
      await refreshPortal()
      return
    }

    await refreshPortal()
    setNotice(result.data.message || '처리되었어요.')
  }

  async function handleCancelRequest(request) {
    if (!auth) return

    const message =
      request.request_type === 'coaching'
        ? '코칭반 참여 신청을 취소할까요?'
        : '강습 신청을 취소할까요?'

    if (!window.confirm(message)) return

    setNotice('')
    setError('')
    setActionLoading(`request-${request.id}`)

    const { data, error: rpcError } = await supabase.rpc(
      'student_cancel_request',
      {
        p_request_id: request.id,
        p_name: auth.name,
        p_phone: auth.phone,
      }
    )

    setActionLoading('')

    if (rpcError) {
      console.error(rpcError)
      setError('처리에 실패했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setError(data?.message || '처리에 실패했어요.')
      return
    }

    await refreshPortal()
    setNotice(data.message || '신청이 취소되었어요.')
  }

  async function handleLessonSubmit(e) {
    e.preventDefault()

    if (!auth) return

    setFormError('')
    setFormNotice('')

    const today = portal?.today || ''
    const location =
      lessonForm.location === '기타'
        ? lessonForm.customLocation.trim()
        : lessonForm.location

    if (!lessonForm.date) {
      setFormError('희망 날짜를 선택해주세요.')
      return
    }

    if (today && lessonForm.date < today) {
      setFormError('오늘 이후 날짜로 선택해주세요.')
      return
    }

    if (!lessonForm.time) {
      setFormError('희망 시간을 선택해주세요.')
      return
    }

    if (!location) {
      setFormError(
        lessonForm.location === '기타'
          ? '풀장 이름을 직접 입력해주세요.'
          : '풀장을 선택해주세요.'
      )
      return
    }

    if (!lessonForm.registration_id) {
      setFormError('사용할 수강권을 선택해주세요.')
      return
    }

    setActionLoading('lesson-submit')

    const { data, error: rpcError } = await supabase.rpc(
      'student_submit_request',
      {
        p_name: auth.name,
        p_phone: auth.phone,
        p_request_type: 'lesson',
        p_registration_id: Number(lessonForm.registration_id),
        p_requested_date: lessonForm.date,
        p_start_time: lessonForm.time,
        p_end_time: null,
        p_location: location,
        p_lesson_type: '개인레슨',
        p_memo: lessonForm.memo.trim() || null,
        p_coaching_lesson_id: null,
      }
    )

    setActionLoading('')

    if (rpcError) {
      console.error(rpcError)
      setFormError('신청에 실패했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setFormError(data?.message || '신청에 실패했어요.')
      return
    }

    setFormNotice(data.message || '강습 신청이 접수되었어요.')
    setLessonForm({
      date: '',
      time: '',
      location: '',
      customLocation: '',
      registration_id: '',
      memo: '',
    })
    await refreshPortal()
  }

  const today = portal?.today || ''

  const registrations = portal?.registrations || []
  const usableTickets = registrations.filter(
    (item) => Number(item.remaining_count || 0) > 0
  )
  const coachingSessions = portal?.coaching_sessions || []
  const myRequests = portal?.my_requests || []
  const lessons = portal?.lessons || []

  const upcomingLessons = [
    ...lessons
      .filter(
        (lesson) =>
          lesson.lesson_date >= today &&
          lesson.status !== 'cancelled' &&
          !lesson.is_coaching
      )
      .map((lesson) => ({
        key: `lesson-${lesson.id}`,
        kind: 'lesson',
        lesson_date: lesson.lesson_date,
        start_time: lesson.start_time,
        end_time: lesson.end_time,
        title: lesson.lesson_type || '강습',
        location: lesson.location,
      })),
    ...coachingSessions
      .filter((session) => session.my_request_id && session.lesson_date >= today)
      .map((session) => ({
        key: `coaching-${session.id}`,
        kind: 'coaching',
        lesson_date: session.lesson_date,
        start_time: session.start_time,
        end_time: session.end_time,
        title: '코칭반',
        location: session.location,
      })),
  ].sort((a, b) =>
    `${a.lesson_date} ${a.start_time || ''}`.localeCompare(
      `${b.lesson_date} ${b.start_time || ''}`
    )
  )

  function canCancelRequest(request) {
    if (request.status === 'pending') return true
    if (request.request_type === 'coaching' && request.status === 'approved') {
      return !request.requested_date || request.requested_date >= today
    }
    return false
  }

  return (
    <div className="student-page">
      <header className="student-topbar">
        <div className="student-topbar-inner">
          <div className="student-brand">
            <span className="student-brand-icon">🤿</span>

            <div>
              <strong>H2프리다이빙</strong>
              <span>수강생 예약 · 코칭반 일정</span>
            </div>
          </div>

          <div className="student-topbar-actions">
            {portal && (
              <button
                type="button"
                className="student-text-button"
                onClick={handleLogout}
              >
                로그아웃
              </button>
            )}

            <button
              type="button"
              className="student-text-button"
              onClick={onExit}
            >
              강사 로그인
            </button>
          </div>
        </div>
      </header>

      <main className="student-main">
        {!portal && (
          <section className="student-login-card">
            <div className="student-login-icon">🏊</div>

            <h1>수강생 확인</h1>

            <p className="student-login-desc">
              강사에게 등록한 <strong>이름</strong>과 <strong>전화번호</strong>를
              입력하면 내 수강권과 예정된 일정을 확인하고 신청할 수 있어요.
            </p>

            <form className="student-login-form" onSubmit={handleLogin}>
              <label className="student-field">
                <span>이름</span>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="예: 홍길동"
                  autoComplete="name"
                />
              </label>

              <label className="student-field">
                <span>전화번호</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={phoneInput}
                  onChange={(e) =>
                    setPhoneInput(formatPhoneInput(e.target.value))
                  }
                  placeholder="010-1234-5678"
                  autoComplete="tel"
                />
              </label>

              {error && <div className="student-error">{error}</div>}

              <button
                type="submit"
                className="student-primary-button"
                disabled={loading}
              >
                {loading ? '확인 중...' : '확인하기'}
              </button>
            </form>

            <p className="student-login-help">
              아직 등록 전이라면 강사(H2프리다이빙)에게 먼저 연락해주세요.
            </p>
          </section>
        )}

        {portal && (
          <>
            <section className="student-hello">
              <div>
                <h1>{portal.member?.name}님, 안녕하세요 👋</h1>
                <p>
                  내 수강권과 다가오는 일정을 확인하고, 코칭반·일반 강습을
                  신청할 수 있어요.
                </p>
              </div>

              <button
                type="button"
                className="student-refresh-button"
                onClick={() => refreshPortal()}
                disabled={loading}
              >
                새로고침
              </button>
            </section>

            {(error || notice) && (
              <div className={error ? 'student-error-banner' : 'student-notice-banner'}>
                {error || notice}
              </div>
            )}

            {/* 내 수강권 */}
            <section className="student-section">
              <div className="student-section-head">
                <h2>🎫 내 수강권</h2>
                <span>{registrations.length}개</span>
              </div>

              {registrations.length === 0 ? (
                <div className="student-empty">
                  등록된 수강권이 없어요. 강사에게 문의해주세요.
                </div>
              ) : (
                <div className="student-ticket-grid">
                  {registrations.map((registration) => {
                    const total = Number(registration.total_count || 0)
                    const remaining = Number(registration.remaining_count || 0)
                    const percent = total > 0 ? Math.min(100, Math.round((remaining / total) * 100)) : 0

                    return (
                      <div
                        key={registration.id}
                        className={`student-ticket-card ${remaining <= 0 ? 'is-empty' : ''}`}
                      >
                        <div className="student-ticket-top">
                          <strong>{registration.ticket_name}</strong>

                          <span
                            className={
                              remaining > 0
                                ? 'student-ticket-state usable'
                                : 'student-ticket-state empty'
                            }
                          >
                            {remaining > 0 ? '사용 가능' : '잔여 없음'}
                          </span>
                        </div>

                        <div className="student-ticket-count">
                          <strong>{remaining}</strong>
                          <span>/ {total}회</span>
                        </div>

                        <div className="student-ticket-bar">
                          <span style={{ width: `${percent}%` }} />
                        </div>

                        <div className="student-ticket-meta">
                          {(registration.start_date || '-') +
                            ' ~ ' +
                            (registration.end_date || '-')}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {/* 코칭반 일정 */}
            <section className="student-section">
              <div className="student-section-head">
                <h2>🤝 코칭반 일정</h2>
                <span>{coachingSessions.length}개</span>
              </div>

              {coachingSessions.length === 0 ? (
                <div className="student-empty">
                  현재 열려 있는 코칭반 일정이 없어요.
                </div>
              ) : (
                <div className="student-coaching-list">
                  {coachingSessions.map((session) => {
                    const capacity = session.max_capacity
                    const enrolled = Number(session.enrolled_count || 0)
                    const isEnrolled = !!session.my_request_id
                    const isFull = capacity != null && enrolled >= capacity && !isEnrolled
                    const percent =
                      capacity != null && capacity > 0
                        ? Math.min(100, Math.round((enrolled / capacity) * 100))
                        : null
                    const busy = actionLoading === `coaching-${session.id}`

                    return (
                      <article
                        key={session.id}
                        className={`student-coaching-card ${isEnrolled ? 'is-enrolled' : ''}`}
                      >
                        <div className="student-coaching-date">
                          <strong>{dateLabel(session.lesson_date)}</strong>
                          <span>
                            {timeText(session.start_time)}
                            {session.end_time
                              ? ` ~ ${timeText(session.end_time)}`
                              : ''}
                          </span>
                        </div>

                        <div className="student-coaching-body">
                          <div className="student-coaching-top">
                            <strong>📍 {session.location || '장소 미정'}</strong>

                            <span
                              className={`student-capacity-text ${isFull ? 'full' : ''}`}
                            >
                              신청 {enrolled}
                              {capacity != null ? ` / ${capacity}명` : '명'}
                            </span>
                          </div>

                          {percent != null && (
                            <div className="student-capacity-bar">
                              <span
                                className={isFull ? 'full' : ''}
                                style={{ width: `${percent}%` }}
                              />
                            </div>
                          )}

                          {session.memo && (
                            <p className="student-coaching-memo">{session.memo}</p>
                          )}

                          <div className="student-coaching-actions">
                            {isEnrolled ? (
                              <>
                                <span className="student-enrolled-badge">
                                  ✓ 신청 완료
                                </span>
                                <button
                                  type="button"
                                  className="student-secondary-button"
                                  onClick={() => handleCoachingAction(session)}
                                  disabled={busy}
                                >
                                  {busy ? '처리 중...' : '신청 취소'}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="student-primary-button small"
                                onClick={() => handleCoachingAction(session)}
                                disabled={busy || isFull}
                              >
                                {busy
                                  ? '처리 중...'
                                  : isFull
                                    ? '정원 마감'
                                    : '참여 신청'}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

            {/* 일반 강습 신청 */}
            <section className="student-section">
              <div className="student-section-head">
                <h2>📅 일반 강습 신청</h2>
                <span>원하는 날짜·시간·풀장으로 신청</span>
              </div>

              <form className="student-request-form" onSubmit={handleLessonSubmit}>
                <div className="student-form-grid">
                  <label className="student-field">
                    <span>
                      희망 날짜 <em>*</em>
                    </span>
                    <input
                      type="date"
                      value={lessonForm.date}
                      min={today || undefined}
                      onChange={(e) =>
                        setLessonForm((prev) => ({
                          ...prev,
                          date: e.target.value,
                        }))
                      }
                    />
                  </label>

                  <label className="student-field">
                    <span>
                      희망 시간 <em>*</em>
                    </span>
                    <select
                      value={lessonForm.time}
                      onChange={(e) =>
                        setLessonForm((prev) => ({
                          ...prev,
                          time: e.target.value,
                        }))
                      }
                    >
                      <option value="">시간 선택</option>
                      {TIME_SLOTS.map((time) => (
                        <option key={time} value={time}>
                          {time}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="student-field">
                    <span>
                      풀장 <em>*</em>
                    </span>
                    <select
                      value={lessonForm.location}
                      onChange={(e) =>
                        setLessonForm((prev) => ({
                          ...prev,
                          location: e.target.value,
                          customLocation:
                            e.target.value === '기타' ? prev.customLocation : '',
                        }))
                      }
                    >
                      <option value="">풀장 선택</option>
                      {POOL_LOCATIONS.map((pool) => (
                        <option key={pool} value={pool}>
                          {pool}
                        </option>
                      ))}
                      <option value="기타">기타 (직접입력)</option>
                    </select>
                  </label>

                  {lessonForm.location === '기타' && (
                    <label className="student-field">
                      <span>
                        풀장 이름 <em>*</em>
                      </span>
                      <input
                        type="text"
                        value={lessonForm.customLocation}
                        onChange={(e) =>
                          setLessonForm((prev) => ({
                            ...prev,
                            customLocation: e.target.value,
                          }))
                        }
                        placeholder="예: 파라다이브 잠실"
                      />
                    </label>
                  )}

                  <label className="student-field">
                    <span>
                      사용할 수강권 <em>*</em>
                    </span>
                    <select
                      value={lessonForm.registration_id}
                      onChange={(e) =>
                        setLessonForm((prev) => ({
                          ...prev,
                          registration_id: e.target.value,
                        }))
                      }
                      disabled={usableTickets.length === 0}
                    >
                      <option value="">
                        {usableTickets.length === 0
                          ? '잔여 횟수가 있는 수강권이 없어요'
                          : '수강권 선택'}
                      </option>
                      {usableTickets.map((registration) => (
                        <option key={registration.id} value={registration.id}>
                          {registration.ticket_name} (잔여{' '}
                          {registration.remaining_count}회)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="student-field student-field-full">
                    <span>메모 (선택)</span>
                    <textarea
                      value={lessonForm.memo}
                      onChange={(e) =>
                        setLessonForm((prev) => ({
                          ...prev,
                          memo: e.target.value,
                        }))
                      }
                      placeholder="예: 오전에 가능해요 / 특정 동작을 연습하고 싶어요"
                    />
                  </label>
                </div>

                {formError && <div className="student-error">{formError}</div>}
                {formNotice && (
                  <div className="student-notice-banner">{formNotice}</div>
                )}

                <div className="student-form-actions">
                  <button
                    type="submit"
                    className="student-primary-button"
                    disabled={
                      actionLoading === 'lesson-submit' ||
                      usableTickets.length === 0
                    }
                  >
                    {actionLoading === 'lesson-submit'
                      ? '신청 중...'
                      : '강습 신청하기'}
                  </button>
                </div>
              </form>
            </section>

            {/* 내 신청 내역 */}
            <section className="student-section">
              <div className="student-section-head">
                <h2>📝 내 신청 내역</h2>
                <span>{myRequests.length}건</span>
              </div>

              {myRequests.length === 0 ? (
                <div className="student-empty">
                  아직 신청한 내역이 없어요.
                </div>
              ) : (
                <div className="student-request-list">
                  {myRequests.map((request) => {
                    const busy = actionLoading === `request-${request.id}`

                    return (
                      <article
                        key={request.id}
                        className={`student-request-card status-${request.status}`}
                      >
                        <div className="student-request-top">
                          <div className="student-request-tags">
                            <span className="student-type-tag">
                              {request.request_type === 'coaching'
                                ? '코칭반'
                                : '일반 강습'}
                            </span>

                            <span
                              className={`student-status-tag ${request.status}`}
                            >
                              {STATUS_LABEL[request.status] || request.status}
                            </span>
                          </div>

                          <span className="student-request-created">
                            {request.created_at
                              ? String(request.created_at)
                                  .slice(0, 10)
                                  .replace(/-/g, '.')
                              : ''}
                          </span>
                        </div>

                        <div className="student-request-info">
                          <strong>
                            {fullDateLabel(request.requested_date)}{' '}
                            {timeText(request.start_time)}
                            {request.end_time
                              ? ` ~ ${timeText(request.end_time)}`
                              : ''}
                          </strong>

                          <span>
                            📍 {request.location || '-'}
                            {request.request_type === 'lesson' &&
                            request.ticket_name
                              ? ` · 🎫 ${request.ticket_name}`
                              : ''}
                          </span>
                        </div>

                        {request.memo && (
                          <div className="student-request-memo">
                            <span>내 메모</span>
                            <p>{request.memo}</p>
                          </div>
                        )}

                        {request.admin_memo && (
                          <div className="student-admin-memo">
                            <span>강사 안내</span>
                            <p>{request.admin_memo}</p>
                          </div>
                        )}

                        {request.status === 'approved' &&
                          request.request_type === 'lesson' && (
                            <div className="student-request-done">
                              ✓ 승인되어 수업 일정에 등록되었어요.
                            </div>
                          )}

                        {canCancelRequest(request) && (
                          <div className="student-request-actions">
                            <button
                              type="button"
                              className="student-secondary-button"
                              onClick={() => handleCancelRequest(request)}
                              disabled={busy}
                            >
                              {busy ? '처리 중...' : '신청 취소'}
                            </button>
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

            {/* 확정된 내 수업 */}
            <section className="student-section">
              <div className="student-section-head">
                <h2>✅ 확정된 내 수업</h2>
                <span>{upcomingLessons.length}건</span>
              </div>

              {upcomingLessons.length === 0 ? (
                <div className="student-empty">
                  예정된 수업이 없어요.
                </div>
              ) : (
                <div className="student-upcoming-list">
                  {upcomingLessons.map((lesson) => (
                    <div key={lesson.key} className="student-upcoming-card">
                      <div className="student-upcoming-date">
                        <strong>{dateLabel(lesson.lesson_date)}</strong>
                        <span>
                          {timeText(lesson.start_time)}
                          {lesson.end_time
                            ? ` ~ ${timeText(lesson.end_time)}`
                            : ''}
                        </span>
                      </div>

                      <div className="student-upcoming-body">
                        <strong>{lesson.title}</strong>
                        <span>📍 {lesson.location || '장소 미정'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <p className="student-foot-note">
              수업 일정 변경이나 문의는 강사(H2프리다이빙)에게 직접 연락해주세요.
            </p>
          </>
        )}
      </main>
    </div>
  )
}

export default StudentPortal
