import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

function Members({ members, loadMembers, membersLoading }) {
  const [showMemberForm, setShowMemberForm] = useState(false)
  const [memberSaving, setMemberSaving] = useState(false)

  const [selectedMember, setSelectedMember] = useState(null)
  const [memberLessons, setMemberLessons] = useState([])
const [memberLessonsLoading, setMemberLessonsLoading] = useState(false)
const [memberPayments, setMemberPayments] = useState([])
const [memberPaymentsLoading, setMemberPaymentsLoading] = useState(false)

const [showPaymentForm, setShowPaymentForm] = useState(false)
const [paymentSaving, setPaymentSaving] = useState(false)
const [selectedChannel, setSelectedChannel] = useState('all')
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
async function loadMemberPayments(memberId) {
  setMemberPaymentsLoading(true)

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

  await Promise.all([
    loadRegistrations(member.id),
    loadMemberLessons(member.id),
    loadMemberPayments(member.id),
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
  const filteredMembers =
  selectedChannel === 'all'
    ? members
    : members.filter(
        (member) =>
          (member.acquisition_channel || '미입력') ===
          selectedChannel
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
        <label>메모</label>
        <textarea
          name="memo"
          value={memberForm.memo}
          onChange={handleMemberChange}
        />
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

          <div className="detail-memo">
            <span>메모</span>

            <p>
              {selectedMember.memo ||
                '등록된 메모가 없습니다.'}
            </p>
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
  <div className="panel-title member-list-title">
    <h2>🏊 수업 이력</h2>
    <span>{memberLessons.length}건</span>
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
<th>특이사항</th>
            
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
              <td>
  {lesson.memo || '-'}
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

  {memberPaymentsLoading ? (
    <div className="empty">
      결제 이력을 불러오는 중...
    </div>
  ) : memberPayments.length === 0 ? (
    <div className="empty">
      아직 결제 이력이 없습니다.
    </div>
  ) : (
    <div className="member-table-wrap">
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
  <button
    type="button"
    className="lesson-action"
    onClick={() => {
      setEditingPayment(payment)

      setPaymentForm({
        registration_id: payment.registration_id
          ? String(payment.registration_id)
          : '',
        payment_date: payment.payment_date || '',
        amount: payment.amount || '',
        payment_method:
          payment.payment_method || '계좌이체',
        payment_status:
          payment.payment_status || 'paid',
        memo: payment.memo || '',
      })

      setShowPaymentForm(true)
    }}
  >
    수정
  </button>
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
              <label>메모</label>

              <textarea
                name="memo"
                value={memberForm.memo}
                onChange={handleMemberChange}
              />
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