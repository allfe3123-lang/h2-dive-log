import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import MonthCalendar from '../components/MonthCalendar'
import { getKstDateString, getKstMonthDate } from '../utils/kst'
import {
  DEFAULT_COACHING_CAPACITY,
  coachingCapacityOf,
  isCoachingLesson,
  isTrainingMemberName,
} from '../utils/coaching'
import {
  ETC_POOL_KEY,
  POOL_LOCATIONS,
  poolLocationLabel,
} from '../utils/poolSchedules'

const COACHING_START_TIMES = [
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

const COACHING_END_TIMES = [
  '10:30',
  '11:00', '11:30',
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

const COACHING_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

// 강사 개인 훈련용 더미 회원(이름에 '트레이닝' 포함, 예: '트레이닝')인지 판별합니다.
// 수강생 공개 달력에서는 서버(SQL)가 이 회원의 일정을 숨기고, 강사 달력에서는
// 아래 표시(배지·색상)로 한눈에 구분되도록 합니다.
function isTrainingLesson(lesson) {
  if (!lesson) return false

  const rows = lesson.group_members?.length ? lesson.group_members : [lesson]

  return rows.some((row) =>
    String(row?.members?.name || '')
      .replace(/\s+/g, '')
      .includes('트레이닝')
  )
}

function getWeekdayText(dateString) {
  if (!dateString) return ''
  const date = new Date(`${dateString}T00:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  return COACHING_WEEKDAYS[date.getDay()]
}

// 달력 한 칸에 한눈에 보여줄 최대 수업 줄 수 (초과분은 +N건으로 표시)
const MAX_CALENDAR_EVENTS = 4

const BASE_LESSON_TYPES = ['개인레슨', '체험수업', '기타']

function Schedule({ loadMembers }) {
  const [lessons, setLessons] = useState([])
  const [members, setMembers] = useState([])
  // 풀장비 수령 체크 저장 중인 lesson id (두 번 눌림 방지)
  const [gearPendingIds, setGearPendingIds] = useState([])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingLesson, setEditingLesson] = useState(null)
  // 수정 중인 원본 lessons 행들 (그룹이면 같은 group_id 행 전체)
  const [editingRows, setEditingRows] = useState([])

  const [calendarDate, setCalendarDate] = useState(() => getKstMonthDate())
  const [selectedDate, setSelectedDate] = useState(null)
  const [customLocation, setCustomLocation] = useState(false)

  // 강습생 선택 + 추가 UI 상태
  const [pickMemberId, setPickMemberId] = useState('')
  const [memberSearch, setMemberSearch] = useState('')
  // member_id -> 회원의 전체 수강권 목록
  const [participantRegistrations, setParticipantRegistrations] = useState({})

  const [coachingRequests, setCoachingRequests] = useState([])
  const [allMembers, setAllMembers] = useState([])
  const [showCoachingForm, setShowCoachingForm] = useState(false)
  const [editingCoaching, setEditingCoaching] = useState(null)
  const [customCoachingLocation, setCustomCoachingLocation] = useState(false)
  const [coachingSaving, setCoachingSaving] = useState(false)
  const [coachingForm, setCoachingForm] = useState({
    lesson_date: '',
    start_time: '',
    end_time: '',
    location: '',
    max_capacity: DEFAULT_COACHING_CAPACITY,
    memo: '',
  })

  const [form, setForm] = useState({
    participants: [],
    lesson_date: '',
    start_time: '',
    end_time: '',
    lesson_type: '개인레슨',
    location: '',
    memo: '',
  })
 

  useEffect(() => {
    loadMembers()
    loadLessons()
    loadCoachingRequests()
    loadAllMembers()
  }, [])

  // =========================
  // 회원 불러오기
  // =========================

  async function loadMembers() {
    const { data, error } = await supabase
      .from('members')
      .select('id, name, phone, active')
      .eq('active', true)
      .order('name', { ascending: true })

    if (error) {
      console.error(error)
      return
    }

    setMembers(data || [])
  }

  // =========================
  // 수업 불러오기
  // =========================

  async function loadLessons() {
    setLoading(true)

    const { data, error } = await supabase
      .from('lessons')
      .select(`
        *,
        members (
          id,
          name,
          phone
        ),
        registrations!lessons_registration_id_fkey (
          id,
          ticket_name,
          total_count,
          remaining_count
        )
      `)
      .order('lesson_date', { ascending: true })
      .order('start_time', { ascending: true })

    if (error) {
      console.error(error)

      alert(
        `수업 일정을 불러오지 못했습니다: ${error.message}`
      )
    } else {
      setLessons(data || [])
    }

    setLoading(false)
  }

  // =========================
  // 풀장비 수령 체크 (강사용 · 원탭 토글)
  //   - lessons.gear_received 컬럼에 저장합니다. (기본 false)
  //   - 그룹레슨은 수강생마다 lessons 행이 하나씩 있어 학생별로 따로 체크됩니다.
  //   - 누르면 화면에 먼저 반영하고, 저장 실패 시 되돌립니다.
  // =========================

  // 풀장비 컬럼(SQL 패치)을 아직 만들지 않은 DB에서 나는 에러인지 판별
  function isGearColumnError(error) {
    const message = String(error?.message || '')

    return (
      error?.code === '42703' ||
      error?.code === 'PGRST204' ||
      message.toLowerCase().includes('gear_received')
    )
  }

  function showGearColumnGuide() {
    alert(
      '풀장비 체크는 DB 업데이트가 먼저 필요해요.\nSupabase SQL Editor에서 supabase_v2_lesson_gear_check.sql 을 실행해주세요.'
    )
  }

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

      if (isGearColumnError(error)) {
        showGearColumnGuide()
      } else {
        alert(`풀장비 체크 저장 실패: ${error.message || '알 수 없는 오류'}`)
      }
    }

    setGearPendingIds((prev) => prev.filter((item) => item !== id))
  }

  // 미체크: ☐ 풀장비 (회색 아웃라인) · 체크됨: ✓ 풀장비 (틸 배지)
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
        onClick={(event) => {
          event.stopPropagation()
          toggleGearReceived(lesson)
        }}
      >
        {checked ? '✓ 풀장비' : '☐ 풀장비'}
      </button>
    )
  }

  // =========================
  // 회원 수강권 불러오기
  //   - 잔여 횟수와 상관없이 그 회원의 수강권 전체를 불러옵니다.
  //   - 수정 화면에서 이미 연결된(잔여 0회 포함) 수강권도 그대로 보여주기 위해서입니다.
  // =========================

  async function fetchMemberRegistrations(memberId) {
    const { data, error } = await supabase
      .from('registrations')
      .select('*')
      .eq('member_id', memberId)
      .order('created_at', { ascending: false })

    if (error) {
      console.error(error)
      alert(`회원 수강권을 불러오지 못했습니다: ${error.message}`)
      return null
    }

    return data || []
  }

  // 지금 고를 수 있는 수강권: 사용중 + 잔여 1회 이상.
  // 지금 연결된 수강권이 있으면 잔여가 0이어도 목록에 남겨 둡니다.
  function getSelectableRegistrations(list, currentRegistrationId) {
    const all = list || []
    const available = all.filter(
      (registration) =>
        registration.active !== false &&
        Number(registration.remaining_count || 0) > 0
    )

    if (
      currentRegistrationId &&
      !available.some(
        (registration) =>
          String(registration.id) === String(currentRegistrationId)
      )
    ) {
      const current = all.find(
        (registration) =>
          String(registration.id) === String(currentRegistrationId)
      )

      if (current) {
        return [current, ...available]
      }
    }

    return available
  }

  function getMemberInfo(memberId) {
    return (
      allMembers.find((member) => String(member.id) === String(memberId)) ||
      members.find((member) => String(member.id) === String(memberId)) ||
      null
    )
  }

  function getParticipantName(memberId) {
    return getMemberInfo(memberId)?.name || `회원 ${memberId}`
  }

  function getParticipantPhone(memberId) {
    return getMemberInfo(memberId)?.phone || ''
  }

  // =========================
  // 코칭반 신청자 불러오기
  // =========================

  async function loadCoachingRequests() {
    const { data, error } = await supabase
      .from('lesson_requests')
      .select('*')
      .eq('request_type', 'coaching')
      .in('status', ['pending', 'approved'])
      .order('created_at', { ascending: true })

    if (error) {
      console.error(error)
      return
    }

    setCoachingRequests(data || [])
  }

  async function loadAllMembers() {
    const { data, error } = await supabase
      .from('members')
      .select('id, name, phone')

    if (error) {
      console.error(error)
      return
    }

    setAllMembers(data || [])
  }

  // 코칭반 신청자 중 강사 개인 훈련용 더미 회원('트레이닝')은 정원에서 제외합니다.
  function getCoachingRequestsFor(lessonId) {
    return coachingRequests.filter((request) => {
      if (String(request.coaching_lesson_id) !== String(lessonId)) return false
      if (!['pending', 'approved'].includes(request.status)) return false

      const member = getMemberInfo(request.member_id)
      if (member && isTrainingMemberName(member.name)) return false

      return true
    })
  }

  // =========================
  // 날짜 관련
  // =========================

  function getToday() {
    // 오늘은 항상 한국 시간(KST) 기준
    return getKstDateString()
  }

  function changeMonth(amount) {
    setCalendarDate((prev) => {
      return new Date(
        prev.getFullYear(),
        prev.getMonth() + amount,
        1
      )
    })

    setSelectedDate(null)
  }


  function lessonsForDate(dateString) {
  const dayLessons = lessons.filter(
    (lesson) =>
      lesson.lesson_date === dateString
  )

  const grouped = []
  const seenGroupIds = new Set()

  dayLessons.forEach((lesson) => {
    // 개인레슨
    if (!lesson.group_id) {
      grouped.push({
        ...lesson,
        group_members: [lesson],
      })

      return
    }

    // 이미 처리한 그룹은 건너뜀
    if (seenGroupIds.has(lesson.group_id)) {
      return
    }

    const sameGroup = dayLessons.filter(
      (item) =>
        item.group_id === lesson.group_id
    )

    grouped.push({
      ...lesson,
      group_members: sameGroup,
    })

    seenGroupIds.add(lesson.group_id)
  })

  return grouped
}

  // =========================
  // 수업 등록 / 수정 폼
  // =========================

  function closeLessonForm() {
    setShowForm(false)
    setEditingLesson(null)
    setEditingRows([])

    setForm({
      participants: [],
      lesson_date: '',
      start_time: '',
      end_time: '',
      lesson_type: '개인레슨',
      location: '',
      memo: '',
    })

    setParticipantRegistrations({})
    setPickMemberId('')
    setMemberSearch('')
    setCustomLocation(false)
  }

  function openLessonForm() {
    closeLessonForm()
    setShowCoachingForm(false)
    setEditingCoaching(null)

    const defaultDate = selectedDate || getToday()

    setForm({
      participants: [],
      lesson_date: defaultDate,
      start_time: '',
      end_time: '',
      lesson_type: '개인레슨',
      location: '',
      memo: '',
    })

    setShowForm(true)
  }

  async function openEditForm(lesson) {
    if (isCoachingLesson(lesson)) {
      openCoachingForm(lesson)
      return
    }

    // 같은 group_id 행 전체를 참가자로 불러옵니다 (그룹레슨은 행이 참가자 수만큼 있습니다).
    const baseRow =
      lessons.find((item) => String(item.id) === String(lesson.id)) || lesson

    const groupRows = baseRow.group_id
      ? lessons.filter((item) => item.group_id === baseRow.group_id)
      : [baseRow]

    const sortedRows = [...groupRows].sort(
      (a, b) =>
        String(a.start_time || '').localeCompare(String(b.start_time || '')) ||
        Number(a.id) - Number(b.id)
    )

    // 참가자별로 수강권 전체를 불러옵니다 (잔여 0회인 연결 수강권도 보이게).
    const memberIds = [
      ...new Set(sortedRows.map((row) => String(row.member_id)).filter(Boolean)),
    ]

    const loaded = {}
    await Promise.all(
      memberIds.map(async (memberId) => {
        const data = await fetchMemberRegistrations(memberId)
        if (data !== null) {
          loaded[memberId] = data
        }
      })
    )

    const participants = sortedRows.map((row) => {
      const memberId = String(row.member_id || '')
      const regs = loaded[memberId] || []
      let registrationId = row.registration_id ? String(row.registration_id) : ''

      if (!registrationId) {
        const options = getSelectableRegistrations(regs, null)
        registrationId = options[0] ? String(options[0].id) : ''
      }

      return {
        key: `row-${row.id}`,
        existingId: row.id,
        member_id: memberId,
        registration_id: registrationId,
        gear_received: row.gear_received === true,
      }
    })

    const location = baseRow.location || ''
    const isKnownLocation = POOL_LOCATIONS.includes(location)
    const baseLessonType =
      baseRow.lesson_type === '그룹레슨' || !baseRow.lesson_type
        ? '개인레슨'
        : BASE_LESSON_TYPES.includes(baseRow.lesson_type)
          ? baseRow.lesson_type
          : '기타'

    setEditingLesson(baseRow)
    setEditingRows(sortedRows.map((row) => ({ id: row.id })))
    setParticipantRegistrations(loaded)
    setPickMemberId('')
    setMemberSearch('')
    setCustomLocation(location !== '' && !isKnownLocation)

    setForm({
      participants,
      lesson_date: baseRow.lesson_date || '',
      start_time: baseRow.start_time ? baseRow.start_time.slice(0, 5) : '',
      end_time: baseRow.end_time ? baseRow.end_time.slice(0, 5) : '',
      lesson_type: baseLessonType,
      location,
      memo: baseRow.memo || '',
    })

    setShowCoachingForm(false)
    setEditingCoaching(null)
    setShowForm(true)

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  async function handleAddParticipant() {
    if (!pickMemberId) {
      alert('추가할 강습생을 선택해주세요.')
      return
    }

    if (
      (form.participants || []).some(
        (item) => String(item.member_id) === String(pickMemberId)
      )
    ) {
      alert('이미 추가된 강습생입니다.')
      return
    }

    let regs = participantRegistrations[pickMemberId]

    if (!regs) {
      const data = await fetchMemberRegistrations(pickMemberId)

      if (data === null) {
        return
      }

      regs = data

      setParticipantRegistrations((prev) => ({
        ...prev,
        [pickMemberId]: regs,
      }))
    }

    const options = getSelectableRegistrations(regs, null)
    const defaultRegistrationId = options[0] ? String(options[0].id) : ''

    setForm((prev) => ({
      ...prev,
      participants: [
        ...prev.participants,
        {
          key: `new-${pickMemberId}-${Date.now()}`,
          existingId: null,
          member_id: String(pickMemberId),
          registration_id: defaultRegistrationId,
          gear_received: false,
        },
      ],
    }))

    setPickMemberId('')
    setMemberSearch('')
  }

  function removeParticipant(key) {
    setForm((prev) => ({
      ...prev,
      participants: prev.participants.filter((item) => item.key !== key),
    }))
  }

  function changeParticipantRegistration(key, registrationId) {
    setForm((prev) => ({
      ...prev,
      participants: prev.participants.map((item) =>
        item.key === key ? { ...item, registration_id: registrationId } : item
      ),
    }))
  }

  function changeParticipantGear(key, checked) {
    setForm((prev) => ({
      ...prev,
      participants: prev.participants.map((item) =>
        item.key === key ? { ...item, gear_received: checked } : item
      ),
    }))
  }

  function handleChange(e) {
    const { name, value } = e.target

    if (name === 'start_time') {
      let endTime = ''

      if (value) {
        const [hour, minute] = value.split(':').map(Number)

        const endHour = hour + 3

        if (endHour < 24) {
          endTime = `${String(endHour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
        }
      }

      setForm((prev) => ({
        ...prev,
        start_time: value,
        end_time: endTime,
      }))

      return
    }

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  async function handleSave(e) {
    e.preventDefault()

    const participants = form.participants || []

    /* =========================
       공통 검수
    ========================= */

    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.lesson_date || '')) {
      alert('수업 날짜를 선택해주세요.')
      return
    }

    if (!form.start_time) {
      alert('시작 시간을 입력해주세요.')
      return
    }

    if (
      pickMemberId &&
      !participants.some((item) => String(item.member_id) === String(pickMemberId))
    ) {
      alert('선택한 강습생이 아직 추가되지 않았습니다. "+ 추가" 버튼을 눌러주세요.')
      return
    }

    if (participants.length === 0) {
      alert('강습생을 1명 이상 추가해주세요.')
      return
    }

    const missingRegistration = participants.find((item) => !item.registration_id)

    if (missingRegistration) {
      alert(
        `${getParticipantName(missingRegistration.member_id)}님의 사용할 수강권을 선택해주세요.`
      )
      return
    }

    // 참가자가 2명 이상이면 자동으로 그룹레슨, 1명이면 개인(또는 선택한 종류)
    const isGroupLesson = participants.length >= 2

    const effectiveLessonType = isGroupLesson
      ? '그룹레슨'
      : form.lesson_type === '그룹레슨' || !form.lesson_type
        ? '개인레슨'
        : form.lesson_type

    const lessonData = {
      lesson_date: form.lesson_date,
      start_time: form.start_time,
      end_time: form.end_time || null,
      lesson_type: effectiveLessonType,
      location: form.location ? form.location.trim() : null,
      memo: form.memo && form.memo.trim() ? form.memo.trim() : null,
    }

    setSaving(true)

    try {
      /* =========================
         기존 수업 수정
         - 유지 참가자: 행 업데이트
         - 추가 참가자: 새 행 삽입 (같은 group_id)
         - 제거 참가자: delete_lesson_safe 로 삭제(차감된 수강권 자동 복원)
      ========================= */
      if (editingLesson) {
        const originalIds = editingRows.map((row) => String(row.id))
        const keptParticipants = participants.filter((item) => item.existingId)
        const addedParticipants = participants.filter((item) => !item.existingId)
        const keptIds = keptParticipants.map((item) => String(item.existingId))
        const removedIds = originalIds.filter((id) => !keptIds.includes(id))

        const targetGroupId = isGroupLesson
          ? editingLesson.group_id || crypto.randomUUID()
          : null

        for (const item of keptParticipants) {
          const { error } = await supabase
            .from('lessons')
            .update({
              ...lessonData,
              registration_id: Number(item.registration_id),
              group_id: targetGroupId,
              gear_received: item.gear_received === true,
            })
            .eq('id', item.existingId)

          if (error) throw error
        }

        if (addedParticipants.length > 0) {
          const rows = addedParticipants.map((item) => ({
            ...lessonData,
            member_id: Number(item.member_id),
            registration_id: Number(item.registration_id),
            group_id: targetGroupId,
            status: 'scheduled',
            count_deducted: false,
            is_coaching: false,
            gear_received: item.gear_received === true,
          }))

          const { error } = await supabase.from('lessons').insert(rows)

          if (error) throw error
        }

        for (const id of removedIds) {
          const { error } = await supabase.rpc('delete_lesson_safe', {
            p_lesson_id: Number(id),
          })

          if (error) throw error
        }
      } else if (isGroupLesson) {
        /* =========================
           그룹레슨 신규등록 (참가자 2명 이상)
        ========================= */
        const groupId = crypto.randomUUID()

        const groupLessonRows = participants.map((item) => ({
          ...lessonData,
          member_id: Number(item.member_id),
          registration_id: Number(item.registration_id),
          group_id: groupId,
          status: 'scheduled',
          count_deducted: false,
          gear_received: item.gear_received === true,
        }))

        const { error } = await supabase.from('lessons').insert(groupLessonRows)

        if (error) throw error
      } else {
        /* =========================
           개인레슨 신규등록 (참가자 1명)
        ========================= */
        const participant = participants[0]

        const { error } = await supabase.from('lessons').insert([
          {
            ...lessonData,
            member_id: Number(participant.member_id),
            registration_id: Number(participant.registration_id),
            group_id: null,
            status: 'scheduled',
            count_deducted: false,
            gear_received: participant.gear_received === true,
          },
        ])

        if (error) throw error
      }

      /* =========================
         저장 성공
      ========================= */
      closeLessonForm()

      await loadLessons()
    } catch (error) {
      console.error(error)

      if (isGearColumnError(error)) {
        showGearColumnGuide()
      } else {
        alert(`수업 저장 실패: ${error.message || '알 수 없는 오류'}`)
      }
    } finally {
      setSaving(false)
    }
  }


  // =========================
  // 출석 처리
  // =========================

 async function markAttended(lesson) {
  const memberName =
    lesson.members?.name || '회원'

  const ok = window.confirm(
    `${memberName}님 수업을 출석 처리하고 수강권을 1회 차감할까요?`
  )

  if (!ok) return

  const { error } = await supabase.rpc(
    'mark_lesson_attended',
    {
      p_lesson_id: lesson.id,
    }
  )

  if (error) {
    console.error(error)

    alert(
      `출석 처리 실패: ${error.message}`
    )

    return
  }

  await loadLessons()

  if (loadMembers) {
    await loadMembers()
  }
}

  // =========================
  // 취소 / 결석 처리
  // =========================

  async function changeStatus(
    lesson,
    status
  ) {
    const memberName =
      lesson.members?.name || '회원'

    const statusName =
      status === 'cancelled'
        ? '취소'
        : status === 'absent'
          ? '결석'
          : '예정'

    const ok = window.confirm(
      `${memberName}님 수업을 ${statusName} 처리할까요?`
    )

    if (!ok) return

    const { error } = await supabase.rpc(
      'change_lesson_status',
      {
        p_lesson_id: lesson.id,
        p_status: status,
      }
    )

    if (error) {
      console.error(error)

      alert(
        `상태 변경 실패: ${error.message}`
      )

      return
    }

   await loadLessons()

if (loadMembers) {
  await loadMembers()
}
  }

  async function deleteLesson(lesson) {
  const memberName =
    lesson.members?.name || '회원'

  let message = isCoachingLesson(lesson)
    ? `코칭반 ${lesson.lesson_date} 일정을 삭제할까요?\n\n신청자 명단도 함께 삭제됩니다.`
    : `${memberName}님의 ${lesson.lesson_date} 수업을 삭제할까요?`

  if (lesson.count_deducted) {
    message +=
      '\n\n출석 처리된 수업이므로 차감된 수강권 1회도 복원됩니다.'
  }

  const ok = window.confirm(message)

  if (!ok) return

  const { error } = await supabase.rpc(
    'delete_lesson_safe',
    {
      p_lesson_id: lesson.id,
    }
  )

  if (error) {
    console.error(error)
    alert(`수업 삭제 실패: ${error.message}`)
    return
  }

  alert('수업이 삭제되었습니다.')

  await loadLessons()
  await loadCoachingRequests()
}

  // =========================
  // 코칭반 일정 (신청자 명단 포함)
  // =========================

  function openCoachingForm(lesson = null) {
    setShowForm(false)
    setEditingLesson(null)

    if (lesson) {
      const location = lesson.location || ''
      const knownLocation = POOL_LOCATIONS.includes(location)

      setEditingCoaching(lesson)
      setCustomCoachingLocation(location !== '' && !knownLocation)
      setCoachingForm({
        lesson_date: lesson.lesson_date || '',
        start_time: lesson.start_time ? lesson.start_time.slice(0, 5) : '',
        end_time: lesson.end_time ? lesson.end_time.slice(0, 5) : '',
        location: knownLocation ? location : location ? '기타' : '',
        max_capacity: lesson.max_capacity ?? DEFAULT_COACHING_CAPACITY,
        memo: lesson.memo || '',
      })
    } else {
      setEditingCoaching(null)
      setCustomCoachingLocation(false)
      setCoachingForm({
        lesson_date: selectedDate || getToday(),
        start_time: '',
        end_time: '',
        location: '',
        max_capacity: DEFAULT_COACHING_CAPACITY,
        memo: '',
      })
    }

    setShowCoachingForm(true)

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  function closeCoachingForm() {
    setShowCoachingForm(false)
    setEditingCoaching(null)
    setCustomCoachingLocation(false)
  }

  function handleCoachingChange(e) {
    const { name, value } = e.target

    if (name === 'start_time') {
      let endTime = ''

      if (value) {
        const [hour, minute] = value.split(':').map(Number)
        const endHour = hour + 3

        if (endHour < 24) {
          endTime = `${String(endHour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
        }
      }

      setCoachingForm((prev) => ({
        ...prev,
        start_time: value,
        end_time: endTime || prev.end_time,
      }))

      return
    }

    setCoachingForm((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  async function handleCoachingSave(e) {
    e.preventDefault()

    if (!coachingForm.lesson_date) {
      alert('코칭반 날짜를 선택해주세요.')
      return
    }

    if (!coachingForm.start_time) {
      alert('시작 시간을 선택해주세요.')
      return
    }

    if (!coachingForm.location) {
      alert('풀장을 선택해주세요.')
      return
    }

    // 코칭반 정원은 강사(본인) 제외 수강생 기준 — 비워두면 기본 4명
    const capacity =
      coachingForm.max_capacity === '' || coachingForm.max_capacity == null
        ? DEFAULT_COACHING_CAPACITY
        : Number(coachingForm.max_capacity)

    if (!Number.isFinite(capacity) || capacity < 1) {
      alert('정원은 1명 이상 숫자로 입력해주세요.')
      return
    }

    setCoachingSaving(true)

    const coachingData = {
      lesson_date: coachingForm.lesson_date,
      start_time: coachingForm.start_time,
      end_time: coachingForm.end_time || null,
      lesson_type: '코칭반',
      location: coachingForm.location,
      memo: coachingForm.memo || null,
      is_coaching: true,
      max_capacity: capacity,
    }

    let error = null

    if (editingCoaching) {
      const result = await supabase
        .from('lessons')
        .update(coachingData)
        .eq('id', editingCoaching.id)

      error = result.error
    } else {
      const result = await supabase.from('lessons').insert([
        {
          ...coachingData,
          member_id: null,
          registration_id: null,
          group_id: null,
          status: 'scheduled',
          count_deducted: false,
        },
      ])

      error = result.error
    }

    if (error) {
      console.error(error)
      alert(`코칭반 일정 저장 실패: ${error.message}`)
      setCoachingSaving(false)
      return
    }

    setShowCoachingForm(false)
    setEditingCoaching(null)
    setCustomCoachingLocation(false)
    setCoachingSaving(false)

    await loadLessons()
    await loadCoachingRequests()
  }
  // =========================
  // 표시용 함수
  // =========================

  function formatTime(time) {
    if (!time) {
      return '-'
    }

    return time.slice(0, 5)
  }

  function getStatusText(status) {
    if (status === 'attended') {
      return '출석'
    }

    if (status === 'cancelled') {
      return '취소'
    }

    if (status === 'absent') {
      return '결석'
    }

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

  const currentYear = calendarDate.getFullYear()
const currentMonth = calendarDate.getMonth() + 1

const visibleLessons = selectedDate
  ? lessons.filter(
      (lesson) =>
        lesson.lesson_date === selectedDate
    )
  : lessons.filter((lesson) => {
      if (!lesson.lesson_date) return false

      const lessonYear = Number(
        lesson.lesson_date.slice(0, 4)
      )

      const lessonMonth = Number(
        lesson.lesson_date.slice(5, 7)
      )

      return (
        lessonYear === currentYear &&
        lessonMonth === currentMonth
      )
    })

const coachingLessonsForRoster = lessons
  .filter(
    (lesson) =>
      isCoachingLesson(lesson) && lesson.lesson_date >= getToday()
  )
  .sort((a, b) =>
    `${a.lesson_date} ${a.start_time || ''}`.localeCompare(
      `${b.lesson_date} ${b.start_time || ''}`
    )
  )

  // =========================
  // 화면
  // =========================

  function goToday() {
    setCalendarDate(getKstMonthDate())
    setSelectedDate(getToday())
  }

  // =========================
  // 수업 등록/수정 폼 - 강습생 선택 도우미
  // =========================

  const formParticipants = form.participants || []
  const isGroupForm = formParticipants.length >= 2
  const addedMemberIds = formParticipants.map((item) => String(item.member_id))

  const filteredPickerMembers = members.filter((member) => {
    if (addedMemberIds.includes(String(member.id))) {
      return false
    }

    const query = memberSearch.trim().toLowerCase().replace(/[-\s]/g, '')

    if (!query) {
      return true
    }

    const haystack = `${member.name || ''}${member.phone || ''}`
      .toLowerCase()
      .replace(/[-\s]/g, '')

    return haystack.includes(query)
  })

  // 달력 날짜 칸 안의 일정 표시
  //   - 강사 화면: 수강생 이름 없이 "시간 + 장소(+ 인원 배지)"만 1줄에 1수업씩
  //   - 이름·수정·삭제는 날짜를 누르면 아래 날짜별 수업 상세에서 확인
  function renderCalendarEvents(dateString) {
    const dayLessons = lessonsForDate(dateString)

    return (
      <>
        {dayLessons.slice(0, MAX_CALENDAR_EVENTS).map((lesson) => {
          const groupCount = lesson.group_members?.length || 1
          const coachingLesson = isCoachingLesson(lesson)
          const coachingCount = coachingLesson
            ? getCoachingRequestsFor(lesson.id).length
            : 0

          const trainingLesson = isTrainingLesson(lesson)

          let badgeText = ''

          if (coachingLesson) {
            badgeText = `코칭 ${coachingCount}/${coachingCapacityOf(lesson)}`
          } else if (groupCount > 1) {
            badgeText = `${groupCount}명`
          } else if (trainingLesson) {
            badgeText = '트레이닝'
          }

          return (
            <div
              key={lesson.group_id || lesson.id}
              className={`cal-event ${lesson.status || 'scheduled'}${coachingLesson ? ' coaching' : ''}${trainingLesson ? ' training' : ''}`}
              title={`${formatTime(lesson.start_time)} ${lesson.location || '장소 미정'}`}
            >
              <span className="cal-event-time">
                {formatTime(lesson.start_time)}
              </span>

              <span className="cal-event-location">
                {lesson.location || '장소 미정'}
              </span>

              {badgeText && (
                <span className="cal-event-badge">{badgeText}</span>
              )}
            </div>
          )
        })}

        {dayLessons.length > MAX_CALENDAR_EVENTS && (
          <span className="cal-event-more">
            +{dayLessons.length - MAX_CALENDAR_EVENTS}건
          </span>
        )}
      </>
    )
  }


  return (
    <>
      <div className="page-header page-header-row">
        <div>
          <h1>📅 스케줄</h1>

          <p>
            수업 일정을 등록하고 관리합니다.
          </p>
        </div>

        <div className="schedule-header-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => openCoachingForm()}
          >
            + 코칭반 등록
          </button>

          <button
            className="primary-button"
            onClick={openLessonForm}
          >
            + 수업 등록
          </button>
        </div>
      </div>

      {/* =====================
          수업 등록
      ====================== */}

      {showForm && (
        <section className="panel member-form-panel">
          <h2>
  {editingLesson ? '수업 일정 수정' : '새 수업 등록'}
</h2>

          <form
            className="member-form"
            onSubmit={handleSave}
          >
            <div className="form-field form-field-full participant-picker-field">
              <label>
                강습생{' '}
                <span className="required">*</span>
              </label>

              <div className="participant-picker">
                <input
                  type="search"
                  className="participant-search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="이름 · 연락처 검색"
                  aria-label="강습생 검색"
                />

                <select
                  className="participant-select"
                  value={pickMemberId}
                  onChange={(e) => setPickMemberId(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddParticipant()
                    }
                  }}
                  aria-label="강습생 선택"
                >
                  <option value="">
                    {members.length === 0
                      ? '등록된 회원이 없습니다'
                      : filteredPickerMembers.length === 0
                        ? '추가할 수 있는 강습생이 없습니다'
                        : '강습생 선택'}
                  </option>

                  {filteredPickerMembers.map((member) => (
                    <option key={member.id} value={String(member.id)}>
                      {member.name}
                      {member.phone ? ` (${member.phone})` : ''}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="primary-button participant-add-button"
                  onClick={handleAddParticipant}
                  disabled={!pickMemberId}
                >
                  + 추가
                </button>
              </div>

              <small className="form-help">
                1명만 추가하면 개인레슨, 2명 이상 추가하면 자동으로 그룹레슨으로 저장돼요.
              </small>
            </div>

            <div className="form-field form-field-full">
              <label>
                참가 강습생{' '}
                <span className="participant-count-badge">
                  {formParticipants.length}명
                  {isGroupForm
                    ? ' · 그룹레슨'
                    : formParticipants.length === 1
                      ? ' · 개인레슨'
                      : ''}
                </span>
              </label>

              {formParticipants.length === 0 ? (
                <div className="participant-empty">
                  아직 추가된 강습생이 없습니다. 위에서 강습생을 고르고{' '}
                  <strong>+ 추가</strong>를 눌러주세요.
                </div>
              ) : (
                <div className="participant-list">
                  {formParticipants.map((item) => {
                    const regs = participantRegistrations[item.member_id]
                    const options = getSelectableRegistrations(
                      regs,
                      item.registration_id
                    )
                    const phone = getParticipantPhone(item.member_id)

                    return (
                      <div key={item.key} className="participant-row">
                        <div className="participant-info">
                          <strong className="participant-name">
                            {getParticipantName(item.member_id)}
                          </strong>

                          {phone && (
                            <span className="participant-phone">{phone}</span>
                          )}

                          {item.existingId && (
                            <span className="participant-tag">기존 참가자</span>
                          )}

                          {regs && options.length === 0 && (
                            <span className="participant-warning">
                              사용 가능한 수강권이 없습니다. 회원 › 수강권에서 먼저 등록해주세요.
                            </span>
                          )}
                        </div>

                        <select
                          className="participant-registration"
                          value={item.registration_id}
                          onChange={(e) =>
                            changeParticipantRegistration(item.key, e.target.value)
                          }
                          aria-label={`${getParticipantName(item.member_id)} 사용할 수강권`}
                        >
                          <option value="">수강권 선택</option>

                          {options.map((registration) => (
                            <option
                              key={registration.id}
                              value={String(registration.id)}
                            >
                              {registration.ticket_name} - 잔여{' '}
                              {registration.remaining_count}회
                              {registration.active === false ? ' (종료)' : ''}
                            </option>
                          ))}
                        </select>

                        <label
                          className={`participant-gear-check${item.gear_received ? ' on' : ''}`}
                          title="이 강습생이 풀장비를 받았는지 체크"
                        >
                          <input
                            type="checkbox"
                            checked={item.gear_received === true}
                            onChange={(e) =>
                              changeParticipantGear(item.key, e.target.checked)
                            }
                            aria-label={`${getParticipantName(item.member_id)} 풀장비 받음`}
                          />
                          풀장비 받음
                        </label>

                        <button
                          type="button"
                          className="participant-remove"
                          onClick={() => removeParticipant(item.key)}
                          aria-label={`${getParticipantName(item.member_id)} 제거`}
                          title="참가자 제거"
                        >
                          ×
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="form-field">
              <label>
                수업 날짜{' '}
                <span className="required">
                  *
                </span>
              </label>

              <div className="date-input-wrap">
  <input
    type="text"
    inputMode="numeric"
    value={form.lesson_date}
    placeholder="20260826"
    maxLength={10}
    onChange={(e) => {
      const raw = e.target.value
        .replace(/\D/g, '')
        .slice(0, 8)

      let formatted = raw

      if (raw.length > 4) {
        formatted =
          raw.slice(0, 4) +
          '-' +
          raw.slice(4, 6)
      }

      if (raw.length > 6) {
        formatted +=
          '-' +
          raw.slice(6, 8)
      }

      setForm((prev) => ({
        ...prev,
        lesson_date: formatted,
      }))
    }}
  />

  <label className="date-calendar-button">
    📅

    <input
      type="date"
      value={
        /^\d{4}-\d{2}-\d{2}$/.test(
          form.lesson_date
        )
          ? form.lesson_date
          : ''
      }
      onChange={(e) => {
        setForm((prev) => ({
          ...prev,
          lesson_date: e.target.value,
        }))
      }}
    />
  </label>
</div>
            </div>

            <div className="form-field">
              <label>
                시작 시간{' '}
                <span className="required">
                  *
                </span>
              </label>

              <select
  name="start_time"
  value={form.start_time}
  onChange={handleChange}
  required
>
  <option value="">시작 시간 선택</option>

  {[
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
  ].map((time) => (
    <option key={time} value={time}>
      {time}
    </option>
  ))}
</select>
            </div>

            <div className="form-field">
  <label>종료 시간</label>

  <select
    name="end_time"
    value={form.end_time}
    onChange={handleChange}
  >
    <option value="">종료 시간 선택</option>

    {[
      '10:30',
      '11:00', '11:30',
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
    ].map((time) => (
      <option key={time} value={time}>
        {time}
      </option>
    ))}
  </select>
</div>

            <div className="form-field">
              <label>수업 종류</label>

              {isGroupForm ? (
                <div className="lesson-type-auto">
                  그룹레슨
                  <span>참가 강습생 2명 이상 · 자동 적용</span>
                </div>
              ) : (
                <select
                  name="lesson_type"
                  value={form.lesson_type}
                  onChange={handleChange}
                >
                  {BASE_LESSON_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              )}

              <small className="form-help">
                {isGroupForm
                  ? '강습생이 2명 이상이라 그룹레슨으로 저장됩니다.'
                  : '2명 이상 추가하면 자동으로 그룹레슨으로 저장됩니다.'}
              </small>
            </div>

            <div className="form-field form-field-full">
  <label>장소</label>

  <select
    value={
      customLocation
        ? '기타'
        : form.location
    }
    onChange={(e) => {
      const value = e.target.value

      if (value === '기타') {
        setCustomLocation(true)

        setForm((prev) => ({
          ...prev,
          location: '',
        }))
      } else {
        setCustomLocation(false)

        setForm((prev) => ({
          ...prev,
          location: value,
        }))
      }
    }}
  >
    <option value="">장소 선택</option>
    {POOL_LOCATIONS.map((pool) => (
      <option key={pool} value={pool}>
        {poolLocationLabel(pool)}
      </option>
    ))}
    <option value={ETC_POOL_KEY}>{poolLocationLabel(ETC_POOL_KEY)}</option>
  </select>

  {customLocation && (
    <input
      type="text"
      value={form.location}
      onChange={(e) =>
        setForm((prev) => ({
          ...prev,
          location: e.target.value,
        }))
      }
      placeholder="지역명 + 풀장명 (예: 시흥 파라다이브)"
    />
  )}
</div>

            <div className="form-field form-field-full">
              <label>진도 · 특이사항</label>

              <textarea
                name="memo"
                value={form.memo}
                onChange={handleChange}
                placeholder="예: 컨디션 저하, 특정 동작 어려움, 다음 수업 체크사항"
              />

              <small className="form-help">
                여기에 저장한 내용은 <strong>회원 › 진도 · 특이사항</strong>에서 그 회원의 기본 메모·다른 수업 기록과 함께 한 타임라인으로 볼 수 있어요.
                {isGroupForm && ' 그룹레슨은 참가 강습생 모두에게 같은 내용으로 기록됩니다.'}
              </small>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closeLessonForm}
              >
                취소
              </button>

              <button
                type="submit"
                className="primary-button"
                disabled={saving}
              >
                {saving
  ? '저장 중...'
  : editingLesson
    ? '수정 완료'
    : '수업 등록'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* =====================
          코칭반 일정 등록
      ====================== */}

      {showCoachingForm && (
        <section className="panel member-form-panel">
          <h2>
            {editingCoaching ? '코칭반 일정 수정' : '새 코칭반 일정 등록'}
          </h2>

          <form className="member-form" onSubmit={handleCoachingSave}>
            <div className="form-field">
              <label>
                코칭반 날짜 <span className="required">*</span>
              </label>

              <input
                type="date"
                value={coachingForm.lesson_date}
                onChange={(e) =>
                  setCoachingForm((prev) => ({
                    ...prev,
                    lesson_date: e.target.value,
                  }))
                }
                required
              />
            </div>

            <div className="form-field">
              <label>정원 (강사 제외, 명)</label>

              <input
                type="number"
                min="1"
                name="max_capacity"
                value={coachingForm.max_capacity}
                onChange={handleCoachingChange}
                placeholder={`기본 ${DEFAULT_COACHING_CAPACITY}명`}
              />

              <small className="form-help">
                강사(본인)는 세지 않고 수강생만 셉니다. 기본 {DEFAULT_COACHING_CAPACITY}명이에요.
              </small>
            </div>

            <div className="form-field">
              <label>
                시작 시간 <span className="required">*</span>
              </label>

              <select
                name="start_time"
                value={coachingForm.start_time}
                onChange={handleCoachingChange}
                required
              >
                <option value="">시작 시간 선택</option>

                {COACHING_START_TIMES.map((time) => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label>종료 시간</label>

              <select
                name="end_time"
                value={coachingForm.end_time}
                onChange={handleCoachingChange}
              >
                <option value="">종료 시간 선택</option>

                {COACHING_END_TIMES.map((time) => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field form-field-full">
              <label>
                풀장 <span className="required">*</span>
              </label>

              <select
                value={customCoachingLocation ? '기타' : coachingForm.location}
                onChange={(e) => {
                  const value = e.target.value

                  if (value === '기타') {
                    setCustomCoachingLocation(true)

                    setCoachingForm((prev) => ({
                      ...prev,
                      location: '',
                    }))
                  } else {
                    setCustomCoachingLocation(false)

                    setCoachingForm((prev) => ({
                      ...prev,
                      location: value,
                    }))
                  }
                }}
              >
                <option value="">풀장 선택</option>

                {POOL_LOCATIONS.map((pool) => (
                  <option key={pool} value={pool}>
                    {poolLocationLabel(pool)}
                  </option>
                ))}

                <option value={ETC_POOL_KEY}>
                  {poolLocationLabel(ETC_POOL_KEY)}
                </option>
              </select>

              {customCoachingLocation && (
                <input
                  type="text"
                  value={coachingForm.location}
                  onChange={(e) =>
                    setCoachingForm((prev) => ({
                      ...prev,
                      location: e.target.value,
                    }))
                  }
                  placeholder="지역명 + 풀장명 (예: 시흥 파라다이브)"
                />
              )}
            </div>

            <div className="form-field form-field-full">
              <label>코칭반 안내 (수강생 화면에 표시)</label>

              <textarea
                name="memo"
                value={coachingForm.memo}
                onChange={handleCoachingChange}
                placeholder="예: 무제한 강습 수강생 대상 코칭반 / 레벨 체크 후 그룹 코칭"
              />
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closeCoachingForm}
              >
                취소
              </button>

              <button
                type="submit"
                className="primary-button"
                disabled={coachingSaving}
              >
                {coachingSaving
                  ? '저장 중...'
                  : editingCoaching
                    ? '수정 완료'
                    : '코칭반 등록'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* =====================
    달력
====================== */}

<MonthCalendar
  calendarDate={calendarDate}
  selectedDate={selectedDate}
  onSelectDate={setSelectedDate}
  onChangeMonth={changeMonth}
  onToday={goToday}
  getDayCount={(dateString) => lessonsForDate(dateString).length}
  renderDayEvents={renderCalendarEvents}
>

 {selectedDate && (
  <div className="mobile-selected-lessons">
    <div className="mobile-selected-header">
      <div>
        <strong>{selectedDate}</strong>
        <span>
          {lessonsForDate(selectedDate).length}건
        </span>
      </div>

      <button
        type="button"
        onClick={() => setSelectedDate(null)}
      >
        닫기
      </button>
    </div>

    {lessonsForDate(selectedDate).length === 0 ? (
      <div className="mobile-selected-empty">
        등록된 수업이 없습니다.
      </div>
    ) : (
      <div className="mobile-selected-list">
       {lessonsForDate(selectedDate).map((lesson) => {
  const groupMembers =
    lesson.group_members || [lesson]

  const isGroup = !!lesson.group_id

  const coachingLesson = isCoachingLesson(lesson)

  const coachingRequestsForLesson = coachingLesson
    ? getCoachingRequestsFor(lesson.id)
    : []

  return (
    <div
      key={lesson.group_id || lesson.id}
      className={`mobile-lesson-card${coachingLesson ? ' is-coaching' : ''}`}
    >
      <div className="mobile-lesson-card-top">
        <div>
          <strong>
            {formatTime(lesson.start_time)}

            {lesson.end_time &&
              ` ~ ${formatTime(lesson.end_time)}`}
          </strong>

          {coachingLesson && (
            <span className="mobile-group-badge coaching">
              코칭반 {coachingRequestsForLesson.length}명 / 정원{' '}
              {coachingCapacityOf(lesson)}명 (강사 제외)
            </span>
          )}

          {isGroup && !coachingLesson && (
            <span className="mobile-group-badge">
              그룹 {groupMembers.length}명
            </span>
          )}
        </div>

        <span
          className={getStatusClass(
            lesson.status
          )}
        >
          {getStatusText(lesson.status)}
        </span>
      </div>

      <div className="mobile-lesson-detail-grid">
        <div>
          <span>장소</span>

          <strong>
            {lesson.location || '-'}
          </strong>
        </div>

        <div>
          <span>수업</span>

          <strong>
            {lesson.lesson_type || '-'}
          </strong>
        </div>
      </div>

      {/* 코칭반 */}
      {coachingLesson ? (
        <div className="mobile-group-members">
          <span className="mobile-group-title">
            신청자 {coachingRequestsForLesson.length}명 / 정원{' '}
            {coachingCapacityOf(lesson)}명 (강사 제외)
          </span>

          {coachingRequestsForLesson.length === 0 ? (
            <div className="mobile-coaching-empty">
              아직 신청자가 없습니다.
            </div>
          ) : (
            coachingRequestsForLesson.map((request) => {
              const member = getMemberInfo(request.member_id)

              return (
                <div key={request.id} className="mobile-group-member">
                  <div>
                    <strong>{member?.name || '-'}</strong>
                    <span>{member?.phone || ''}</span>
                  </div>

                  <span className="lesson-status scheduled">신청 완료</span>
                </div>
              )
            })
          )}
        </div>
      ) : isGroup ? (
        <div className="mobile-group-members">
          <span className="mobile-group-title">
            참여회원
          </span>

          {groupMembers.map(
  (groupMember) => (
    <div
      key={groupMember.id}
      className="mobile-group-member"
    >
      <div>
        <strong>
          {groupMember.members?.name || '-'}
        </strong>

        <span>
          {groupMember.registrations?.ticket_name || '수강권 없음'}
        </span>

        <div className="mobile-member-gear">
          {renderGearToggle(groupMember)}
        </div>
      </div>

      <div className="group-member-status-area">
        <span
          className={getStatusClass(
            groupMember.status
          )}
        >
          {getStatusText(
            groupMember.status
          )}
        </span>

        {groupMember.status !== 'attended' && (
          <button
            type="button"
            className="group-attend-button"
            onClick={() =>
              markAttended(groupMember)
            }
          >
            출석
          </button>
        )}
      </div>
    </div>
  )
)}
        </div>
      ) : (
        /* 개인레슨 */
        <div className="mobile-lesson-detail-grid mobile-single-member">
          <div>
            <span>회원</span>

            <strong>
              {lesson.members?.name || '-'}
            </strong>
          </div>

          <div>
            <span>수강권</span>

            <strong>
              {lesson.registrations
                ?.ticket_name || '-'}
            </strong>
          </div>
        </div>
      )}

      {/* 풀장비 수령 체크 (강사용) — 개인레슨 · 코칭반은 강습 1건에 버튼 1개 */}
      {!isGroup && (
        <div className="mobile-gear-row">
          {renderGearToggle(lesson)}
        </div>
      )}

      {lesson.memo && (
        <div className="mobile-lesson-memo">
          <span>{coachingLesson ? '코칭반 안내' : '특이사항'}</span>

          <p>{lesson.memo}</p>
        </div>
      )}

      <div className="mobile-lesson-actions">
        <button
          type="button"
          onClick={() =>
            openEditForm(lesson)
          }
        >
          수정
        </button>

        {!coachingLesson && lesson.status !== 'attended' && (
          <button
            type="button"
            className="attended-action"
            onClick={() =>
              markAttended(lesson)
            }
          >
            출석
          </button>
        )}

        <button
          type="button"
          className="delete-action"
          onClick={() =>
            deleteLesson(lesson)
          }
        >
          삭제
        </button>
      </div>
    </div>
  )
})}
      </div>
    )}
  </div>
)}
</MonthCalendar>

      {/* =====================
          코칭반 신청자 명단
      ====================== */}

      {coachingLessonsForRoster.length > 0 && (
        <section className="panel">
          <div className="panel-title member-list-title">
            <h2>🤝 코칭반 신청자 명단</h2>
            <span>{coachingLessonsForRoster.length}개 일정</span>
          </div>

          <div className="coaching-roster-list">
            {coachingLessonsForRoster.map((lesson) => {
              const roster = getCoachingRequestsFor(lesson.id)

              return (
                <div key={lesson.id} className="coaching-roster-card">
                  <div className="coaching-roster-head">
                    <div>
                      <strong>
                        {lesson.lesson_date} ({getWeekdayText(lesson.lesson_date)}){' '}
                        {formatTime(lesson.start_time)}
                        {lesson.end_time
                          ? ` ~ ${formatTime(lesson.end_time)}`
                          : ''}
                      </strong>

                      <span>
                        📍 {lesson.location || '-'} · 신청 {roster.length}명 / 정원{' '}
                        {coachingCapacityOf(lesson)}명 (강사 제외)
                      </span>
                    </div>

                    <button
                      type="button"
                      className="lesson-action"
                      onClick={() => openCoachingForm(lesson)}
                    >
                      수정
                    </button>
                  </div>

                  {roster.length === 0 ? (
                    <div className="coaching-roster-empty">
                      아직 신청자가 없습니다.
                    </div>
                  ) : (
                    <div className="member-table-wrap">
                      <table className="member-table">
                        <thead>
                          <tr>
                            <th>이름</th>
                            <th>연락처</th>
                            <th>신청일</th>
                            <th>메모</th>
                            <th>상태</th>
                          </tr>
                        </thead>

                        <tbody>
                          {roster.map((request) => {
                            const member = getMemberInfo(request.member_id)

                            return (
                              <tr key={request.id}>
                                <td>
                                  <strong>{member?.name || '-'}</strong>
                                </td>
                                <td>{member?.phone || '-'}</td>
                                <td>
                                  {String(request.created_at || '').slice(0, 10) || '-'}
                                </td>
                                <td>{request.memo || '-'}</td>
                                <td>
                                  <span className="lesson-status scheduled">
                                    신청 완료
                                  </span>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* =====================
          수업 목록
      ====================== */}

      <section className="panel">
        <div className="panel-title member-list-title">
          <h2>
  {selectedDate
    ? `${selectedDate} 수업`
    : `${currentYear}년 ${currentMonth}월 수업`}
</h2>

          <span>
            {visibleLessons.length}건
          </span>
        </div>

        {loading ? (
          <div className="empty">
            수업 일정을 불러오는 중...
          </div>
        ) : visibleLessons.length ===
          0 ? (
          <div className="empty">
            등록된 수업 일정이 없습니다.
          </div>
        ) : (
          <div className="member-table-wrap">
            <table className="member-table schedule-lesson-table">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>시간</th>
                  <th>회원</th>
                  <th>수업</th>
                  <th>장소</th>
                  <th>수강권</th>
                  <th>상태</th>
                  <th>풀장비</th>
                  <th>관리</th>
                </tr>
              </thead>

              <tbody>
                {visibleLessons.map(
                  (lesson) => (
                    <tr
                      key={lesson.id}
                      className={
                        isCoachingLesson(lesson) ? 'coaching-row' : undefined
                      }
                    >
                      <td>
                        {
                          lesson.lesson_date
                        }
                      </td>

                      <td>
                        {formatTime(
                          lesson.start_time
                        )}

                        {lesson.end_time &&
                          ` ~ ${formatTime(
                            lesson.end_time
                          )}`}
                      </td>

                      <td>
                        {isCoachingLesson(lesson) ? (
                          <span className="coaching-badge">코칭반</span>
                        ) : (
                          <strong>{lesson.members?.name || '-'}</strong>
                        )}
                      </td>

                      <td>
                        {lesson.lesson_type ||
                          '-'}
                      </td>

                      <td>
                        {lesson.location ||
                          '-'}
                      </td>

                      <td>
                        {isCoachingLesson(lesson)
                          ? `${getCoachingRequestsFor(lesson.id).length}명 신청 / 정원 ${coachingCapacityOf(lesson)}명 (강사 제외)`
                          : lesson.registrations?.ticket_name || '-'}
                      </td>

                      <td>
                        <span
                          className={getStatusClass(
                            lesson.status
                          )}
                        >
                          {getStatusText(
                            lesson.status
                          )}
                        </span>
                      </td>

                      <td className="gear-cell">
                        {renderGearToggle(lesson)}
                      </td>

                      <td>
                        <div className="lesson-actions">
  <button
    type="button"
    className="lesson-action"
    onClick={() => openEditForm(lesson)}
  >
    수정
  </button>

  <button
  type="button"
  className="lesson-action delete-action"
  onClick={() => deleteLesson(lesson)}
>
  삭제
</button>

  {!isCoachingLesson(lesson) && (
    <>
      {lesson.status !== 'attended' && (
        <button
          type="button"
          className="lesson-action attended-action"
          onClick={() => markAttended(lesson)}
        >
          출석
        </button>
      )}

      {lesson.status !== 'cancelled' && (
        <button
          type="button"
          className="lesson-action"
          onClick={() =>
            changeStatus(lesson, 'cancelled')
          }
        >
          취소
        </button>
      )}

      {lesson.status !== 'absent' && (
        <button
          type="button"
          className="lesson-action"
          onClick={() =>
            changeStatus(lesson, 'absent')
          }
        >
          결석
        </button>
      )}

      {lesson.status !== 'scheduled' && (
        <button
          type="button"
          className="lesson-action"
          onClick={() =>
            changeStatus(lesson, 'scheduled')
          }
        >
          예정
        </button>
      )}
    </>
  )}
</div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}

export default Schedule