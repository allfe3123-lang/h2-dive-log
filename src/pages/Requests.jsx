import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import Referrals from './Referrals'

const POOL_LOCATIONS = ['시흥', '용인', '일산', '잠실', '성남', '가평', '부천']

const START_TIMES = [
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

const END_TIMES = [
  '10:30', '11:00', '11:30',
  '12:00', '12:30',
  '13:00', '13:30',
  '14:00', '14:30',
  '15:00', '15:30',
  '16:00', '16:30',
  '17:00', '17:30',
  '18:00', '18:30',
  '19:00', '19:30',
  '20:00', '20:30',
  '21:00', '21:30',
  '22:00', '22:30',
  '23:00',
]

const LESSON_TYPES = ['개인레슨', '그룹레슨', '체험수업', '기타']

const STATUS_LABEL = {
  pending: '대기',
  approved: '승인',
  rejected: '반려',
  cancelled: '취소',
}

const FILTERS = [
  { key: 'pending', label: '대기' },
  { key: 'approved', label: '승인' },
  { key: 'rejected', label: '반려' },
  { key: 'cancelled', label: '취소' },
  { key: 'all', label: '전체' },
]

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function timeText(time) {
  if (!time) return ''
  return String(time).slice(0, 5)
}

function computeEndTime(startTime) {
  if (!startTime) return ''

  const [hour, minute] = startTime.split(':').map(Number)
  const endHour = hour + 3

  if (endHour < 24) {
    return `${String(endHour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  }

  return ''
}

function dateLabel(dateString) {
  if (!dateString) return '-'

  const date = new Date(`${dateString}T00:00:00`)
  if (Number.isNaN(date.getTime())) return dateString

  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')} (${WEEKDAYS[date.getDay()]})`
}

function createdLabel(value) {
  if (!value) return '-'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10)

  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function Requests({ refreshPendingCount, setPage }) {
  const [requests, setRequests] = useState([])
  const [members, setMembers] = useState([])
  const [registrations, setRegistrations] = useState([])
  const [lessons, setLessons] = useState([])

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // 상단 섹션: 'lesson' = 일반 강습·코칭반 신청 / 'referral' = 추천인 혜택 신청
  const [section, setSection] = useState('lesson')

  const [filter, setFilter] = useState('pending')
  const [savingId, setSavingId] = useState(null)

  const [approvePanel, setApprovePanel] = useState(null)
  const [approveForm, setApproveForm] = useState({
    lesson_date: '',
    start_time: '',
    end_time: '',
    location: '',
    customLocation: '',
    lesson_type: '개인레슨',
    admin_memo: '',
  })

  const [respondPanel, setRespondPanel] = useState(null)

  useEffect(() => {
    loadAll()
  }, [])

  async function loadAll() {
    setLoading(true)
    setLoadError('')

    const [requestRes, memberRes, registrationRes, lessonRes] =
      await Promise.all([
        supabase
          .from('lesson_requests')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase.from('members').select('id, name, phone'),
        supabase
          .from('registrations')
          .select('id, ticket_name, remaining_count'),
        supabase
          .from('lessons')
          .select(
            'id, lesson_date, start_time, end_time, location, max_capacity, is_coaching'
          ),
      ])

    if (requestRes.error) {
      console.error(requestRes.error)
      setLoadError(
        `신청 목록을 불러오지 못했어요. Supabase SQL Editor에서 supabase_v2_setup.sql을 먼저 실행했는지 확인해주세요. (${requestRes.error.message})`
      )
      setLoading(false)
      return
    }

    if (memberRes.error) console.error(memberRes.error)
    if (registrationRes.error) console.error(registrationRes.error)
    if (lessonRes.error) console.error(lessonRes.error)

    setRequests(requestRes.data || [])
    setMembers(memberRes.data || [])
    setRegistrations(registrationRes.data || [])
    setLessons(lessonRes.data || [])
    setLoading(false)
  }

  const memberMap = useMemo(() => {
    const map = new Map()
    members.forEach((member) => map.set(String(member.id), member))
    return map
  }, [members])

  const registrationMap = useMemo(() => {
    const map = new Map()
    registrations.forEach((registration) =>
      map.set(String(registration.id), registration)
    )
    return map
  }, [registrations])

  const lessonMap = useMemo(() => {
    const map = new Map()
    lessons.forEach((lesson) => map.set(String(lesson.id), lesson))
    return map
  }, [lessons])

  const enriched = useMemo(
    () =>
      requests.map((request) => ({
        ...request,
        member: memberMap.get(String(request.member_id)) || null,
        registration: request.registration_id
          ? registrationMap.get(String(request.registration_id)) || null
          : null,
        coachingLesson: request.coaching_lesson_id
          ? lessonMap.get(String(request.coaching_lesson_id)) || null
          : null,
      })),
    [requests, memberMap, registrationMap, lessonMap]
  )

  const counts = useMemo(() => {
    const result = {
      all: enriched.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      cancelled: 0,
    }

    enriched.forEach((item) => {
      if (result[item.status] !== undefined) {
        result[item.status] += 1
      }
    })

    return result
  }, [enriched])

  const filtered = useMemo(() => {
    const list =
      filter === 'all'
        ? [...enriched]
        : enriched.filter((item) => item.status === filter)

    if (filter === 'pending') {
      // 오래 기다린 신청이 위로
      list.sort((a, b) =>
        String(a.created_at || '').localeCompare(String(b.created_at || ''))
      )
    }

    return list
  }, [enriched, filter])

  function openApprove(request) {
    const start = timeText(request.start_time)
    const requestLocation = request.location || ''
    const isKnownPool = POOL_LOCATIONS.includes(requestLocation)

    setRespondPanel(null)
    setApprovePanel(request.id)
    setApproveForm({
      lesson_date: request.requested_date || '',
      start_time: start,
      end_time: request.end_time
        ? timeText(request.end_time)
        : computeEndTime(start),
      location: isKnownPool
        ? requestLocation
        : requestLocation
          ? '기타'
          : '',
      customLocation: isKnownPool ? '' : requestLocation,
      lesson_type: request.lesson_type || '개인레슨',
      admin_memo: request.admin_memo || '',
    })
  }

  function openRespond(request, mode) {
    setApprovePanel(null)
    setRespondPanel({
      id: request.id,
      mode,
      memo: request.admin_memo || '',
    })
  }

  async function handleApprove(request) {
    const location =
      approveForm.location === '기타'
        ? approveForm.customLocation.trim()
        : approveForm.location

    if (!approveForm.lesson_date) {
      alert('수업 날짜를 확인해주세요.')
      return
    }

    if (!approveForm.start_time) {
      alert('시작 시간을 확인해주세요.')
      return
    }

    if (!location) {
      alert('풀장을 확인해주세요.')
      return
    }

    setSavingId(request.id)

    const { data, error } = await supabase.rpc('admin_approve_lesson_request', {
      p_request_id: request.id,
      p_lesson_date: approveForm.lesson_date,
      p_start_time: approveForm.start_time,
      p_end_time: approveForm.end_time || null,
      p_location: location,
      p_lesson_type: approveForm.lesson_type || '개인레슨',
      p_admin_memo: approveForm.admin_memo.trim() || null,
    })

    setSavingId(null)

    if (error) {
      console.error(error)
      alert(`승인 처리에 실패했어요: ${error.message}`)
      return
    }

    if (!data?.ok) {
      alert(data?.message || '승인 처리에 실패했어요.')
      return
    }

    setApprovePanel(null)
    await loadAll()

    if (refreshPendingCount) refreshPendingCount()

    alert(data.message || '승인 완료! 수업 일정에 추가되었어요.')
  }

  async function handleRespond(request) {
    if (!respondPanel) return

    const memo = respondPanel.memo.trim()
    const memberName = request.member?.name || '수강생'

    if (respondPanel.mode === 'reject') {
      if (!memo) {
        alert('반려 사유를 메모로 남겨주세요.')
        return
      }

      if (!window.confirm(`${memberName}님의 강습 신청을 반려할까요?`)) {
        return
      }
    }

    setSavingId(request.id)

    const { data, error } = await supabase.rpc(
      'admin_respond_lesson_request',
      {
        p_request_id: request.id,
        p_status: respondPanel.mode === 'reject' ? 'rejected' : 'pending',
        p_admin_memo: memo || null,
      }
    )

    setSavingId(null)

    if (error) {
      console.error(error)
      alert(`처리에 실패했어요: ${error.message}`)
      return
    }

    if (!data?.ok) {
      alert(data?.message || '처리에 실패했어요.')
      return
    }

    setRespondPanel(null)
    await loadAll()

    if (refreshPendingCount) refreshPendingCount()

    alert(data.message || '저장되었어요.')
  }

  return (
    <>
      <div className="page-header page-header-row">
        <div>
          <h1>📝 신청 관리</h1>
          <p>
            수강생이 보낸 일반 강습·코칭반 신청과 추천인 혜택 신청을 확인하고
            처리합니다.
          </p>
        </div>
      </div>

      <div className="req-section-tabs" role="tablist" aria-label="신청 관리 구분">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'lesson'}
          className={`req-section-tab ${section === 'lesson' ? 'active' : ''}`}
          onClick={() => setSection('lesson')}
        >
          📝 강습 · 코칭반 신청
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={section === 'referral'}
          className={`req-section-tab ${section === 'referral' ? 'active' : ''}`}
          onClick={() => setSection('referral')}
        >
          🎁 추천인 혜택
        </button>
      </div>

      {section === 'referral' ? (
        <Referrals />
      ) : (
        <>
      <div className="req-tabs">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`req-tab ${filter === item.key ? 'active' : ''}`}
            onClick={() => setFilter(item.key)}
          >
            {item.label}
            <span className="req-tab-count">{counts[item.key]}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <section className="panel">
          <div className="empty">신청 목록을 불러오는 중...</div>
        </section>
      ) : loadError ? (
        <section className="panel">
          <div className="req-load-error">{loadError}</div>
        </section>
      ) : filtered.length === 0 ? (
        <section className="panel">
          <div className="empty">
            {filter === 'pending'
              ? '대기 중인 신청이 없어요.'
              : '해당하는 신청 내역이 없어요.'}
          </div>
        </section>
      ) : (
        <section className="req-list">
          {filtered.map((request) => {
            const isCoaching = request.request_type === 'coaching'
            const busy = savingId === request.id
            const approveOpen = approvePanel === request.id
            const respondOpen = respondPanel?.id === request.id

            return (
              <article
                key={request.id}
                className={`req-card status-${request.status}`}
              >
                <div className="req-card-head">
                  <div className="req-who">
                    <strong>{request.member?.name || '-'}</strong>
                    <span className="req-phone">
                      {request.member?.phone || ''}
                    </span>
                    <span
                      className={`req-type-badge ${isCoaching ? 'coaching' : 'lesson'}`}
                    >
                      {isCoaching ? '코칭반' : '일반 강습'}
                    </span>
                  </div>

                  <span className={`req-status ${request.status}`}>
                    {STATUS_LABEL[request.status] || request.status}
                  </span>
                </div>

                {isCoaching ? (
                  <div className="req-info-grid">
                    <div>
                      <span>코칭반 일정</span>
                      <strong>
                        {dateLabel(request.requested_date)}{' '}
                        {timeText(request.start_time)}
                        {request.end_time
                          ? ` ~ ${timeText(request.end_time)}`
                          : ''}
                      </strong>
                    </div>

                    <div>
                      <span>풀장</span>
                      <strong>{request.location || '-'}</strong>
                    </div>

                    <div>
                      <span>처리</span>
                      <strong>참여 신청 (자동 확정)</strong>
                    </div>
                  </div>
                ) : (
                  <div className="req-info-grid">
                    <div>
                      <span>희망 날짜</span>
                      <strong>{dateLabel(request.requested_date)}</strong>
                    </div>

                    <div>
                      <span>희망 시간</span>
                      <strong>
                        {timeText(request.start_time) || '-'}
                        {request.end_time
                          ? ` ~ ${timeText(request.end_time)}`
                          : ''}
                      </strong>
                    </div>

                    <div>
                      <span>풀장</span>
                      <strong>{request.location || '-'}</strong>
                    </div>

                    <div>
                      <span>수강권</span>
                      <strong>
                        {request.registration?.ticket_name || '-'}
                        {request.registration
                          ? ` (잔여 ${request.registration.remaining_count}회)`
                          : ''}
                      </strong>
                    </div>

                    <div>
                      <span>수업 종류</span>
                      <strong>{request.lesson_type || '개인레슨'}</strong>
                    </div>

                    <div>
                      <span>신청일</span>
                      <strong>{createdLabel(request.created_at)}</strong>
                    </div>
                  </div>
                )}

                {request.memo && (
                  <div className="req-memo">
                    <span>수강생 메모</span>
                    <p>{request.memo}</p>
                  </div>
                )}

                {request.admin_memo && !respondOpen && (
                  <div className="req-admin-memo">
                    <span>강사 안내 메모</span>
                    <p>{request.admin_memo}</p>
                  </div>
                )}

                {!isCoaching && request.status === 'approved' && (
                  <div className="req-approved-note">
                    ✓ 승인 완료 — 수업 일정에 등록되었어요.
                    {setPage && (
                      <button
                        type="button"
                        className="req-link-button"
                        onClick={() => setPage('schedule')}
                      >
                        스케줄에서 보기 →
                      </button>
                    )}
                  </div>
                )}

                {!isCoaching && request.status === 'pending' && (
                  <div className="req-actions">
                    <button
                      type="button"
                      className="req-btn approve"
                      onClick={() =>
                        approveOpen ? setApprovePanel(null) : openApprove(request)
                      }
                      disabled={busy}
                    >
                      {approveOpen ? '승인 닫기' : '✔ 승인'}
                    </button>

                    <button
                      type="button"
                      className={`req-btn adjust ${respondOpen && respondPanel?.mode === 'adjust' ? 'open' : ''}`}
                      onClick={() => openRespond(request, 'adjust')}
                      disabled={busy}
                    >
                      💬 조율 메모
                    </button>

                    <button
                      type="button"
                      className={`req-btn reject ${respondOpen && respondPanel?.mode === 'reject' ? 'open' : ''}`}
                      onClick={() => openRespond(request, 'reject')}
                      disabled={busy}
                    >
                      ✕ 반려
                    </button>
                  </div>
                )}

                {approveOpen && request.status === 'pending' && (
                  <div className="req-action-panel">
                    <h3>✔ 승인 — 수업 일정으로 등록</h3>
                    <p className="req-action-help">
                      날짜·시간·풀장·수업 종류를 확인하거나 수정한 뒤
                      승인해주세요. 승인하면 스케줄에 바로 추가돼요.
                    </p>

                    <div className="member-form req-approve-form">
                      <div className="form-field">
                        <label>
                          수업 날짜 <span className="required">*</span>
                        </label>
                        <input
                          type="date"
                          value={approveForm.lesson_date}
                          onChange={(e) =>
                            setApproveForm((prev) => ({
                              ...prev,
                              lesson_date: e.target.value,
                            }))
                          }
                        />
                      </div>

                      <div className="form-field">
                        <label>수업 종류</label>
                        <select
                          value={approveForm.lesson_type}
                          onChange={(e) =>
                            setApproveForm((prev) => ({
                              ...prev,
                              lesson_type: e.target.value,
                            }))
                          }
                        >
                          {LESSON_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field">
                        <label>
                          시작 시간 <span className="required">*</span>
                        </label>
                        <select
                          value={approveForm.start_time}
                          onChange={(e) => {
                            const value = e.target.value
                            const nextEnd = computeEndTime(value)

                            setApproveForm((prev) => ({
                              ...prev,
                              start_time: value,
                              end_time: nextEnd || prev.end_time,
                            }))
                          }}
                        >
                          <option value="">시작 시간 선택</option>
                          {START_TIMES.map((time) => (
                            <option key={time} value={time}>
                              {time}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field">
                        <label>종료 시간</label>
                        <select
                          value={approveForm.end_time}
                          onChange={(e) =>
                            setApproveForm((prev) => ({
                              ...prev,
                              end_time: e.target.value,
                            }))
                          }
                        >
                          <option value="">종료 시간 선택</option>
                          {END_TIMES.map((time) => (
                            <option key={time} value={time}>
                              {time}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field">
                        <label>
                          풀장 <span className="required">*</span>
                        </label>
                        <select
                          value={approveForm.location}
                          onChange={(e) => {
                            const value = e.target.value

                            setApproveForm((prev) => ({
                              ...prev,
                              location: value,
                              customLocation:
                                value === '기타' ? prev.customLocation : '',
                            }))
                          }}
                        >
                          <option value="">풀장 선택</option>
                          {POOL_LOCATIONS.map((pool) => (
                            <option key={pool} value={pool}>
                              {pool}
                            </option>
                          ))}
                          <option value="기타">기타 (직접입력)</option>
                        </select>

                        {approveForm.location === '기타' && (
                          <input
                            type="text"
                            value={approveForm.customLocation}
                            onChange={(e) =>
                              setApproveForm((prev) => ({
                                ...prev,
                                customLocation: e.target.value,
                              }))
                            }
                            placeholder="풀장 이름을 직접 입력하세요"
                          />
                        )}
                      </div>

                      <div className="form-field">
                        <label>강사 메모 (수강생 화면에 표시)</label>
                        <input
                          type="text"
                          value={approveForm.admin_memo}
                          onChange={(e) =>
                            setApproveForm((prev) => ({
                              ...prev,
                              admin_memo: e.target.value,
                            }))
                          }
                          placeholder="예: 수업 전 10분 도착 부탁드려요"
                        />
                      </div>
                    </div>

                    <div className="req-panel-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setApprovePanel(null)}
                        disabled={busy}
                      >
                        취소
                      </button>

                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => handleApprove(request)}
                        disabled={busy}
                      >
                        {busy ? '승인 중...' : '승인하고 수업 등록'}
                      </button>
                    </div>
                  </div>
                )}

                {respondOpen && (
                  <div className="req-action-panel">
                    <h3>
                      {respondPanel.mode === 'reject'
                        ? '✕ 반려 처리'
                        : '💬 조율 메모 남기기'}
                    </h3>

                    <p className="req-action-help">
                      {respondPanel.mode === 'reject'
                        ? '반려 사유를 적어주세요. 수강생 화면에 그대로 표시돼요.'
                        : '시간 조율 등 안내 메모를 남겨주세요. 신청은 대기 상태로 유지돼요.'}
                    </p>

                    <textarea
                      className="req-memo-input"
                      value={respondPanel.memo}
                      onChange={(e) =>
                        setRespondPanel((prev) => ({
                          ...prev,
                          memo: e.target.value,
                        }))
                      }
                      placeholder={
                        respondPanel.mode === 'reject'
                          ? '예: 해당 시간은 마감되었어요. 다른 시간으로 다시 신청해주세요.'
                          : '예: 11시는 마감이라 12시로 가능하실까요?'
                      }
                    />

                    <div className="req-panel-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setRespondPanel(null)}
                        disabled={busy}
                      >
                        취소
                      </button>

                      <button
                        type="button"
                        className={
                          respondPanel.mode === 'reject'
                            ? 'req-btn reject solid'
                            : 'primary-button'
                        }
                        onClick={() => handleRespond(request)}
                        disabled={busy}
                      >
                        {busy
                          ? '저장 중...'
                          : respondPanel.mode === 'reject'
                            ? '반려하기'
                            : '메모 저장'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </section>
      )}
        </>
      )}
    </>
  )
}

export default Requests
