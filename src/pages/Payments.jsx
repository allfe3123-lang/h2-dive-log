import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'

function Payments({ paymentsVersion = 0, onPaymentsChanged }) {
  const [ticketTypes, setTicketTypes] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingTicket, setEditingTicket] = useState(null)
const [startDate, setStartDate] = useState('')
const [endDate, setEndDate] = useState('')
const [appliedStartDate, setAppliedStartDate] = useState('')
const [appliedEndDate, setAppliedEndDate] = useState('')
const [selectedQuickMonth, setSelectedQuickMonth] = useState('')
function applyMonthFilter(monthOffset = 0) {
  const now = new Date()
  const target = new Date(
    now.getFullYear(),
    now.getMonth() + monthOffset,
    1
  )



  const year = target.getFullYear()
  const month = String(target.getMonth() + 1).padStart(2, '0')

  const lastDay = new Date(
    year,
    target.getMonth() + 1,
    0
  ).getDate()

  const start = `${year}-${month}-01`
  const end = `${year}-${month}-${String(lastDay).padStart(2, '0')}`

  setStartDate(start)
  setEndDate(end)
  setAppliedStartDate(start)
  setAppliedEndDate(end)
  setSelectedQuickMonth(`${year}-${month}`)
}
function applySelectedMonth(value) {
  setSelectedQuickMonth(value)

  if (!value) return

  const [year, month] = value.split('-')

  const lastDay = new Date(
    Number(year),
    Number(month),
    0
  ).getDate()

  const start = `${year}-${month}-01`
  const end = `${year}-${month}-${String(lastDay).padStart(2, '0')}`

  setStartDate(start)
  setEndDate(end)
  setAppliedStartDate(start)
  setAppliedEndDate(end)
}
  const [payments, setPayments] = useState([])
  const [paymentsLoading, setPaymentsLoading] = useState(true)
  const [deletingId, setDeletingId] = useState(null)

  const [form, setForm] = useState({
    name: '',
    total_count: '',
    price: '',
    validity_days: '',
    memo: '',
  })

  useEffect(() => {
    loadTicketTypes()
  }, [])

  // 결제 내역은 페이지를 열 때 + 다른 화면(회원 → 결제이력)에서 결제가 삭제되어
  // paymentsVersion 이 바뀔 때마다 다시 불러옵니다.
  const paymentsFirstRender = useRef(true)

  useEffect(() => {
    if (paymentsFirstRender.current) {
      paymentsFirstRender.current = false
      loadPayments()
      return
    }

    loadPayments({ silent: true })
  }, [paymentsVersion])

  // =========================
  // 수강권 종류
  // =========================

  async function loadTicketTypes() {
    setLoading(true)

    const { data, error } = await supabase
      .from('ticket_types')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      console.error(error)
      alert(`수강권을 불러오지 못했습니다: ${error.message}`)
    } else {
      setTicketTypes(data || [])
    }

    setLoading(false)
  }

  // =========================
  // 전체 결제내역
  // =========================

  async function loadPayments({ silent = false } = {}) {
    if (!silent) {
      setPaymentsLoading(true)
    }

    // 결제내역
    const { data: paymentData, error: paymentError } =
      await supabase
        .from('payments')
        .select('*')
        .order('payment_date', { ascending: false })
        .order('created_at', { ascending: false })

    if (paymentError) {
      console.error(paymentError)
      alert(`결제 내역을 불러오지 못했습니다: ${paymentError.message}`)
      setPaymentsLoading(false)
      return
    }

    // 회원
    const { data: memberData, error: memberError } =
      await supabase
        .from('members')
        .select('id, name')

    if (memberError) {
      console.error(memberError)
      setPaymentsLoading(false)
      return
    }

    // 회원별 수강권
    const { data: registrationData, error: registrationError } =
      await supabase
        .from('registrations')
        .select('id, ticket_name')

    if (registrationError) {
      console.error(registrationError)
      setPaymentsLoading(false)
      return
    }

    const mergedPayments = (paymentData || []).map((payment) => {
      const member = (memberData || []).find(
        (item) =>
          Number(item.id) === Number(payment.member_id)
      )

      const registration = (registrationData || []).find(
        (item) =>
          Number(item.id) === Number(payment.registration_id)
      )

      return {
        ...payment,
        member_name: member?.name || '-',
        ticket_name: registration?.ticket_name || '-',
      }
    })

    setPayments(mergedPayments)
    setPaymentsLoading(false)
  }

  // =========================
  // 결제 내역 삭제
  // =========================

  async function handlePaymentDelete(payment) {
    if (deletingId !== null) return

    const amountText = `${Number(payment.amount || 0).toLocaleString()}원`

    const ok = window.confirm(
      `${payment.member_name}님의 ${payment.payment_date || '-'} ${amountText} 결제 내역을 삭제할까요?\n\n※ 이 작업은 되돌릴 수 없으며, 연결된 수강권은 그대로 유지됩니다.\n※ 연결된 수강권이 있다면 별도로 수정/삭제해 주세요.`
    )

    if (!ok) return

    setDeletingId(payment.id)

    const { data, error } = await supabase
      .from('payments')
      .delete()
      .eq('id', payment.id)
      .select('id')

    if (error) {
      console.error(error)
      alert('결제 삭제 실패: ' + error.message)
      setDeletingId(null)
      return
    }

    if (!data || data.length === 0) {
      alert(
        '삭제된 결제 내역이 없습니다.\nSupabase 삭제 권한(RLS)을 확인해주세요.'
      )
      setDeletingId(null)
      return
    }

    // 목록에서 즉시 제거 → 합계/요약도 바로 다시 계산됩니다.
    setPayments((prev) =>
      prev.filter((item) => Number(item.id) !== Number(payment.id))
    )
    setDeletingId(null)

    // 회원 → 결제이력 화면에도 삭제 사실을 알려 즉시 갱신합니다.
    if (onPaymentsChanged) {
      onPaymentsChanged()
    }
  }

  // =========================
  // 수강권 등록
  // =========================

  function handleChange(e) {
    const { name, value } = e.target

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

 async function handleSave(e) {
  e.preventDefault()

  if (!form.name.trim()) {
    alert('수강권 이름을 입력해주세요.')
    return
  }

  if (!form.total_count || Number(form.total_count) <= 0) {
    alert('수강 횟수를 입력해주세요.')
    return
  }

  setSaving(true)

  const ticketData = {
    name: form.name.trim(),

    total_count: Number(form.total_count),

    price: form.price
      ? Number(form.price)
      : null,

    validity_days: form.validity_days
      ? Number(form.validity_days)
      : null,

    memo: form.memo || null,
  }

  let error

  if (editingTicket) {
    const result = await supabase
      .from('ticket_types')
      .update(ticketData)
      .eq('id', editingTicket.id)

    error = result.error
  } else {
    const result = await supabase
      .from('ticket_types')
      .insert([
        {
          ...ticketData,
          active: true,
        },
      ])

    error = result.error
  }

  if (error) {
    console.error(error)

    alert(
      editingTicket
        ? `수강권 수정 실패: ${error.message}`
        : `수강권 등록 실패: ${error.message}`
    )

    setSaving(false)
    return
  }

  setForm({
    name: '',
    total_count: '',
    price: '',
    validity_days: '',
    memo: '',
  })

  setShowForm(false)
  setEditingTicket(null)

  await loadTicketTypes()

  setSaving(false)
}
async function handleTicketDelete(ticket) {
  const ok = window.confirm(
    `'${ticket.name}' 수강권 종류를 삭제하시겠습니까?\n\n삭제 후에는 복구할 수 없습니다.`
  )

  if (!ok) return

  // 회원에게 발급된 수강권이 있는지 확인
  const { count, error: checkError } = await supabase
    .from('registrations')
    .select('id', { count: 'exact', head: true })
    .eq('ticket_type_id', ticket.id)

  if (checkError) {
    alert(
      `수강권 사용 여부 확인 실패: ${checkError.message}`
    )
    return
  }

  if (count > 0) {
    alert(
      `이 수강권은 회원에게 ${count}건 발급된 내역이 있어 삭제할 수 없습니다.\n\n회원의 수강권 기록을 먼저 확인해주세요.`
    )
    return
  }

  // 수강권 종류 삭제
  const { data, error } = await supabase
    .from('ticket_types')
    .delete()
    .eq('id', ticket.id)
    .select('id')

  if (error) {
    console.error(error)
    alert(`수강권 삭제 실패: ${error.message}`)
    return
  }

  if (!data || data.length === 0) {
    alert(
      '삭제된 수강권이 없습니다.\nSupabase 삭제 권한(RLS)을 확인해주세요.'
    )
    return
  }

  await loadTicketTypes()

  alert(`'${ticket.name}' 수강권이 삭제되었습니다.`)
}


/* =========================
   수강권 종류 수정
========================= */

function openTicketEdit(ticket) {
  setEditingTicket(ticket)

  setForm({
    name: ticket.name || '',
    total_count: ticket.total_count || '',
    price: ticket.price ?? '',
    validity_days: ticket.validity_days ?? '',
    memo: ticket.memo || '',
  })

  setShowForm(true)

  window.scrollTo({
    top: 0,
    behavior: 'smooth',
  })
}

  // =========================
  // 표시 함수
  // =========================

  function formatPrice(price) {
    if (price === null || price === undefined) {
      return '-'
    }

    return `${Number(price).toLocaleString()}원`
  }

  function getPaymentStatus(status) {
    if (status === 'paid') {
      return '결제완료'
    }

    if (status === 'refunded') {
      return '환불'
    }

    if (status === 'unpaid') {
      return '미결제'
    }

    return status || '-'
  }

  function getPaymentStatusClass(status) {
    if (status === 'paid') {
      return 'status-active'
    }

    return 'status-inactive'
  }

 const filteredPayments = payments.filter((payment) => {
  if (!payment.payment_date) return false

  if (
    appliedStartDate &&
    payment.payment_date < appliedStartDate
  ) {
    return false
  }

  if (
    appliedEndDate &&
    payment.payment_date > appliedEndDate
  ) {
    return false
  }

  return true
})

function getMethodTotal(method) {
  return filteredPayments
    .filter(
      (payment) =>
        payment.payment_status === 'paid' &&
        payment.payment_method === method
    )
    .reduce(
      (sum, payment) =>
        sum + Number(payment.amount || 0),
      0
    )
}

const cardTotal = getMethodTotal('카드')
const transferTotal = getMethodTotal('계좌이체')
const cashTotal = getMethodTotal('현금')
const etcTotal = getMethodTotal('기타')

const grandTotal =
  cardTotal +
  transferTotal +
  cashTotal +
  etcTotal

  return (
    <>
      <div className="page-header page-header-row">
        <div>
          <h1>💳 수강권 · 결제</h1>

          <p>
            수강권 종류와 회원별 결제 내역을 관리합니다.
          </p>
        </div>

        <button
          className="primary-button"
          onClick={() => {
  setEditingTicket(null)

  setForm({
    name: '',
    total_count: '',
    price: '',
    validity_days: '',
    memo: '',
  })

  setShowForm(!showForm)
}}
        >
          {showForm ? '닫기' : '+ 수강권 종류 등록'}
        </button>
      </div>

      {/* =====================
          수강권 등록 폼
      ====================== */}

      {showForm && (
        <section className="panel member-form-panel">
          <h2>
  {editingTicket
    ? '수강권 종류 수정'
    : '새 수강권 종류'}
</h2>

          <form
            className="member-form"
            onSubmit={handleSave}
          >
            <div className="form-field">
              <label>
                수강권 이름{' '}
                <span className="required">*</span>
              </label>

              <input
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="예: 개인레슨 10회권"
                required
              />
            </div>

            <div className="form-field">
              <label>
                수강 횟수{' '}
                <span className="required">*</span>
              </label>

              <input
                type="number"
                min="1"
                name="total_count"
                value={form.total_count}
                onChange={handleChange}
                placeholder="예: 10"
                required
              />
            </div>

            <div className="form-field">
              <label>기본 금액</label>

              <input
                type="number"
                min="0"
                name="price"
                value={form.price}
                onChange={handleChange}
                placeholder="예: 500000"
              />
            </div>

            <div className="form-field">
              <label>기본 유효기간</label>

              <input
                type="number"
                min="1"
                name="validity_days"
                value={form.validity_days}
                onChange={handleChange}
                placeholder="예: 90"
              />

              <small className="form-help">
                시작일부터 적용할 일수를 입력합니다.
              </small>
            </div>

            <div className="form-field form-field-full">
              <label>메모</label>

              <textarea
                name="memo"
                value={form.memo}
                onChange={handleChange}
                placeholder="수강권 관련 메모"
              />
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setShowForm(false)}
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
  : editingTicket
    ? '수정 저장'
    : '수강권 저장'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* =====================
          수강권 종류
      ====================== */}

      <section className="panel ticket-types-panel">
        <div className="panel-title member-list-title">
          <h2>🎫 수강권 종류</h2>
          <span>{ticketTypes.length}개</span>
        </div>

        {loading ? (
          <div className="empty">
            수강권을 불러오는 중...
          </div>
        ) : ticketTypes.length === 0 ? (
          <div className="empty">
            등록된 수강권 종류가 없습니다.
          </div>
        ) : (
          <div className="member-table-wrap">
            <table className="member-table">
              <thead>
                <tr>
                  <th>수강권</th>
                  <th>횟수</th>
                  <th>기본 금액</th>
                  <th>유효기간</th>
                  <th>상태</th>
                  <th>관리</th>
                </tr>
              </thead>

              <tbody>
                {ticketTypes.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <strong>{ticket.name}</strong>
                    </td>

                    <td>{ticket.total_count}회</td>

                    <td>
                      {formatPrice(ticket.price)}
                    </td>

                    <td>
                      {ticket.validity_days
                        ? `${ticket.validity_days}일`
                        : '-'}
                    </td>

                    <td>
                      <span
                        className={
                          ticket.active
                            ? 'status-active'
                            : 'status-inactive'
                        }
                      >
                        {ticket.active
                          ? '사용중'
                          : '중지'}
                      </span>
                    </td>
                    <td>
  <button
  type="button"
  className="registration-edit-button"
  onClick={() => {
    console.log('수정 클릭', ticket)
    openTicketEdit(ticket)
  }}
>
  수정
</button>
<button
  type="button"
  className="ticket-delete-button"
  onClick={() => handleTicketDelete(ticket)}
>
  삭제
</button>
</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* =====================
          전체 결제 내역
      ====================== */}

     <section className="panel payment-history-panel">
 <div className="payment-search-box">

  <div className="payment-search-top">
    <div>
      <h2>🧾 결제 내역</h2>
      <p>월을 선택하거나 원하는 기간을 직접 조회할 수 있습니다.</p>
    </div>

    <button
      type="button"
      className="secondary-button"
      onClick={() => {
        setStartDate('')
        setEndDate('')
        setAppliedStartDate('')
        setAppliedEndDate('')
        setSelectedQuickMonth('')
      }}
    >
      전체보기
    </button>
  </div>

  <div className="payment-search-controls">
  <button
    type="button"
    className="month-chip"
    onClick={() => applyMonthFilter(0)}
  >
    이번 달
  </button>

  <button
    type="button"
    className="month-chip"
    onClick={() => applyMonthFilter(-1)}
  >
    지난 달
  </button>

  <input
    type="month"
    className="month-picker"
    value={selectedQuickMonth}
    onChange={(e) =>
      applySelectedMonth(e.target.value)
    }
  />

  <div className="payment-date-field inline-date-field">
    <label>시작일</label>

    <input
      type="date"
      value={startDate}
      onChange={(e) =>
        setStartDate(e.target.value)
      }
    />
  </div>

  <span className="period-symbol">~</span>

  <div className="payment-date-field inline-date-field">
    <label>종료일</label>

    <input
      type="date"
      value={endDate}
      onChange={(e) =>
        setEndDate(e.target.value)
      }
    />
  </div>

  <button
    type="button"
    className="primary-button payment-search-button"
    onClick={() => {
      if (
        startDate &&
        endDate &&
        startDate > endDate
      ) {
        alert('시작일이 종료일보다 늦습니다.')
        return
      }

      setAppliedStartDate(startDate)
      setAppliedEndDate(endDate)
      setSelectedQuickMonth('')
    }}
  >
    조회
  </button>
</div>

  <div className="payment-method-summary">
    <div className="payment-summary-item">
      <span>카드</span>
      <strong>{formatPrice(cardTotal)}</strong>
    </div>

    <div className="payment-summary-item">
      <span>계좌이체</span>
      <strong>{formatPrice(transferTotal)}</strong>
    </div>

    <div className="payment-summary-item">
      <span>현금</span>
      <strong>{formatPrice(cashTotal)}</strong>
    </div>

    <div className="payment-summary-item">
      <span>기타</span>
      <strong>{formatPrice(etcTotal)}</strong>
    </div>

    <div className="payment-summary-item payment-summary-total">
      <span>결제 합계</span>
      <strong>{formatPrice(grandTotal)}</strong>
    </div>
  </div>

  {(appliedStartDate || appliedEndDate) && (
    <div className="payment-current-filter">
      조회기간&nbsp;
      <strong>
        {appliedStartDate || '처음'} ~ {appliedEndDate || '현재'}
      </strong>
      &nbsp;·&nbsp; {filteredPayments.length}건
    </div>
  )}
</div>

  {paymentsLoading ? (
          <div className="empty">
            결제 내역을 불러오는 중...
          </div>
        ) : payments.length === 0 ? (
          <div className="empty">
            등록된 결제 내역이 없습니다.
          </div>
        ) : (
          <>
            <div className="member-table-wrap payment-table-wrap">
              <table className="member-table">
                <thead>
                  <tr>
                    <th>결제일</th>
                    <th>회원</th>
                    <th>수강권</th>
                    <th>금액</th>
                    <th>결제수단</th>
                    <th>상태</th>
                    <th>메모</th>
                    <th>관리</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredPayments.map((payment) => (
                    <tr key={payment.id}>
                      <td>
                        {payment.payment_date || '-'}
                      </td>

                      <td>
                        <strong>
                          {payment.member_name}
                        </strong>
                      </td>

                      <td>
                        {payment.ticket_name}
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
                        <span
                          className={getPaymentStatusClass(
                            payment.payment_status
                          )}
                        >
                          {getPaymentStatus(
                            payment.payment_status
                          )}
                        </span>
                      </td>

                      <td>
                        {payment.memo || '-'}
                      </td>

                      <td>
                        <button
                          type="button"
                          className="payment-delete-button"
                          disabled={deletingId !== null}
                          onClick={() =>
                            handlePaymentDelete(payment)
                          }
                        >
                          {deletingId === payment.id
                            ? '삭제 중...'
                            : '삭제'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 모바일: 결제 내역 카드 */}
            <div className="payment-mobile-list">
              {filteredPayments.length === 0 ? (
                <div className="empty">
                  조회된 결제 내역이 없습니다.
                </div>
              ) : (
                filteredPayments.map((payment) => (
                  <div
                    key={payment.id}
                    className="payment-mobile-card"
                  >
                    <div className="payment-mobile-card-top">
                      <strong>
                        {payment.member_name}
                      </strong>

                      <span
                        className={`payment-mobile-status ${getPaymentStatusClass(
                          payment.payment_status
                        )}`}
                      >
                        {getPaymentStatus(
                          payment.payment_status
                        )}
                      </span>
                    </div>

                    <div className="payment-mobile-amount">
                      {formatPrice(payment.amount)}
                    </div>

                    <div className="payment-mobile-grid">
                      <div>
                        <span>결제일</span>
                        <strong>
                          {payment.payment_date || '-'}
                        </strong>
                      </div>

                      <div>
                        <span>수강권</span>
                        <strong>
                          {payment.ticket_name}
                        </strong>
                      </div>

                      <div>
                        <span>결제수단</span>
                        <strong>
                          {payment.payment_method || '-'}
                        </strong>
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
                        className="payment-delete-button"
                        disabled={deletingId !== null}
                        onClick={() =>
                          handlePaymentDelete(payment)
                        }
                      >
                        {deletingId === payment.id
                          ? '삭제 중...'
                          : '삭제'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </section>
    </>
  )
}

export default Payments