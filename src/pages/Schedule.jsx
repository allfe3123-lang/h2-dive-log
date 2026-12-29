import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

const POOL_LOCATIONS = ['시흥', '용인', '일산', '잠실', '성남', '가평', '부천']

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

function isCoachingLesson(lesson) {
  return !!lesson && (lesson.is_coaching === true || lesson.lesson_type === '코칭반')
}

function getWeekdayText(dateString) {
  if (!dateString) return ''
  const date = new Date(`${dateString}T00:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  return COACHING_WEEKDAYS[date.getDay()]
}

function Schedule({ loadMembers }) {
  const [lessons, setLessons] = useState([])
  const [members, setMembers] = useState([])
  const [registrations, setRegistrations] = useState([])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingLesson, setEditingLesson] = useState(null)

  const [calendarDate, setCalendarDate] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState(null)
  const [customLocation, setCustomLocation] = useState(false)

  const [groupRegistrations, setGroupRegistrations] = useState({})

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
    max_capacity: '',
    memo: '',
  })

  const [form, setForm] = useState({
  member_id: '',
  registration_id: '',
  group_members: [],
  lesson_date: '',
  start_time: '',
  end_time: '',
  lesson_type: '',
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
  // 회원 수강권 불러오기
  // =========================

  async function loadMemberRegistrations(memberId) {
    if (!memberId) {
      setRegistrations([])
      return
    }

    const { data, error } = await supabase
      .from('registrations')
      .select('*')
      .eq('member_id', memberId)
      .eq('active', true)
      .gt('remaining_count', 0)
      .order('created_at', { ascending: false })

    if (error) {
      console.error(error)

      alert(
        `회원 수강권을 불러오지 못했습니다: ${error.message}`
      )

      return
    }

    setRegistrations(data || [])
  }

  async function loadGroupMemberRegistrations(memberId) {
  const { data, error } = await supabase
    .from('registrations')
    .select('*')
    .eq('member_id', memberId)
    .eq('active', true)
    .gt('remaining_count', 0)
    .order('created_at', { ascending: false })

  if (error) {
    console.error(error)

    alert(
      `회원 수강권을 불러오지 못했습니다: ${error.message}`
    )

    return
  }

  setGroupRegistrations((prev) => ({
    ...prev,
    [memberId]: data || [],
  }))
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

  function getCoachingRequestsFor(lessonId) {
    return coachingRequests.filter(
      (request) =>
        String(request.coaching_lesson_id) === String(lessonId) &&
        ['pending', 'approved'].includes(request.status)
    )
  }

  function getMemberInfo(memberId) {
    return (
      allMembers.find((member) => String(member.id) === String(memberId)) ||
      members.find((member) => String(member.id) === String(memberId)) ||
      null
    )
  }

  // =========================
  // 날짜 관련
  // =========================

  function dateToString(date) {
    const year = date.getFullYear()

    const month = String(
      date.getMonth() + 1
    ).padStart(2, '0')

    const day = String(
      date.getDate()
    ).padStart(2, '0')

    return `${year}-${month}-${day}`
  }

  function getToday() {
    return dateToString(new Date())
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

  function buildCalendarDays() {
  const year = calendarDate.getFullYear()
  const month = calendarDate.getMonth()

  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)

  const days = []

  // 이번 달 시작 전 빈칸
  for (let i = 0; i < firstDay.getDay(); i++) {
    days.push(null)
  }

  // 이번 달 날짜
  for (let day = 1; day <= lastDay.getDate(); day++) {
    days.push(new Date(year, month, day))
  }

  // 마지막 주 토요일까지 빈칸 채우기
  while (days.length % 7 !== 0) {
    days.push(null)
  }

  return days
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
  // 수업 등록 폼
  // =========================

  function openLessonForm() {
    setEditingLesson(null)
    setShowCoachingForm(false)
    setEditingCoaching(null)

    const defaultDate =
      selectedDate || getToday()

    setForm({
      member_id: '',
      registration_id: '',
      group_members: [],
      lesson_date: defaultDate,
      start_time: '',
      end_time: '',
      lesson_type: '개인레슨',
      location: '',
      memo: '',
    })

    setRegistrations([])
    setShowForm(true)
  }
  async function openEditForm(lesson) {
  if (isCoachingLesson(lesson)) {
    openCoachingForm(lesson)
    return
  }

  setEditingLesson(lesson)

  // 수정 화면에서도 이 회원의 수강권 목록을 다시 불러오기
  const { data, error } = await supabase
    .from('registrations')
    .select('*')
    .eq('member_id', lesson.member_id)
    .eq('active', true)
    .order('created_at', { ascending: false })

  if (error) {
    console.error(error)
    alert(`수강권을 불러오지 못했습니다: ${error.message}`)
    return
  }

  setRegistrations(data || [])

  setForm({
    member_id: String(lesson.member_id || ''),
    registration_id: String(lesson.registration_id || ''),
    lesson_date: lesson.lesson_date || '',

    start_time: lesson.start_time
      ? lesson.start_time.slice(0, 5)
      : '',

    end_time: lesson.end_time
      ? lesson.end_time.slice(0, 5)
      : '',

    lesson_type: lesson.lesson_type || '개인레슨',
    location: lesson.location || '',
    memo: lesson.memo || '',
  })

  setShowForm(true)

  window.scrollTo({
    top: 0,
    behavior: 'smooth',
  })
}

  async function handleMemberChange(e) {
    const memberId = e.target.value

    setForm((prev) => ({
      ...prev,
      member_id: memberId,
      registration_id: '',
    }))

    await loadMemberRegistrations(memberId)
  }

  function handleChange(e) {
  const { name, value } = e.target

  if (name === 'start_time') {
    let endTime = ''

    if (value) {
      const [hour, minute] = value.split(':').map(Number)

      const endHour = hour + 3

      if (endHour < 24) {
        endTime =
          `${String(endHour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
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

  const isGroupLesson =
    form.lesson_type === '그룹레슨'

  /* =========================
     공통 검수
  ========================= */

  if (!form.lesson_date) {
    alert('수업 날짜를 선택해주세요.')
    return
  }

  if (!form.start_time) {
    alert('시작 시간을 입력해주세요.')
    return
  }

  /* =========================
     개인레슨 검수
  ========================= */

  if (!isGroupLesson) {
    if (!form.member_id) {
      alert('회원을 선택해주세요.')
      return
    }

    if (!form.registration_id) {
      alert('사용할 수강권을 선택해주세요.')
      return
    }
  }

  /* =========================
     그룹레슨 검수
  ========================= */

  if (isGroupLesson) {
    const groupMembers =
      form.group_members || []

    if (groupMembers.length < 2) {
      alert('그룹레슨은 회원을 2명 이상 선택해주세요.')
      return
    }

    const missingRegistration =
      groupMembers.find(
        (item) => !item.registration_id
      )

    if (missingRegistration) {
      alert(
        '선택한 회원의 수강권을 모두 지정해주세요.'
      )
      return
    }
  }

  setSaving(true)

  const lessonData = {
    lesson_date: form.lesson_date,
    start_time: form.start_time,
    end_time: form.end_time || null,
    lesson_type: form.lesson_type || null,
    location: form.location || null,
    memo: form.memo || null,
  }

  let error = null

  /* =========================
     기존 수업 수정
  ========================= */

  if (editingLesson) {
    const result = await supabase
      .from('lessons')
      .update(lessonData)
      .eq('id', editingLesson.id)

    error = result.error
  }

  /* =========================
     그룹레슨 신규등록
  ========================= */

  else if (isGroupLesson) {
    const groupId = crypto.randomUUID()

    const groupLessonRows =
      form.group_members.map((item) => ({
        ...lessonData,

        member_id: Number(item.member_id),

        registration_id: Number(
          item.registration_id
        ),

        group_id: groupId,

        status: 'scheduled',

        count_deducted: false,
      }))

    const result = await supabase
      .from('lessons')
      .insert(groupLessonRows)

    error = result.error
  }

  /* =========================
     개인레슨 신규등록
  ========================= */

  else {
    const result = await supabase
      .from('lessons')
      .insert([
        {
          ...lessonData,

          member_id: Number(
            form.member_id
          ),

          registration_id: Number(
            form.registration_id
          ),

          group_id: null,

          status: 'scheduled',

          count_deducted: false,
        },
      ])

    error = result.error
  }

  /* =========================
     오류
  ========================= */

  if (error) {
    console.error(error)

    alert(
      `수업 등록 실패: ${error.message}`
    )

    setSaving(false)
    return
  }

  /* =========================
     저장 성공
  ========================= */

  setShowForm(false)
  setEditingLesson(null)

  setForm({
    member_id: '',
    registration_id: '',
    group_members: [],
    lesson_date: '',
    start_time: '',
    end_time: '',
    lesson_type: '',
    location: '',
    memo: '',
  })

  setGroupRegistrations({})

  await loadLessons()

  setSaving(false)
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
        max_capacity: lesson.max_capacity ?? '',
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
        max_capacity: '',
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

    const capacity = coachingForm.max_capacity
      ? Number(coachingForm.max_capacity)
      : null

    if (capacity !== null && (!Number.isFinite(capacity) || capacity < 1)) {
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
            <div className="form-field">
              <label>
                회원{' '}
                <span className="required">
                  *
                </span>
              </label>

              {form.lesson_type === '그룹레슨' ? (
  <div className="group-member-select">
    {members.map((member) => {
     const checked = (form.group_members || []).some(
  (item) =>
    String(item.member_id) === String(member.id)
)

      return (
        <label
          key={member.id}
          className="group-member-option"
        >
          <input
            type="checkbox"
            checked={checked}
            disabled={!!editingLesson}
         onChange={async (e) => {
  const isChecked = e.target.checked

  if (isChecked) {
    setForm((prev) => ({
      ...prev,
      group_members: [
        ...prev.group_members,
        {
          member_id: member.id,
          registration_id: '',
        },
      ],
    }))

    await loadGroupMemberRegistrations(member.id)
  } else {
    setForm((prev) => ({
      ...prev,
      group_members: prev.group_members.filter(
        (item) =>
          String(item.member_id) !== String(member.id)
      ),
    }))

    setGroupRegistrations((prev) => {
      const next = { ...prev }
      delete next[member.id]
      return next
    })
  }
}}
          />

          <span>
            {member.name}
            {member.phone
              ? ` (${member.phone})`
              : ''}
          </span>
        </label>
      )
    })}
  </div>
) : (
  <select
    name="member_id"
    value={form.member_id}
    onChange={handleMemberChange}
    required
    disabled={!!editingLesson}
  >
    <option value="">
      회원 선택
    </option>

    {members.map((member) => (
      <option
        key={member.id}
        value={member.id}
      >
        {member.name}
        {member.phone
          ? ` (${member.phone})`
          : ''}
      </option>
    ))}
  </select>
)}
            </div>

            <div className="form-field">
              <label>
                사용할 수강권{' '}
                <span className="required">
                  *
                </span>
              </label>

              {form.lesson_type === '그룹레슨' ? (
  <div className="group-registration-list">
    {(form.group_members || []).length === 0 ? (
      <div className="empty">
        회원을 먼저 선택하세요.
      </div>
    ) : (
     (form.group_members || []).map((item) => {
        const member = members.find(
          (m) =>
            String(m.id) ===
            String(item.member_id)
        )

        const memberRegistrations =
          groupRegistrations[item.member_id] || []

        return (
          <div
            key={item.member_id}
            className="group-registration-row"
          >
            <strong>
              {member?.name || '회원'}
            </strong>

            <select
              value={item.registration_id}
              onChange={(e) => {
                const registrationId =
                  e.target.value

                setForm((prev) => ({
                  ...prev,

                  group_members:
                    prev.group_members.map(
                      (groupMember) =>
                        String(
                          groupMember.member_id
                        ) ===
                        String(item.member_id)
                          ? {
                              ...groupMember,
                              registration_id:
                                registrationId,
                            }
                          : groupMember
                    ),
                }))
              }}
              required
            >
              <option value="">
                수강권 선택
              </option>

              {memberRegistrations.map(
                (registration) => (
                  <option
                    key={registration.id}
                    value={registration.id}
                  >
                    {registration.ticket_name}
                    {' - 잔여 '}
                    {registration.remaining_count}회
                  </option>
                )
              )}
            </select>
          </div>
        )
      })
    )}
  </div>
) : (
  <select
    name="registration_id"
    value={form.registration_id}
    onChange={handleChange}
    disabled={
      !form.member_id ||
      !!editingLesson
    }
    required
  >
    <option value="">
      {form.member_id
        ? '수강권 선택'
        : '회원을 먼저 선택하세요'}
    </option>

    {registrations.map(
      (registration) => (
        <option
          key={registration.id}
          value={registration.id}
        >
          {registration.ticket_name}
          {' - 잔여 '}
          {registration.remaining_count}회
        </option>
      )
    )}
  </select>
)}

              {form.member_id &&
                registrations.length ===
                  0 && (
                  <small className="form-help">
                    사용 가능한 수강권이
                    없습니다.
                  </small>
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

              <select
                name="lesson_type"
                value={
                  form.lesson_type
                }
                onChange={handleChange}
              >
                <option value="개인레슨">
                  개인레슨
                </option>

                <option value="그룹레슨">
                  그룹레슨
                </option>

                <option value="체험수업">
                  체험수업
                </option>

                <option value="기타">
                  기타
                </option>
              </select>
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
    <option value="시흥">시흥</option>
    <option value="용인">용인</option>
    <option value="일산">일산</option>
    <option value="잠실">잠실</option>
    <option value="성남">성남</option>
    <option value="가평">가평</option>
    <option value="부천">부천</option>
    <option value="기타">기타 (직접입력)</option>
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
      placeholder="장소를 직접 입력하세요"
    />
  )}
</div>

           <div className="form-field form-field-full">
  <label>특이사항</label>

  <textarea
    name="memo"
    value={form.memo}
    onChange={handleChange}
    placeholder="예: 컨디션 저하, 특정 동작 어려움, 다음 수업 체크사항"
  />
</div>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
  setShowForm(false)
  setEditingLesson(null)
}}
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
              <label>정원 (명)</label>

              <input
                type="number"
                min="1"
                name="max_capacity"
                value={coachingForm.max_capacity}
                onChange={handleCoachingChange}
                placeholder="비워두면 정원 제한 없음"
              />

              <small className="form-help">
                수강생 화면에 현재 신청 인원 / 정원으로 표시됩니다.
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
                    {pool}
                  </option>
                ))}

                <option value="기타">기타 (직접입력)</option>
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
                  placeholder="풀장 이름을 직접 입력하세요"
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

<section className="panel schedule-calendar">
  <div className="schedule-calendar-header">
    <div className="calendar-month-nav">
      <button
        type="button"
        onClick={() => changeMonth(-1)}
        aria-label="이전 달"
      >
        ‹
      </button>

      <h2>
        {calendarDate.getFullYear()}년{' '}
        {calendarDate.getMonth() + 1}월
      </h2>

      <button
        type="button"
        onClick={() => changeMonth(1)}
        aria-label="다음 달"
      >
        ›
      </button>
    </div>

    <button
      type="button"
      className="today-button"
      onClick={() => {
        const today = new Date()
        setCalendarDate(
          new Date(
            today.getFullYear(),
            today.getMonth(),
            1
          )
        )
        setSelectedDate(getToday())
      }}
    >
      오늘
    </button>
  </div>

  <div className="schedule-weekdays">
    <div className="sunday">일</div>
    <div>월</div>
    <div>화</div>
    <div>수</div>
    <div>목</div>
    <div>금</div>
    <div className="saturday">토</div>
  </div>

  <div className="schedule-calendar-grid">
    {buildCalendarDays().map((date, index) => {
      if (!date) {
        return (
          <div
            key={`blank-${index}`}
            className="schedule-calendar-cell blank-cell"
          />
        )
      }

      const dateString = dateToString(date)
      const dayLessons = lessonsForDate(dateString)
      const isToday = dateString === getToday()
      const isSelected = dateString === selectedDate
      const dayOfWeek = date.getDay()

      return (
        <button
          type="button"
          key={dateString}
          className={[
            'schedule-calendar-cell',
            isToday ? 'is-today' : '',
            isSelected ? 'is-selected' : '',
            dayOfWeek === 0 ? 'is-sunday' : '',
            dayOfWeek === 6 ? 'is-saturday' : '',
          ].join(' ')}
          onClick={() =>
            setSelectedDate(
              isSelected ? null : dateString
            )
          }
        >
          <div className="schedule-date-row">
            <span className="schedule-date-number">
              {date.getDate()}
            </span>

            {dayLessons.length > 0 && (
              <span className="lesson-count">
                {dayLessons.length}
              </span>
            )}
          </div>

          <div className="schedule-day-events">
            {dayLessons.slice(0, 3).map((lesson) => {
  const groupCount =
    lesson.group_members?.length || 1

  const coachingLesson = isCoachingLesson(lesson)

  const coachingCount = coachingLesson
    ? getCoachingRequestsFor(lesson.id).length
    : 0

  const displayName = coachingLesson
    ? `코칭반 ${coachingCount}${lesson.max_capacity ? `/${lesson.max_capacity}` : ''}`
    : groupCount > 1
      ? `${lesson.members?.name || ''} 외 ${groupCount - 1}명`
      : lesson.members?.name || ''

  return (
    <div
      key={lesson.group_id || lesson.id}
      className={`schedule-event ${lesson.status}${coachingLesson ? ' coaching-event' : ''}`}
    >
      <span className="schedule-event-time">
        {lesson.location || '-'}
      </span>

      <span className="schedule-event-name">
        {formatTime(lesson.start_time)} {displayName}
      </span>
    </div>
  )
})}

            {dayLessons.length > 3 && (
              <span className="more-events">
                +{dayLessons.length - 3}건 더보기
              </span>
            )}
          </div>
        </button>
      )
    })}
  </div>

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
      className="mobile-lesson-card"
    >
      <div className="mobile-lesson-card-top">
        <div>
          <strong>
            {formatTime(lesson.start_time)}

            {lesson.end_time &&
              ` ~ ${formatTime(lesson.end_time)}`}
          </strong>

          {coachingLesson && (
            <span className="mobile-group-badge">
              코칭반 {coachingRequestsForLesson.length}명
              {lesson.max_capacity ? ` / 정원 ${lesson.max_capacity}명` : ''}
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
            신청자 {coachingRequestsForLesson.length}명
            {lesson.max_capacity ? ` / 정원 ${lesson.max_capacity}명` : ''}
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
</section>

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
                        📍 {lesson.location || '-'} · 신청 {roster.length}명
                        {lesson.max_capacity
                          ? ` / 정원 ${lesson.max_capacity}명`
                          : ''}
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
            <table className="member-table">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>시간</th>
                  <th>회원</th>
                  <th>수업</th>
                  <th>장소</th>
                  <th>수강권</th>
                  <th>상태</th>
                  <th>관리</th>
                </tr>
              </thead>

              <tbody>
                {visibleLessons.map(
                  (lesson) => (
                    <tr key={lesson.id}>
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
                        <strong>
                          {isCoachingLesson(lesson)
                            ? '코칭반'
                            : lesson.members?.name || '-'}
                        </strong>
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
                          ? `${getCoachingRequestsFor(lesson.id).length}명 신청${lesson.max_capacity ? ` / 정원 ${lesson.max_capacity}명` : ''}`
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