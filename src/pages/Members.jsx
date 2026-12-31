import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

function Members({
  members,
  loadMembers,
  membersLoading,
  paymentsVersion = 0,
  onPaymentsChanged,
}) {
  const [showMemberForm, setShowMemberForm] = useState(false)
  const [memberSaving, setMemberSaving] = useState(false)

  const [selectedMember, setSelectedMember] = useState(null)
  const [memberLessons, setMemberLessons] = useState([])
const [memberLessonsLoading, setMemberLessonsLoading] = useState(false)
const [memberPayments, setMemberPayments] = useState([])
const [memberPaymentsLoading, setMemberPaymentsLoading] = useState(false)

// 진도 · 특이사항 통합 섹션 상태
const [progressNotes, setProgressNotes] = useState([])
const [progressNotesLoading, setProgressNotesLoading] = useState(false)
const [progressNotesAvailable, setProgressNotesAvailable] = useState(true)
const [memberMemoDraft, setMemberMemoDraft] = useState('')
const [baseMemoSaving, setBaseMemoSaving] = useState(false)
const [baseMemoSaved, setBaseMemoSaved] = useState(false)
const [newNoteDate, setNewNoteDate] = useState('')
const [newNoteContent, setNewNoteContent] = useState('')
const [noteSaving, setNoteSaving] = useState(false)
const [editingNoteId, setEditingNoteId] = useState(null)
const [editingNoteContent, setEditingNoteContent] = useState('')
const [editingLessonMemoId, setEditingLessonMemoId] = useState(null)
const [editingLessonMemo, setEditingLessonMemo] = useState('')
const [memoEditSaving, setMemoEditSaving] = useState(false)

const [showPaymentForm, setShowPaymentForm] = useState(false)
const [paymentSaving, setPaymentSaving] = useState(false)
const [deletingPaymentId, setDeletingPaymentId] = useState(null)
const [selectedChannel, setSelectedChannel] = useState('all')
const [memberSort, setMemberSort] = useState('date_desc')
const [editingRegistration, setEditingRegistration] = useState(null)
const [editingMember, setEditingMember] = useState(false)
const [editingPayment, setEditingPayment] = useState(null)
const [paymentForm, setPaymentForm] = useState({
  registration_id: '',
  payment_date: '',
  amount: '',
  payment_method: '계좌이체',
  payment_status: 'paid',
  memo: '',
})
  const [ticketTypes, setTicketTypes] = useState([])
  const [registrations, setRegistrations] = useState([])
  const [registrationsLoading, setRegistrationsLoading] =
    useState(false)

  const [showRegistrationForm, setShowRegistrationForm] =
    useState(false)

  const [registrationSaving, setRegistrationSaving] =
    useState(false)

  const [memberForm, setMemberForm] = useState({
    name: '',
    phone: '',
    birth_date: '',
    start_date: '',
    acquisition_channel: '',
    acquisition_detail: '',
    memo: '',
    active: true,
  })

  const [registrationForm, setRegistrationForm] = useState({
    ticket_type_id: '',
    ticket_name: '',
    total_count: '',
    remaining_count: '',
    start_date: '',
    end_date: '',
    price: '',
    memo: '',
  })

  useEffect(() => {
    loadTicketTypes()
  }, [])

  // 결제 탭 등 다른 화면에서 결제가 삭제되면(paymentsVersion 변경)
  // 열려 있는 회원의 결제이력도 조용히 다시 불러옵니다.
  useEffect(() => {
    if (!selectedMember) return

    loadMemberPayments(selectedMember.id, { silent: true })
  }, [paymentsVersion])

  useEffect(() => {
  const openMemberId = localStorage.getItem('openMemberId')

  if (!openMemberId || members.length === 0) {
    return
  }

  const member = members.find(
    (item) => String(item.id) === String(openMemberId)
  )

  if (!member) {
    return
  }

  openMember(member)

  localStorage.removeItem('openMemberId')
}, [members])

  async function loadTicketTypes() {
    const { data, error } = await supabase
      .from('ticket_types')
      .select('*')
      .eq('active', true)
      .order('name', { ascending: true })

    if (error) {
      console.error(error)
      return
    }

    setTicketTypes(data || [])
  }

  async function loadRegistrations(memberId) {
    setRegistrationsLoading(true)

    const { data, error } = await supabase
      .from('registrations')
      .select('*')
      .eq('member_id', memberId)
      .order('created_at', { ascending: false })

    if (error) {
      console.error(error)
      alert(`수강권을 불러오지 못했습니다: ${error.message}`)
    } else {
      setRegistrations(data || [])
    }

    setRegistrationsLoading(false)
  }
async function loadMemberLessons(memberId) {
  setMemberLessonsLoading(true)

  const { data, error } = await supabase
    .from('lessons')
    .select(`
      id,
      lesson_date,
      start_time,
      end_time,
      lesson_type,
      location,
      status,
      memo,
      group_id,
      registrations!lessons_registration_id_fkey (
        ticket_name
      )
    `)
    .eq('member_id', memberId)
    .order('lesson_date', { ascending: true })
.order('start_time', { ascending: true })

  if (error) {
    console.error(error)
    alert(`수업 이력을 불러오지 못했습니다: ${error.message}`)
    setMemberLessonsLoading(false)
    return
  }

  setMemberLessons(data || [])
  setMemberLessonsLoading(false)
}

// =========================
// 진도 · 특이사항 (수업 메모 + 직접 기록 통합)
// =========================

function isMissingProgressTableError(error) {
  if (!error) return false
  const message = error.message || ''
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /member_progress_notes/i.test(message) ||
    /does not exist/i.test(message)
  )
}

async function loadProgressNotes(memberId) {
  setProgressNotesLoading(true)

  const { data, error } = await supabase
    .from('member_progress_notes')
    .select('*')
    .eq('member_id', memberId)
    .order('note_date', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) {
    console.error(error)

    if (isMissingProgressTableError(error)) {
      setProgressNotesAvailable(false)
      setProgressNotes([])
    } else {
      alert(`진도 기록을 불러오지 못했습니다: ${error.message}`)
    }
  } else {
    setProgressNotesAvailable(true)
    setProgressNotes(data || [])
  }

  setProgressNotesLoading(false)
}

async function handleBaseMemoSave() {
  if (!selectedMember) return

  setBaseMemoSaving(true)
  setBaseMemoSaved(false)

  const value = memberMemoDraft && memberMemoDraft.trim()
    ? memberMemoDraft.trim()
    : null

  const { error } = await supabase
    .from('members')
    .update({ memo: value })
    .eq('id', selectedMember.id)

  if (error) {
    console.error(error)
    alert(`기본 메모 저장 실패: ${error.message}`)
    setBaseMemoSaving(false)
    return
  }

  setSelectedMember({ ...selectedMember, memo: value })
  setMemberMemoDraft(value || '')
  setBaseMemoSaved(true)

  await loadMembers()

  setBaseMemoSaving(false)
}

async function handleAddProgressNote() {
  if (!selectedMember) return

  const content = newNoteContent.trim()

  if (!newNoteDate) {
    alert('기록 날짜를 선택해주세요.')
    return
  }

  if (!content) {
    alert('진도 · 특이사항 내용을 입력해주세요.')
    return
  }

  setNoteSaving(true)

  const { error } = await supabase
    .from('member_progress_notes')
    .insert([
      {
        member_id: selectedMember.id,
        note_date: newNoteDate,
        content,
      },
    ])

  if (error) {
    console.error(error)

    if (isMissingProgressTableError(error)) {
      setProgressNotesAvailable(false)
    } else {
      alert(`진도 기록 저장 실패: ${error.message}`)
    }

    setNoteSaving(false)
    return
  }

  setNewNoteContent('')
  await loadProgressNotes(selectedMember.id)
  setNoteSaving(false)
}

async function handleSaveNoteEdit(note) {
  if (!selectedMember) return

  const content = editingNoteContent.trim()

  if (!content) {
    alert('내용을 입력해주세요.')
    return
  }

  setMemoEditSaving(true)

  const { error } = await supabase
    .from('member_progress_notes')
    .update({ content, updated_at: new Date().toISOString() })
    .eq('id', note.id)

  if (error) {
    console.error(error)
    alert(`진도 기록 수정 실패: ${error.message}`)
    setMemoEditSaving(false)
    return
  }

  setEditingNoteId(null)
  setEditingNoteContent('')
  await loadProgressNotes(selectedMember.id)
  setMemoEditSaving(false)
}

async function handleDeleteNote(note) {
  if (!selectedMember) return

  const ok = window.confirm(
    `이 진도 기록을 삭제할까요?\n\n${note.content}`
  )

  if (!ok) return

  const { error } = await supabase
    .from('member_progress_notes')
    .delete()
    .eq('id', note.id)

  if (error) {
    console.error(error)
    alert(`진도 기록 삭제 실패: ${error.message}`)
    return
  }

  await loadProgressNotes(selectedMember.id)
}

function startLessonMemoEdit(lesson) {
  setEditingNoteId(null)
  setEditingNoteContent('')
  setEditingLessonMemoId(lesson.id)
  setEditingLessonMemo(lesson.memo || '')
}

async function handleSaveLessonMemoEdit(lesson) {
  const value = editingLessonMemo.trim() ? editingLessonMemo.trim() : null

  setMemoEditSaving(true)

  const { error } = await supabase
    .from('lessons')
    .update({ memo: value })
    .eq('id', lesson.id)

  if (error) {
    console.error(error)
    alert(`수업 특이사항 수정 실패: ${error.message}`)
    setMemoEditSaving(false)
    return
  }

  setMemberLessons((prev) =>
    prev.map((item) =>
      String(item.id) === String(lesson.id) ? { ...item, memo: value } : item
    )
  )

  setEditingLessonMemoId(null)
  setEditingLessonMemo('')
  setMemoEditSaving(false)
}

async function handleDeleteLessonMemo(lesson) {
  const ok = window.confirm(
    `${lesson.lesson_date} 수업에 적은 진도 · 특이사항을 지울까요?\n\n${lesson.memo || ''}`
  )

  if (!ok) return

  setMemoEditSaving(true)

  const { error } = await supabase
    .from('lessons')
    .update({ memo: null })
    .eq('id', lesson.id)

  if (error) {
    console.error(error)
    alert(`수업 특이사항 삭제 실패: ${error.message}`)
    setMemoEditSaving(false)
    return
  }

  setMemberLessons((prev) =>
    prev.map((item) =>
      String(item.id) === String(lesson.id) ? { ...item, memo: null } : item
    )
  )

  setEditingLessonMemoId(null)
  setEditingLessonMemo('')
  setMemoEditSaving(false)
}
async function loadMemberPayments(memberId, { silent = false } = {}) {
  if (!silent) {
    setMemberPaymentsLoading(true)
  }

  const { data, error } = await supabase
    .from('payments')
    .select(`
      *,
      registrations (
        id,
        ticket_name
      )
    `)
    .eq('member_id', memberId)
    .order('payment_date', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) {
    console.error(error)
    alert(`결제 이력을 불러오지 못했습니다: ${error.message}`)
    setMemberPaymentsLoading(false)
    return
  }

  setMemberPayments(data || [])
  setMemberPaymentsLoading(false)
}
function formatLessonTime(time) {
  if (!time) return '-'
  return time.slice(0, 5)
}

function lessonStatusText(status) {
  if (status === 'attended') return '출석'
  if (status === 'cancelled') return '취소'
  if (status === 'absent') return '결석'
  return '예정'
}
  async function openMember(member) {
  setSelectedMember(member)
  setShowRegistrationForm(false)
  setShowPaymentForm(false)

  setMemberMemoDraft(member.memo || '')
  setBaseMemoSaved(false)
  setNewNoteDate(getTodayString())
  setNewNoteContent('')
  setEditingNoteId(null)
  setEditingNoteContent('')
  setEditingLessonMemoId(null)
  setEditingLessonMemo('')

  await Promise.all([
    loadRegistrations(member.id),
    loadMemberLessons(member.id),
    loadMemberPayments(member.id),
    loadProgressNotes(member.id),
  ])
}

function getTodayString() {
  const now = new Date()

  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function openPaymentForm() {
  setEditingPayment(null)
    setPaymentForm({
    registration_id: '',
    payment_date: getTodayString(),
    amount: '',
    payment_method: '계좌이체',
    payment_status: 'paid',
    memo: '',
  })

  setShowPaymentForm(true)
}

function handlePaymentChange(e) {
  const { name, value } = e.target

  setPaymentForm((prev) => ({
    ...prev,
    [name]: value,
  }))
}

async function handlePaymentSave(e) {
  e.preventDefault()

  if (!selectedMember) return

  if (!paymentForm.payment_date) {
    alert('결제일을 입력해주세요.')
    return
  }

  if (!paymentForm.amount) {
    alert('결제 금액을 입력해주세요.')
    return
  }

  setPaymentSaving(true)

  const paymentData = {
  member_id: selectedMember.id,

  registration_id: paymentForm.registration_id
    ? Number(paymentForm.registration_id)
    : null,

  payment_date: paymentForm.payment_date,

  amount: Number(paymentForm.amount),

  payment_method: paymentForm.payment_method || null,

  payment_status: paymentForm.payment_status,

  memo: paymentForm.memo || null,
}

let error

if (editingPayment) {
  const result = await supabase
    .from('payments')
    .update(paymentData)
    .eq('id', editingPayment.id)

  error = result.error
} else {
  const result = await supabase
    .from('payments')
    .insert([paymentData])

  error = result.error
}

  if (error) {
    console.error(error)
    alert(`결제 등록 실패: ${error.message}`)
    setPaymentSaving(false)
    return
  }

  setShowPaymentForm(false)
  setEditingPayment(null)

  await loadMemberPayments(selectedMember.id)

  setPaymentSaving(false)
}

function openPaymentEdit(payment) {
  setEditingPayment(payment)

  setPaymentForm({
    registration_id: payment.registration_id
      ? String(payment.registration_id)
      : '',
    payment_date: payment.payment_date || '',
    amount: payment.amount || '',
    payment_method: payment.payment_method || '계좌이체',
    payment_status: payment.payment_status || 'paid',
    memo: payment.memo || '',
  })

  setShowPaymentForm(true)
}

async function handlePaymentDelete(payment) {
  if (deletingPaymentId !== null) return
  if (!selectedMember) return

  const amountText = `${Number(payment.amount || 0).toLocaleString()}원`

  const ok = window.confirm(
    `${selectedMember.name}님의 ${payment.payment_date || '-'} ${amountText} 결제 내역을 삭제할까요?\n\n※ 이 작업은 되돌릴 수 없으며, 연결된 수강권은 그대로 유지됩니다.\n※ 연결된 수강권이 있다면 별도로 수정/삭제해 주세요.`
  )

  if (!ok) return

  setDeletingPaymentId(payment.id)

  const { data, error } = await supabase
    .from('payments')
    .delete()
    .eq('id', payment.id)
    .select('id')

  if (error) {
    console.error(error)
    alert('결제 삭제 실패: ' + error.message)
    setDeletingPaymentId(null)
    return
  }

  if (!data || data.length === 0) {
    alert(
      '삭제된 결제 내역이 없습니다.\nSupabase 삭제 권한(RLS)을 확인해주세요.'
    )
    setDeletingPaymentId(null)
    return
  }

  // 이 회원의 결제이력에서 즉시 제거 → 결제 합계도 바로 다시 계산됩니다.
  setMemberPayments((prev) =>
    prev.filter((item) => Number(item.id) !== Number(payment.id))
  )

  if (editingPayment && Number(editingPayment.id) === Number(payment.id)) {
    setEditingPayment(null)
    setShowPaymentForm(false)
  }

  setDeletingPaymentId(null)

  // 결제 탭(목록 · 합계)에도 삭제 사실을 알려 즉시 갱신합니다.
  if (onPaymentsChanged) {
    onPaymentsChanged()
  }
}

  function handleMemberChange(e) {
    const { name, value } = e.target

    setMemberForm((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  async function handleMemberSave(e) {
    e.preventDefault()

    if (!memberForm.name.trim()) {
      alert('회원 이름을 입력해주세요.')
      return
    }

    setMemberSaving(true)

    const { error } = await supabase.from('members').insert([
      {
        name: memberForm.name.trim(),
        phone: memberForm.phone || null,
        birth_date: memberForm.birth_date || null,
        start_date: memberForm.start_date || null,
        acquisition_channel:
          memberForm.acquisition_channel || null,
        acquisition_detail:
          memberForm.acquisition_detail || null,
        memo: memberForm.memo || null,
        active: true,
      },
    ])

    if (error) {
      alert(`회원 등록 실패: ${error.message}`)
      setMemberSaving(false)
      return
    }

    setMemberForm({
      name: '',
      phone: '',
      birth_date: '',
      start_date: '',
      acquisition_channel: '',
      acquisition_detail: '',
      memo: '',
      active: true,
    })

    setShowMemberForm(false)

    await loadMembers()

    setMemberSaving(false)
  }

  function formatDate(date) {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')

    return `${year}-${month}-${day}`
  }

  function calculateEndDate(startDate, validityDays) {
    if (!startDate || !validityDays) {
      return ''
    }

    const date = new Date(`${startDate}T00:00:00`)

    date.setDate(date.getDate() + Number(validityDays))

    return formatDate(date)
  }

  function handleTicketTypeChange(e) {
    const ticketId = e.target.value

    if (!ticketId) {
      setRegistrationForm({
        ticket_type_id: '',
        ticket_name: '',
        total_count: '',
        remaining_count: '',
        start_date: registrationForm.start_date,
        end_date: '',
        price: '',
        memo: registrationForm.memo,
      })

      return
    }

    const ticket = ticketTypes.find(
      (item) => String(item.id) === String(ticketId)
    )

    if (!ticket) {
      return
    }

    const endDate = calculateEndDate(
      registrationForm.start_date,
      ticket.validity_days
    )

    setRegistrationForm((prev) => ({
      ...prev,
      ticket_type_id: ticket.id,
      ticket_name: ticket.name,
      total_count: ticket.total_count,
      remaining_count: ticket.total_count,
      price: ticket.price ?? '',
      end_date: endDate,
    }))
  }

  function handleRegistrationChange(e) {
    const { name, value } = e.target

    if (name === 'start_date') {
      const ticket = ticketTypes.find(
        (item) =>
          String(item.id) ===
          String(registrationForm.ticket_type_id)
      )

      setRegistrationForm((prev) => ({
        ...prev,
        start_date: value,
        end_date: ticket
          ? calculateEndDate(value, ticket.validity_days)
          : prev.end_date,
      }))

      return
    }

    setRegistrationForm((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  function openRegistrationForm() {
  setEditingRegistration(null)

  const today = formatDate(new Date())

  setRegistrationForm({
    ticket_type_id: '',
    ticket_name: '',
    total_count: '',
    remaining_count: '',
    start_date: today,
    end_date: '',
    price: '',
    memo: '',
  })

  setShowRegistrationForm(true)
}

function openRegistrationEdit(registration) {
  setEditingRegistration(registration)

  setRegistrationForm({
    ticket_type_id: registration.ticket_type_id
      ? String(registration.ticket_type_id)
      : '',

    ticket_name: registration.ticket_name || '',

    total_count: registration.total_count || '',

    remaining_count: registration.remaining_count || '',

    start_date: registration.start_date || '',

    end_date: registration.end_date || '',

    price: registration.price ?? '',

    memo: registration.memo || '',
  })

  setShowRegistrationForm(true)

  window.scrollTo({
    top: 0,
    behavior: 'smooth',
  })
}

async function handleMemberDelete() {
  if (!selectedMember) return

  const memberId = selectedMember.id
  const memberName = selectedMember.name

  const ok = window.confirm(
    `${memberName} 회원을 삭제하시겠습니까?\n\n삭제 후에는 복구할 수 없습니다.`
  )

  if (!ok) return

  // 연결된 데이터 확인
  const tables = [
    { name: 'registrations', label: '수강권' },
    { name: 'lessons', label: '수업' },
    { name: 'payments', label: '결제' },
  ]

  for (const table of tables) {
    const { count, error } = await supabase
      .from(table.name)
      .select('id', { count: 'exact', head: true })
      .eq('member_id', memberId)

    if (error) {
      alert(`${table.label} 확인 실패: ${error.message}`)
      return
    }

    if (count > 0) {
      alert(
        `이 회원에게 연결된 ${table.label} 내역이 ${count}건 있어 삭제할 수 없습니다.\n\n관련 내역을 먼저 확인해주세요.`
      )
      return
    }
  }

  // 회원 삭제
  const { data, error } = await supabase
    .from('members')
    .delete()
    .eq('id', memberId)
    .select('id')

  if (error) {
    console.error(error)
    alert(`회원 삭제 실패: ${error.message}`)
    return
  }

  if (!data || data.length === 0) {
    alert(
      '삭제된 회원이 없습니다. Supabase 삭제 권한(RLS)을 확인해주세요.'
    )
    return
  }

  setEditingMember(false)
  setSelectedMember(null)

  await loadMembers()

  alert(`${memberName} 회원이 삭제되었습니다.`)
}
async function handleRegistrationDelete(registration) {
  if (!selectedMember) return

  const ok = window.confirm(
    `${selectedMember.name} 회원의 '${registration.ticket_name}' 수강권을 삭제하시겠습니까?\n\n삭제 후에는 복구할 수 없습니다.`
  )

  if (!ok) return

  // 연결된 수업 확인
  const { count: lessonCount, error: lessonError } =
    await supabase
      .from('lessons')
      .select('id', { count: 'exact', head: true })
      .eq('registration_id', registration.id)

  if (lessonError) {
    alert(`수업 연결 확인 실패: ${lessonError.message}`)
    return
  }

  if (lessonCount > 0) {
    alert(
      '이 수강권에 연결된 수업이 있어 삭제할 수 없습니다. 먼저 수업 내역을 확인해주세요.'
    )
    return
  }

  // 연결된 결제 확인
  const { count: paymentCount, error: paymentError } =
    await supabase
      .from('payments')
      .select('id', { count: 'exact', head: true })
      .eq('registration_id', registration.id)

  if (paymentError) {
    alert(`결제 연결 확인 실패: ${paymentError.message}`)
    return
  }

  if (paymentCount > 0) {
    alert(
      '이 수강권에 연결된 결제 내역이 있어 삭제할 수 없습니다. 결제 내역을 먼저 확인해주세요.'
    )
    return
  }

  // 수강권 삭제
  const { error } = await supabase
    .from('registrations')
    .delete()
    .eq('id', registration.id)

  if (error) {
    console.error(error)
    alert(`수강권 삭제 실패: ${error.message}`)
    return
  }

  await loadRegistrations(selectedMember.id)

  if (loadMembers) {
    await loadMembers()
  }

  alert('수강권이 삭제되었습니다.')
}

  async function handleRegistrationSave(e) {
    e.preventDefault()

    if (!selectedMember) {
      return
    }

    if (!registrationForm.ticket_type_id) {
      alert('수강권 종류를 선택해주세요.')
      return
    }

    if (
      !registrationForm.total_count ||
      Number(registrationForm.total_count) <= 0
    ) {
      alert('수강 횟수를 입력해주세요.')
      return
    }

    setRegistrationSaving(true)

    const registrationData = {
  member_id: selectedMember.id,

  ticket_type_id: registrationForm.ticket_type_id
    ? Number(registrationForm.ticket_type_id)
    : null,

  ticket_name: registrationForm.ticket_name,

  total_count: Number(
    registrationForm.total_count
  ),

  remaining_count: Number(
    registrationForm.remaining_count
  ),

  start_date:
    registrationForm.start_date || null,

  end_date:
    registrationForm.end_date || null,

  price: registrationForm.price
    ? Number(registrationForm.price)
    : null,

  memo: registrationForm.memo || null,
}

let error

if (editingRegistration) {
  const result = await supabase
    .from('registrations')
    .update(registrationData)
    .eq('id', editingRegistration.id)

  error = result.error
} else {
  const result = await supabase
    .from('registrations')
    .insert([
      {
        ...registrationData,
        active: true,
      },
    ])

  error = result.error
}
    if (error) {
      console.error(error)
      alert(
  editingRegistration
    ? `수강권 수정 실패: ${error.message}`
    : `수강권 등록 실패: ${error.message}`
)
      setRegistrationSaving(false)
      return
    }

    setShowRegistrationForm(false)
setEditingRegistration(null)

await loadRegistrations(selectedMember.id)

setRegistrationSaving(false)
  }

function formatPrice(price) {
  if (price === null || price === undefined) {
    return '-'
  }

  return `${Number(price).toLocaleString()}원`
}

// 유입경로별 회원 수
const channelSummary = members.reduce((acc, member) => {
  const channel = member.acquisition_channel || '미입력'

  acc[channel] = (acc[channel] || 0) + 1

  return acc
}, {})

const channelEntries = Object.entries(channelSummary)
  .sort((a, b) => b[1] - a[1])

const channelFilteredMembers =
  selectedChannel === 'all'
    ? members
    : members.filter(
        (member) =>
          (member.acquisition_channel || '미입력') ===
          selectedChannel
      )

// 회원 목록 정렬
//   - 가나다 순: 이름 기준
//   - 등록일 순(최신/오래된): members.start_date 기준
//     날짜(start_date)가 비어 있는 회원은 어느 방향에서도 항상 맨 아래
const filteredMembers = channelFilteredMembers
  .slice()
  .sort((a, b) => {
    if (memberSort === 'name_asc') {
      return String(a.name || '').localeCompare(
        String(b.name || ''),
        'ko'
      )
    }

    const aDate = a.start_date ? String(a.start_date) : ''
    const bDate = b.start_date ? String(b.start_date) : ''

    if (!aDate && !bDate) {
      return String(a.name || '').localeCompare(
        String(b.name || ''),
        'ko'
      )
    }

    if (!aDate) return 1
    if (!bDate) return -1

    return memberSort === 'date_asc'
      ? aDate.localeCompare(bDate)
      : bDate.localeCompare(aDate)
  })

// 진도 · 특이사항 통합 타임라인
//   - 강습(lessons)에 적은 특이사항 + 회원 진도 기록(member_progress_notes)을
//     날짜 최신순으로 한 목록에 합칩니다. (기본 메모는 맨 위 박스에서 편집)
const progressTimeline = selectedMember
  ? [
      ...memberLessons
        .filter((lesson) => lesson.memo && lesson.memo.trim())
        .map((lesson) => ({
          type: 'lesson',
          key: `lesson-${lesson.id}`,
          date: lesson.lesson_date || '',
          time: lesson.start_time || '',
          createdAt: '',
          lesson,
          content: lesson.memo,
        })),
      ...progressNotes.map((note) => ({
        type: 'note',
        key: `note-${note.id}`,
        date: note.note_date || '',
        time: '',
        createdAt: note.created_at || '',
        note,
        content: note.content || '',
      })),
    ].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date)
      return (
        String(b.time).localeCompare(String(a.time)) ||
        String(b.createdAt).localeCompare(String(a.createdAt))
      )
    })
  : []

// 회원의 결제완료 금액 합계 (결제이력이 바뀌면 바로 다시 계산)
const memberPaidTotal = memberPayments
  .filter((payment) => payment.payment_status === 'paid')
  .reduce(
    (sum, payment) => sum + Number(payment.amount || 0),
    0
  )

// =========================
// 회원 상세 화면
// =========================

if (selectedMember) {
    return (
      <>
        <button
          className="back-button"
          onClick={() => {
            setSelectedMember(null)
            setRegistrations([])
          }}
        >
          ← 회원 목록
        </button>

        <div className="page-header page-header-row">
          <div>
            <h1>{selectedMember.name}</h1>
            <p>회원 상세정보</p>
          </div>

          <button
  className="secondary-button"
  onClick={() => {
    setEditingMember(true)

    setMemberForm({
      name: selectedMember.name || '',
      phone: selectedMember.phone || '',
      birth_date: selectedMember.birth_date || '',
      start_date: selectedMember.start_date || '',
      acquisition_channel:
        selectedMember.acquisition_channel || '',
      acquisition_detail:
        selectedMember.acquisition_detail || '',
      memo: selectedMember.memo || '',
      active: selectedMember.active !== false,
    })
  }}
>
  정보 수정
</button>
        </div>
{editingMember && (
  <section className="panel member-form-panel">
    <h2>회원 정보 수정</h2>

    <form
      className="member-form"
      onSubmit={async (e) => {
        e.preventDefault()

        if (!memberForm.name.trim()) {
          alert('회원 이름을 입력해주세요.')
          return
        }

        setMemberSaving(true)

        const { error } = await supabase
          .from('members')
          .update({
            name: memberForm.name.trim(),
            phone: memberForm.phone || null,
            birth_date: memberForm.birth_date || null,
            start_date: memberForm.start_date || null,
            acquisition_channel:
              memberForm.acquisition_channel || null,
            acquisition_detail:
              memberForm.acquisition_detail || null,
            memo: memberForm.memo || null,
            active: memberForm.active,
          })
          .eq('id', selectedMember.id)

        if (error) {
          alert(`회원 수정 실패: ${error.message}`)
          setMemberSaving(false)
          return
        }

        const updatedMember = {
          ...selectedMember,
          name: memberForm.name.trim(),
          phone: memberForm.phone || null,
          birth_date: memberForm.birth_date || null,
          start_date: memberForm.start_date || null,
          acquisition_channel:
            memberForm.acquisition_channel || null,
          acquisition_detail:
            memberForm.acquisition_detail || null,
          memo: memberForm.memo || null,
          active: memberForm.active,
        }

        setSelectedMember(updatedMember)
        setMemberMemoDraft(updatedMember.memo || '')
        setBaseMemoSaved(false)
        setEditingMember(false)

        await loadMembers()

        setMemberSaving(false)
      }}
    >
      <div className="form-field">
        <label>이름 *</label>
        <input
          name="name"
          value={memberForm.name}
          onChange={handleMemberChange}
          required
        />
      </div>

      <div className="form-field">
        <label>연락처</label>
        <input
          name="phone"
          value={memberForm.phone}
          onChange={handleMemberChange}
          placeholder="010-1234-5678"
        />
        <small className="form-help">
          수강생 페이지 본인 확인(이름 + 전화번호)에 사용돼요.
        </small>
      </div>

      <div className="form-field">
        <label>생년월일</label>
        <input
          type="date"
          name="birth_date"
          value={memberForm.birth_date}
          onChange={handleMemberChange}
        />
      </div>

      <div className="form-field">
        <label>최초 등록일</label>
        <input
          type="date"
          name="start_date"
          value={memberForm.start_date}
          onChange={handleMemberChange}
        />
      </div>

      <div className="form-field">
        <label>유입 채널</label>
        <select
          name="acquisition_channel"
          value={memberForm.acquisition_channel}
          onChange={handleMemberChange}
        >
          <option value="">선택</option>
          <option value="숨고">숨고</option>
          <option value="인스타그램">인스타그램</option>
          <option value="네이버">네이버</option>
          <option value="당근">당근</option>
          <option value="지인소개">지인소개</option>
          <option value="오프라인">오프라인</option>
          <option value="기타">기타</option>
        </select>
      </div>

      <div className="form-field">
        <label>상세 유입경로</label>
        <input
          name="acquisition_detail"
          value={memberForm.acquisition_detail}
          onChange={handleMemberChange}
        />
      </div>

      <div className="form-field">
        <label>상태</label>
        <select
          value={memberForm.active ? 'active' : 'inactive'}
          onChange={(e) =>
            setMemberForm((prev) => ({
              ...prev,
              active: e.target.value === 'active',
            }))
          }
        >
          <option value="active">활동중</option>
          <option value="inactive">종료</option>
        </select>
      </div>

      <div className="form-field form-field-full">
        <label>진도 요약 · 기본 메모</label>
        <textarea
          name="memo"
          value={memberForm.memo}
          onChange={handleMemberChange}
          placeholder="물 공포증, 이퀄라이징 속도 등 꾸준히 기억할 내용"
        />
        <small className="form-help">
          회원 상세의 <strong>진도 · 특이사항</strong> 섹션에서도 같은 내용을 보고 편집할 수 있어요.
        </small>
      </div>

      <div className="form-actions">
        <button
          type="button"
          className="secondary-button"
          onClick={() => setEditingMember(false)}
        >
          취소
        </button>

        <button
          type="submit"
          className="primary-button"
          disabled={memberSaving}
        >
          {memberSaving ? '저장 중...' : '수정 저장'}
        </button>
        <button
  type="button"
  className="member-delete-button"
  onClick={handleMemberDelete}
  disabled={memberSaving}
>
  회원 삭제
</button>
      </div>
    </form>
  </section>
)}


        <section className="panel">
          <div className="detail-grid">
            <div className="detail-item">
              <span>연락처</span>
              <strong>
                {selectedMember.phone || '-'}
              </strong>
            </div>

            <div className="detail-item">
              <span>생년월일</span>
              <strong>
                {selectedMember.birth_date || '-'}
              </strong>
            </div>

            <div className="detail-item">
              <span>최초 등록일</span>
              <strong>
                {selectedMember.start_date || '-'}
              </strong>
            </div>

            <div className="detail-item">
              <span>상태</span>

              <strong>
                {selectedMember.active !== false
                  ? '활동중'
                  : '종료'}
              </strong>
            </div>

            <div className="detail-item">
              <span>유입 채널</span>

              <strong>
                {selectedMember.acquisition_channel ||
                  '-'}
              </strong>
            </div>

            <div className="detail-item">
              <span>상세 유입경로</span>

              <strong>
                {selectedMember.acquisition_detail ||
                  '-'}
              </strong>
            </div>
          </div>
        </section>

        {/* =====================
            진도 · 특이사항 통합
        ====================== */}
        <section className="panel progress-panel">
          <div className="panel-title detail-section-title">
            <div>
              <h2>📝 진도 · 특이사항</h2>
              <p>
                회원 기본 메모와 모든 강습의 진도·특이사항을 한 타임라인으로 모아 보고 바로 편집합니다.
              </p>
            </div>
          </div>

          <div className="progress-base-box">
            <div className="progress-base-head">
              <h3>진도 요약 · 기본 메모</h3>
              <span>
                강습 날짜와 상관없이 기억해 둘 내용 (회원 정보의 ‘진도 요약 · 기본 메모’와 같은 항목이에요)
              </span>
            </div>

            <textarea
              value={memberMemoDraft}
              onChange={(e) => {
                setMemberMemoDraft(e.target.value)
                setBaseMemoSaved(false)
              }}
              placeholder="예: 물 공포증 조금 있음 / 이퀄라이징이 느려서 천천히 / 왼쪽 귀 압력 통증 호소"
              aria-label="진도 요약 · 기본 메모"
            />

            <div className="progress-base-actions">
              {baseMemoSaved && (
                <span className="progress-saved-hint">✓ 저장됐어요</span>
              )}

              {(selectedMember.memo || '') !== (memberMemoDraft || '') && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setMemberMemoDraft(selectedMember.memo || '')
                    setBaseMemoSaved(false)
                  }}
                  disabled={baseMemoSaving}
                >
                  되돌리기
                </button>
              )}

              <button
                type="button"
                className="primary-button"
                onClick={handleBaseMemoSave}
                disabled={
                  baseMemoSaving ||
                  (selectedMember.memo || '') === (memberMemoDraft || '')
                }
              >
                {baseMemoSaving ? '저장 중...' : '기본 메모 저장'}
              </button>
            </div>
          </div>

          {progressNotesAvailable ? (
            <div className="progress-add-box">
              <div className="progress-add-grid">
                <div>
                  <label htmlFor="progress-note-date">날짜</label>
                  <input
                    id="progress-note-date"
                    type="date"
                    value={newNoteDate}
                    onChange={(e) => setNewNoteDate(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="progress-note-content">
                    새 진도 · 특이사항
                  </label>
                  <textarea
                    id="progress-note-content"
                    value={newNoteContent}
                    onChange={(e) => setNewNoteContent(e.target.value)}
                    placeholder="예: 오늘 이퀄라이징 성공 / 프렌젤 자세 교정 필요 / 다음 수업 때 컨디션 확인"
                  />
                </div>
              </div>

              <div className="progress-add-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={handleAddProgressNote}
                  disabled={noteSaving}
                >
                  {noteSaving ? '추가 중...' : '+ 진도 기록 추가'}
                </button>
              </div>
            </div>
          ) : (
            <div className="progress-notice">
              날짜를 골라 남기는 진도 기록을 쓰려면 Supabase SQL Editor에서{' '}
              <code>supabase_v2_progress_patch.sql</code>을 한 번
              실행해주세요. 지금도 기본 메모와 강습에 적은 특이사항은 아래
              타임라인에서 함께 보고 편집할 수 있어요.
            </div>
          )}

          <div className="progress-timeline">
            {memberLessonsLoading || progressNotesLoading ? (
              <div className="progress-empty">
                진도 · 특이사항을 불러오는 중...
              </div>
            ) : progressTimeline.length === 0 ? (
              <div className="progress-empty">
                아직 기록된 진도 · 특이사항이 없습니다. 위에서 새 기록을
                추가하거나, 강습 수정에서 특이사항을 적어주세요.
              </div>
            ) : (
              progressTimeline.map((item) => {
                if (item.type === 'lesson') {
                  const lesson = item.lesson
                  const isEditing =
                    String(editingLessonMemoId) === String(lesson.id)

                  return (
                    <div key={item.key} className="progress-item">
                      <div className="progress-item-date">
                        <strong>{lesson.lesson_date || '-'}</strong>
                        <span>{formatLessonTime(lesson.start_time)}</span>
                      </div>

                      <div className="progress-item-body">
                        <div className="progress-item-meta">
                          <span className="progress-kind lesson">
                            수업 기록
                          </span>
                          <span>{lesson.lesson_type || '강습'}</span>
                          <span>{lesson.location || '장소 미정'}</span>
                          <span>{lessonStatusText(lesson.status)}</span>
                        </div>

                        {isEditing ? (
                          <>
                            <textarea
                              value={editingLessonMemo}
                              onChange={(e) =>
                                setEditingLessonMemo(e.target.value)
                              }
                              aria-label="수업 진도 · 특이사항 수정"
                            />

                            <div className="progress-edit-actions">
                              <button
                                type="button"
                                className="lesson-action"
                                onClick={() => {
                                  setEditingLessonMemoId(null)
                                  setEditingLessonMemo('')
                                }}
                                disabled={memoEditSaving}
                              >
                                취소
                              </button>

                              <button
                                type="button"
                                className="primary-button progress-save-button"
                                onClick={() =>
                                  handleSaveLessonMemoEdit(lesson)
                                }
                                disabled={memoEditSaving}
                              >
                                {memoEditSaving ? '저장 중...' : '저장'}
                              </button>
                            </div>
                          </>
                        ) : (
                          <p className="progress-item-content">
                            {item.content}
                          </p>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="progress-item-actions">
                          <button
                            type="button"
                            className="lesson-action"
                            onClick={() => startLessonMemoEdit(lesson)}
                          >
                            수정
                          </button>

                          <button
                            type="button"
                            className="lesson-action progress-delete"
                            onClick={() => handleDeleteLessonMemo(lesson)}
                          >
                            삭제
                          </button>
                        </div>
                      )}
                    </div>
                  )
                }

                const note = item.note
                const isEditing = String(editingNoteId) === String(note.id)

                return (
                  <div key={item.key} className="progress-item is-note">
                    <div className="progress-item-date">
                      <strong>{note.note_date || '-'}</strong>
                      <span>직접 기록</span>
                    </div>

                    <div className="progress-item-body">
                      <div className="progress-item-meta">
                        <span className="progress-kind note">
                          진도 기록
                        </span>
                      </div>

                      {isEditing ? (
                        <>
                          <textarea
                            value={editingNoteContent}
                            onChange={(e) =>
                              setEditingNoteContent(e.target.value)
                            }
                            aria-label="진도 기록 수정"
                          />

                          <div className="progress-edit-actions">
                            <button
                              type="button"
                              className="lesson-action"
                              onClick={() => {
                                setEditingNoteId(null)
                                setEditingNoteContent('')
                              }}
                              disabled={memoEditSaving}
                            >
                              취소
                            </button>

                            <button
                              type="button"
                              className="primary-button progress-save-button"
                              onClick={() => handleSaveNoteEdit(note)}
                              disabled={memoEditSaving}
                            >
                              {memoEditSaving ? '저장 중...' : '저장'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className="progress-item-content">
                          {item.content}
                        </p>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="progress-item-actions">
                        <button
                          type="button"
                          className="lesson-action"
                          onClick={() => {
                            setEditingLessonMemoId(null)
                            setEditingNoteId(note.id)
                            setEditingNoteContent(note.content || '')
                          }}
                        >
                          수정
                        </button>

                        <button
                          type="button"
                          className="lesson-action progress-delete"
                          onClick={() => handleDeleteNote(note)}
                        >
                          삭제
                        </button>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-title detail-section-title">
            <div>
              <h2>🎫 수강권</h2>
              <p>
                회원이 보유한 수강권과 남은 횟수를
                확인합니다.
              </p>
            </div>

            <button
              className="primary-button"
              onClick={openRegistrationForm}
            >
              + 수강권 등록
            </button>
          </div>

          {showRegistrationForm && (
            <div className="registration-form-box">
              <form
                className="member-form"
                onSubmit={handleRegistrationSave}
              >
                <div className="form-field">
                  <label>
                    수강권 종류{' '}
                    <span className="required">*</span>
                  </label>

                  <select
                    value={
                      registrationForm.ticket_type_id
                    }
                    onChange={handleTicketTypeChange}
                    required
                  >
                    <option value="">
                      수강권 선택
                    </option>

                    {ticketTypes.map((ticket) => (
                      <option
                        key={ticket.id}
                        value={ticket.id}
                      >
                        {ticket.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>시작일</label>

                  <input
                    type="date"
                    name="start_date"
                    value={registrationForm.start_date}
                    onChange={handleRegistrationChange}
                  />
                </div>

                <div className="form-field">
                  <label>총 횟수</label>

                  <input
                    type="number"
                    min="1"
                    name="total_count"
                    value={
                      registrationForm.total_count
                    }
                    onChange={handleRegistrationChange}
                  />
                </div>

                <div className="form-field">
                  <label>잔여 횟수</label>

                  <input
                    type="number"
                    min="0"
                    name="remaining_count"
                    value={
                      registrationForm.remaining_count
                    }
                    onChange={handleRegistrationChange}
                  />
                </div>

                <div className="form-field">
                  <label>적용 금액</label>

                  <input
                    type="number"
                    min="0"
                    name="price"
                    value={registrationForm.price}
                    onChange={handleRegistrationChange}
                  />
                </div>

                <div className="form-field">
                  <label>만료일</label>

                  <input
                    type="date"
                    name="end_date"
                    value={registrationForm.end_date}
                    onChange={handleRegistrationChange}
                  />
                </div>

                <div className="form-field form-field-full">
                  <label>메모</label>

                  <textarea
                    name="memo"
                    value={registrationForm.memo}
                    onChange={handleRegistrationChange}
                    placeholder="회원별 수강권 관련 메모"
                  />
                </div>

                <div className="form-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() =>
                      setShowRegistrationForm(false)
                    }
                  >
                    취소
                  </button>

                  <button
                    type="submit"
                    className="primary-button"
                    disabled={registrationSaving}
                  >
                    {registrationSaving
                      ? '등록 중...'
                      : '수강권 등록'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {registrationsLoading ? (
            <div className="empty">
              수강권을 불러오는 중...
            </div>
          ) : registrations.length === 0 ? (
            <div className="empty">
              등록된 수강권이 없습니다.
            </div>
          ) : (
            <div className="registration-list">
              {registrations.map((registration) => (
                <div
                  key={registration.id}
                  className="registration-card"
                >
                  <div className="registration-card-top">
                    <div>
                      <h3>
                        {registration.ticket_name}
                      </h3>

                      <span
                        className={
                          registration.active
                            ? 'status-active'
                            : 'status-inactive'
                        }
                      >
                        {registration.active
                          ? '사용중'
                          : '종료'}
                      </span>
                    </div>

                    <div className="registration-card-actions">
  <div className="remaining-count">
    <strong>
      {registration.remaining_count}
    </strong>

    <span>
      / {registration.total_count}회
    </span>
  </div>

  <button
    type="button"
    className="registration-edit-button"
    onClick={() =>
      openRegistrationEdit(registration)
    }
  >
    수정
  </button>
  <button
  type="button"
  className="registration-delete-button"
  onClick={() => handleRegistrationDelete(registration)}
>
  삭제
</button>
</div>
                  </div>

                  <div className="registration-info">
                    <span>
                      시작일{' '}
                      <strong>
                        {registration.start_date || '-'}
                      </strong>
                    </span>

                    <span>
                      만료일{' '}
                      <strong>
                        {registration.end_date || '-'}
                      </strong>
                    </span>

                    <span>
                      금액{' '}
                      <strong>
                        {formatPrice(
                          registration.price
                        )}
                      </strong>
                    </span>
                  </div>

                  {registration.memo && (
                    <div className="registration-memo">
                      {registration.memo}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
  <div className="panel-title detail-section-title">
    <div>
      <h2>🏊 수업 이력</h2>
      <p>
        수업에 적은 진도·특이사항은 위 <strong>진도 · 특이사항</strong> 섹션에서 한꺼번에 보고 편집할 수 있어요.
      </p>
    </div>
    <span className="lesson-history-count">{memberLessons.length}건</span>
  </div>

  {memberLessonsLoading ? (
    <div className="empty">
      수업 이력을 불러오는 중...
    </div>
  ) : memberLessons.length === 0 ? (
    <div className="empty">
      아직 수업 이력이 없습니다.
    </div>
  ) : (
    <div className="member-table-wrap">
      <table className="member-table">
        <thead>
          <tr>
            <th>날짜</th>
<th>시간</th>
<th>수업</th>
<th>장소</th>
<th>수강권</th>
<th>상태</th>
          </tr>
        </thead>

        <tbody>
          {memberLessons.map((lesson) => (
            <tr key={lesson.id}>
              <td>{lesson.lesson_date}</td>

              <td>
                {formatLessonTime(lesson.start_time)}
                {lesson.end_time &&
                  ` ~ ${formatLessonTime(lesson.end_time)}`}
              </td>

              <td>{lesson.lesson_type || '-'}</td>

              <td>{lesson.location || '-'}</td>

              <td>
                {lesson.registrations?.ticket_name || '-'}
              </td>

              <td>
                <span
                  className={
                    lesson.status === 'attended'
                      ? 'lesson-status attended'
                      : lesson.status === 'cancelled'
                        ? 'lesson-status cancelled'
                        : lesson.status === 'absent'
                          ? 'lesson-status absent'
                          : 'lesson-status scheduled'
                  }
                >
                  {lessonStatusText(lesson.status)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )}
</section>

        <section className="panel">
  <div className="panel-title detail-section-title">
    <div>
      <h2>💳 결제 이력</h2>
      <p>
        회원의 결제 및 환불 내역을 관리합니다.
      </p>
    </div>

    <button
      className="primary-button"
      onClick={openPaymentForm}
    >
      + 결제 등록
    </button>
  </div>

  {showPaymentForm && (
    <div className="registration-form-box">
      <form
        className="member-form"
        onSubmit={handlePaymentSave}
      >
        <div className="form-field">
          <label>수강권</label>

          <select
            name="registration_id"
            value={paymentForm.registration_id}
            onChange={handlePaymentChange}
          >
            <option value="">
              수강권 선택
            </option>

            {registrations.map((registration) => (
              <option
                key={registration.id}
                value={registration.id}
              >
                {registration.ticket_name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label>
            결제일{' '}
            <span className="required">*</span>
          </label>

          <input
            type="date"
            name="payment_date"
            value={paymentForm.payment_date}
            onChange={handlePaymentChange}
            required
          />
        </div>

        <div className="form-field">
          <label>
            결제 금액{' '}
            <span className="required">*</span>
          </label>

          <input
            type="number"
            min="0"
            name="amount"
            value={paymentForm.amount}
            onChange={handlePaymentChange}
            placeholder="예: 150000"
            required
          />
        </div>

        <div className="form-field">
          <label>결제수단</label>

          <select
            name="payment_method"
            value={paymentForm.payment_method}
            onChange={handlePaymentChange}
          >
            <option value="계좌이체">
              계좌이체
            </option>

            <option value="카드">
              카드
            </option>

            <option value="현금">
              현금
            </option>

            <option value="기타">
              기타
            </option>
          </select>
        </div>

        <div className="form-field">
          <label>결제 상태</label>

          <select
            name="payment_status"
            value={paymentForm.payment_status}
            onChange={handlePaymentChange}
          >
            <option value="paid">
              결제완료
            </option>

            <option value="unpaid">
              미결제
            </option>

            <option value="refunded">
              환불
            </option>
          </select>
        </div>

        <div className="form-field form-field-full">
          <label>메모</label>

          <textarea
            name="memo"
            value={paymentForm.memo}
            onChange={handlePaymentChange}
            placeholder="결제 관련 메모"
          />
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() =>
              setShowPaymentForm(false)
            }
          >
            취소
          </button>

          <button
            type="submit"
            className="primary-button"
            disabled={paymentSaving}
          >
            {paymentSaving
  ? '저장 중...'
  : editingPayment
    ? '수정 저장'
    : '결제 등록'}
          </button>
        </div>
      </form>
    </div>
  )}

  {!memberPaymentsLoading && memberPayments.length > 0 && (
    <div className="member-payment-summary">
      <span>결제완료 합계</span>
      <strong>{formatPrice(memberPaidTotal)}</strong>
      <small>총 {memberPayments.length}건</small>
    </div>
  )}

  {memberPaymentsLoading ? (
    <div className="empty">
      결제 이력을 불러오는 중...
    </div>
  ) : memberPayments.length === 0 ? (
    <div className="empty">
      아직 결제 이력이 없습니다.
    </div>
  ) : (
    <>
      <div className="member-table-wrap payment-table-wrap">
        <table className="member-table">
          <thead>
            <tr>
              <th>결제일</th>
              <th>수강권</th>
              <th>금액</th>
              <th>결제수단</th>
              <th>상태</th>
              <th>메모</th>
              <th>관리</th>
            </tr>
          </thead>

          <tbody>
            {memberPayments.map((payment) => (
              <tr key={payment.id}>
                <td>
                  {payment.payment_date || '-'}
                </td>

                <td>
                  {payment.registrations?.ticket_name ||
                    '-'}
                </td>

                <td>
                  <strong>
                    {formatPrice(payment.amount)}
                  </strong>
                </td>

                <td>
                  {payment.payment_method || '-'}
                </td>

                <td>
                  {payment.payment_status === 'paid'
                    ? '결제완료'
                    : payment.payment_status === 'refunded'
                      ? '환불'
                      : '미결제'}
                </td>

                <td>
                  {payment.memo || '-'}
                </td>

                <td>
                  <div className="payment-action-buttons">
                    <button
                      type="button"
                      className="lesson-action"
                      onClick={() => openPaymentEdit(payment)}
                    >
                      수정
                    </button>

                    <button
                      type="button"
                      className="payment-delete-button"
                      disabled={deletingPaymentId !== null}
                      onClick={() =>
                        handlePaymentDelete(payment)
                      }
                    >
                      {deletingPaymentId === payment.id
                        ? '삭제 중...'
                        : '삭제'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 모바일: 회원 결제이력 카드 */}
      <div className="payment-mobile-list member-payment-mobile-list">
        {memberPayments.map((payment) => (
          <div key={payment.id} className="payment-mobile-card">
            <div className="payment-mobile-card-top">
              <strong>
                {payment.registrations?.ticket_name || '-'}
              </strong>

              <span
                className={`payment-mobile-status ${
                  payment.payment_status === 'paid'
                    ? 'status-active'
                    : 'status-inactive'
                }`}
              >
                {payment.payment_status === 'paid'
                  ? '결제완료'
                  : payment.payment_status === 'refunded'
                    ? '환불'
                    : '미결제'}
              </span>
            </div>

            <div className="payment-mobile-amount">
              {formatPrice(payment.amount)}
            </div>

            <div className="payment-mobile-grid">
              <div>
                <span>결제일</span>
                <strong>{payment.payment_date || '-'}</strong>
              </div>

              <div>
                <span>결제수단</span>
                <strong>{payment.payment_method || '-'}</strong>
              </div>
            </div>

            {payment.memo && (
              <div className="payment-mobile-memo">
                <span>메모</span>
                <p>{payment.memo}</p>
              </div>
            )}

            <div className="payment-mobile-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => openPaymentEdit(payment)}
              >
                수정
              </button>

              <button
                type="button"
                className="payment-delete-button"
                disabled={deletingPaymentId !== null}
                onClick={() => handlePaymentDelete(payment)}
              >
                {deletingPaymentId === payment.id
                  ? '삭제 중...'
                  : '삭제'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  )}
</section>
      </>
    )
  }

  // =========================
  // 회원 목록 화면
  // =========================

  return (
    <>
      <div className="page-header page-header-row">
        <div>
          <h1>👤 회원 관리</h1>
          <p>회원 정보를 등록하고 관리합니다.</p>
        </div>

        <button
          className="primary-button"
          onClick={() =>
            setShowMemberForm(!showMemberForm)
          }
        >
          {showMemberForm ? '닫기' : '+ 회원 등록'}
        </button>
      </div>

      <section className="panel">
  <div className="panel-title member-list-title">
    <h2>📣 유입경로 현황</h2>
    <span>{filteredMembers.length}명</span>
  </div>

  {channelEntries.length === 0 ? (
    <div className="empty">
      등록된 회원이 없습니다.
    </div>
  ) : (
    <div className="channel-summary-grid">
      <button
  type="button"
  className={`channel-summary-card channel-filter-all ${
    selectedChannel === 'all' ? 'selected' : ''
  }`}
  onClick={() => setSelectedChannel('all')}
>
  <span>전체</span>
  <strong>{members.length}명</strong>
</button>

{channelEntries.map(([channel, count]) => (
  <button
    type="button"
    key={channel}
    className={`channel-summary-card ${
      selectedChannel === channel ? 'selected' : ''
    }`}
    onClick={() => setSelectedChannel(channel)}
  >
    <span>{channel}</span>
    <strong>{count}명</strong>
  </button>
))}
    </div>
  )}
</section>

      {showMemberForm && (
        <section className="panel member-form-panel">
          <h2>새 회원 등록</h2>

          <form
            className="member-form"
            onSubmit={handleMemberSave}
          >
            <div className="form-field">
              <label>이름 *</label>

              <input
                name="name"
                value={memberForm.name}
                onChange={handleMemberChange}
                required
              />
            </div>

            <div className="form-field">
              <label>연락처</label>

              <input
                name="phone"
                value={memberForm.phone}
                onChange={handleMemberChange}
                placeholder="010-1234-5678"
              />

              <small className="form-help">
                수강생 페이지 본인 확인(이름 + 전화번호)에 사용돼요.
              </small>
            </div>

            <div className="form-field">
              <label>생년월일</label>

              <input
                type="date"
                name="birth_date"
                value={memberForm.birth_date}
                onChange={handleMemberChange}
              />
            </div>

            <div className="form-field">
              <label>최초 등록일</label>

              <input
                type="date"
                name="start_date"
                value={memberForm.start_date}
                onChange={handleMemberChange}
              />
            </div>

            <div className="form-field">
              <label>유입 채널</label>

              <select
                name="acquisition_channel"
                value={
                  memberForm.acquisition_channel
                }
                onChange={handleMemberChange}
              >
                <option value="">선택</option>
                <option value="숨고">숨고</option>
                <option value="인스타그램">
                  인스타그램
                </option>
                <option value="네이버">네이버</option>
                <option value="당근">당근</option>
                <option value="지인소개">
                  지인소개
                </option>
                <option value="오프라인">
                  오프라인
                </option>
                <option value="기타">기타</option>
              </select>
            </div>

            <div className="form-field">
              <label>상세 유입경로</label>

              <input
                name="acquisition_detail"
                value={
                  memberForm.acquisition_detail
                }
                onChange={handleMemberChange}
              />
            </div>

            <div className="form-field form-field-full">
              <label>진도 요약 · 기본 메모</label>

              <textarea
                name="memo"
                value={memberForm.memo}
                onChange={handleMemberChange}
                placeholder="물 공포증, 이퀄라이징 속도 등 꾸준히 기억할 내용"
              />

              <small className="form-help">
                등록 후 회원 상세의 <strong>진도 · 특이사항</strong> 섹션에서 강습 기록과 함께 보고 편집할 수 있어요.
              </small>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() =>
                  setShowMemberForm(false)
                }
              >
                취소
              </button>

              <button
                type="submit"
                className="primary-button"
                disabled={memberSaving}
              >
                {memberSaving
                  ? '저장 중...'
                  : '회원 저장'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="panel">
        <div className="panel-title member-list-title">
          <h2>
  👤 회원 목록
  {selectedChannel !== 'all' && (
    <span className="member-filter-label">
      {selectedChannel}
    </span>
  )}
</h2>
          <span>{members.length}명</span>
        </div>

        {!membersLoading && members.length > 0 && (
          <div className="member-sort-bar">
            <span className="member-sort-label">정렬</span>

            <div
              className="member-sort-buttons"
              role="group"
              aria-label="회원 목록 정렬"
            >
              <button
                type="button"
                className={`member-sort-button ${
                  memberSort === 'date_desc' ? 'active' : ''
                }`}
                aria-pressed={memberSort === 'date_desc'}
                onClick={() => setMemberSort('date_desc')}
              >
                등록일 최신순
              </button>

              <button
                type="button"
                className={`member-sort-button ${
                  memberSort === 'date_asc' ? 'active' : ''
                }`}
                aria-pressed={memberSort === 'date_asc'}
                onClick={() => setMemberSort('date_asc')}
              >
                등록일 오래된순
              </button>

              <button
                type="button"
                className={`member-sort-button ${
                  memberSort === 'name_asc' ? 'active' : ''
                }`}
                aria-pressed={memberSort === 'name_asc'}
                onClick={() => setMemberSort('name_asc')}
              >
                가나다 순
              </button>
            </div>
          </div>
        )}

        {membersLoading ? (
          <div className="empty">
            불러오는 중...
          </div>
        ) : members.length === 0 ? (
          <div className="empty">
            등록된 회원이 없습니다.
          </div>
        ) : (
          <div className="member-table-wrap">
            <table className="member-table">
              <thead>
  <tr>
    <th>이름</th>
    <th>연락처</th>
    <th>등록일</th>
    <th>유입채널</th>
    <th>잔여 횟수</th>
    <th>상태</th>
  </tr>
</thead>

              <tbody>
                {filteredMembers.map((member) => (
                  <tr
                    key={member.id}
                    className="clickable-row"
                    onClick={() =>
                      openMember(member)
                    }
                  >
                    <td>
                      <strong className="member-name-link">
                        {member.name}
                      </strong>
                    </td>

                    <td>
                      {member.phone || '-'}
                    </td>

                    <td>
                      {member.start_date || '-'}
                    </td>

                    <td>
                      {member.acquisition_channel ||
                        '-'}
                    </td>
<td>
  {(() => {
    const activeRegistrations =
      member.registrations?.filter(
        (item) =>
          item.active !== false &&
          Number(item.remaining_count || 0) > 0
      ) || []

    if (activeRegistrations.length === 0) {
      return (
        <span className="remaining-low">
          0회
        </span>
      )
    }

    const totalRemaining =
      activeRegistrations.reduce(
        (sum, item) =>
          sum + Number(item.remaining_count || 0),
        0
      )
const channelSummary = members.reduce((acc, member) => {
  const channel = member.acquisition_channel || '미입력'

  acc[channel] = (acc[channel] || 0) + 1

  return acc
}, {})

const channelEntries = Object.entries(channelSummary)
  .sort((a, b) => b[1] - a[1])
    return (
      <span
        className={
          totalRemaining <= 3
            ? 'remaining-low'
            : ''
        }
      >
        {totalRemaining}회
      </span>
    )
  })()}
</td>
                    <td>
                      <span
                        className={
                          member.active !== false
                            ? 'status-active'
                            : 'status-inactive'
                        }
                      >
                        {member.active !== false
                          ? '활동중'
                          : '종료'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}

export default Members