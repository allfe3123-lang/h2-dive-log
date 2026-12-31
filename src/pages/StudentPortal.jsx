import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../supabase'
import MonthCalendar from '../components/MonthCalendar'
import { copyText } from '../utils/clipboard'
import {
  formatKstDateTime,
  getKstDateString,
  getKstMonthDate,
} from '../utils/kst'
import {
  REFERRAL_REWARD_LABEL,
  REFERRAL_STATUS_LABEL,
  dateTimeLabel,
} from '../utils/referral'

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

const PENDING_APPLY_KEY = 'studentPendingApply'
const PENDING_FORM_DATE_KEY = 'studentPendingFormDate'
const STUDENT_REDIRECT_HASH = '#/student'

// 수강생 페이지 메인 탭 (달력 · 내 수업 · 추천인)
const STUDENT_TABS = [
  { key: 'calendar', icon: '📅', label: '달력' },
  { key: 'lessons', icon: '📋', label: '내 수업' },
  { key: 'referral', icon: '🎁', label: '추천인' },
]

// 알림 카테고리별 아이콘
const NOTIF_ICON = {
  request_approved: '✅',
  request_rejected: '❌',
  lesson_cancelled: '🚫',
  lesson_deleted: '🗑️',
  lesson_updated: '📝',
  referral: '🎁',
  info: '🔔',
}

// 지난 수업 이력 상태 라벨
const PAST_STATUS_LABEL = {
  attended: '출석',
  absent: '결석',
  scheduled: '예정',
  approved: '참여',
}

// 알림 폴링 주기 (30초)
const NOTIF_POLL_MS = 30000

// 강사 미리보기 모드에서 쓰기 동작을 누르면 안내하는 문구
const PREVIEW_READONLY_MESSAGE =
  '미리보기 모드에서는 실제 신청·변경이 실행되지 않아요.'

// 미리보기 회원 드롭다운에 표시할 이름표 (이름 · 연락처 끝 4자리 · 등록일 · 구분)
function previewMemberLabel(member) {
  const parts = [member.name || `회원 #${member.id}`]

  parts.push(member.phone || '연락처 없음')

  if (member.start_date) {
    parts.push(String(member.start_date).slice(0, 10))
  }

  if (member.is_training) parts.push('트레이닝')
  if (member.active === false) parts.push('비활성')

  return parts.join(' · ')
}

function pad(value) {
  return String(value).padStart(2, '0')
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

function StudentPortal({ onExit }) {
  // 소셜 로그인(카카오/구글) 세션
  const [authUser, setAuthUser] = useState(null)
  const [authChecked, setAuthChecked] = useState(false)

  // 강사(is_admin) 전용 '수강생 화면 미리보기' 상태
  const [isAdminUser, setIsAdminUser] = useState(false)
  const [adminChecked, setAdminChecked] = useState(false)
  const [previewMembers, setPreviewMembers] = useState([])
  const [previewMembersLoading, setPreviewMembersLoading] = useState(false)
  const [previewMembersError, setPreviewMembersError] = useState('')
  const [previewMemberId, setPreviewMemberId] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const previewReqRef = useRef(0)

  // 강사가 회원을 골라 미리보기 중인지 (읽기 전용 모드)
  const isAdminPreview = isAdminUser && !!previewMemberId

  const [portal, setPortal] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [actionLoading, setActionLoading] = useState('')

  const [oauthLoading, setOauthLoading] = useState('')
  const [loginError, setLoginError] = useState('')
  const [linkNeeded, setLinkNeeded] = useState(false)
  const [linkError, setLinkError] = useState('')
  const [linkPromptDismissed, setLinkPromptDismissed] = useState(false)

  // 첫 1회 회원 연결 입력값
  const [nameInput, setNameInput] = useState('')
  const [phoneInput, setPhoneInput] = useState('')

  // 모달: null | 'login' | 'link' | 'apply'
  const [modal, setModal] = useState(null)
  const [applyTarget, setApplyTarget] = useState(null)
  const [applyTicketId, setApplyTicketId] = useState('')
  const [applyError, setApplyError] = useState('')

  // 달력 (비로그인도 조회 가능)
  const [calendarDate, setCalendarDate] = useState(() => getKstMonthDate())
  const [selectedDate, setSelectedDate] = useState(null)
  const [scheduleItems, setScheduleItems] = useState([])
  const [scheduleLoading, setScheduleLoading] = useState(true)
  const [scheduleError, setScheduleError] = useState('')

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

  // =========================
  // 추천인 혜택 (로그인 + 회원 연결 후에만)
  // =========================
  const [referral, setReferral] = useState(null)
  const [referralLoading, setReferralLoading] = useState(false)
  const [referralError, setReferralError] = useState('')
  const [referralNotice, setReferralNotice] = useState('')
  const [codeCopied, setCodeCopied] = useState(false)

  const [payoutType, setPayoutType] = useState('')
  const [payoutBank, setPayoutBank] = useState('')
  const [payoutAccount, setPayoutAccount] = useState('')
  const [payoutHolder, setPayoutHolder] = useState('')
  const [payoutSaving, setPayoutSaving] = useState(false)
  const [payoutError, setPayoutError] = useState('')

  const [refForm, setRefForm] = useState({
    code: '',
    name: '',
    phone: '',
    rewardType: '',
    bankName: '',
    accountNumber: '',
    accountHolder: '',
    confirmed: false,
  })
  const [refFormError, setRefFormError] = useState('')
  const [refSubmitting, setRefSubmitting] = useState(false)

  // =========================
  // 메인 탭 (달력 · 내 수업 · 추천인)
  // =========================
  const [activeTab, setActiveTab] = useState('calendar')
  const [scrollTarget, setScrollTarget] = useState(null)

  // =========================
  // 수강생 사이트 내 알림 (🔔)
  // =========================
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifLoading, setNotifLoading] = useState(false)
  const [notifError, setNotifError] = useState('')
  const [notifBusy, setNotifBusy] = useState(false)
  const notifReqRef = useRef(0)
  const notifSignatureRef = useRef('')

  useEffect(() => {
    document.title = '2H 프리다이빙 · 수업 일정'

    return () => {
      document.title = '강습관리'
    }
  }, [])

  // =========================
  // 소셜 로그인 세션 감지 (OAuth 리다이렉트 포함)
  // =========================
  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setAuthUser(data.session?.user || null)
      setAuthChecked(true)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setAuthUser(newSession?.user || null)
      setAuthChecked(true)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // =========================
  // 강사(관리자) 계정 여부 판별
  //   - 카카오·구글 소셜 로그인 계정은 절대 강사가 아닙니다.
  //   - 이메일 강사 계정만 서버 is_admin() 으로 한 번 더 확인합니다.
  // =========================
  useEffect(() => {
    let mounted = true

    if (!authUser) {
      setIsAdminUser(false)
      // 로그아웃 상태에서는 확인을 끝내지 않은 것으로 둡니다(불필요한 수강생 조회 방지)
      setAdminChecked(false)
      return
    }

    const provider = authUser.app_metadata?.provider

    if (provider === 'kakao' || provider === 'google') {
      setIsAdminUser(false)
      setAdminChecked(true)
      return
    }

    setAdminChecked(false)

    supabase
      .rpc('is_admin')
      .then(({ data, error: rpcError }) => {
        if (!mounted) return

        // is_admin() 확인이 어려우면 세션 provider 기준(이메일 강사 계정)으로 판단
        if (rpcError || data == null) {
          setIsAdminUser(true)
        } else {
          setIsAdminUser(data === true)
        }

        setAdminChecked(true)
      })

    return () => {
      mounted = false
    }
  }, [authUser])

  // OAuth 리다이렉트가 오류로 돌아온 경우 안내 (주소창 정리)
  useEffect(() => {
    const search = new URLSearchParams(window.location.search)
    const description = search.get('error_description') || search.get('error')

    if (!description) return

    console.error('OAuth callback error:', description)
    setLoginError('소셜 로그인에 실패했어요. 다시 시도해주세요.')
    setModal('login')

    search.delete('error')
    search.delete('error_code')
    search.delete('error_description')

    const query = search.toString()
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    )
  }, [])

  // =========================
  // 달력 불러오기 (공개 일정 요약: 시간 · 풀장 · 참석인원수만)
  //   - 강사 개인 훈련용 더미 회원(이름에 '트레이닝' 포함) 일정은
  //     서버 RPC(get_public_schedule_summary)에서 이미 제외되어 내려옵니다.
  //     응답에는 회원 이름이 없어 프런트에서 추가로 판별할 값은 없습니다.
  // =========================
  const loadSchedule = useCallback(async (monthDate, options = {}) => {
    const silent = options?.silent === true
    const year = monthDate.getFullYear()
    const month = monthDate.getMonth() + 1
    const lastDay = new Date(year, month, 0).getDate()
    const from = `${year}-${pad(month)}-01`
    const to = `${year}-${pad(month)}-${pad(lastDay)}`

    if (!silent) setScheduleLoading(true)
    setScheduleError('')

    const { data, error: rpcError } = await supabase.rpc(
      'get_public_schedule_summary',
      { p_from: from, p_to: to }
    )

    if (rpcError) {
      console.error(rpcError)
      setScheduleItems([])
      setScheduleError(
        '달력 정보를 불러오지 못했어요. 잠시 후 다시 시도해주세요.'
      )
      setScheduleLoading(false)
      return
    }

    setScheduleItems(Array.isArray(data) ? data : [])
    if (!silent) setScheduleLoading(false)
  }, [])

  useEffect(() => {
    loadSchedule(calendarDate)
  }, [calendarDate, loadSchedule])

  // =========================
  // 내 정보 불러오기 (auth.uid() 기준 my_student_summary)
  // =========================
  const loadPortal = useCallback(async (options = {}) => {
    const silent = options?.silent === true

    // 비로그인 · 강사(관리자) 계정은 수강생 요약(my_student_summary)을 부르지 않습니다.
    //   강사는 아래 '강사 미리보기'(admin_preview_*)로만 회원 화면을 읽기 전용으로 봅니다.
    if (!authUser || isAdminUser) {
      setPortal(null)
      setLinkNeeded(false)
      return null
    }

    if (!silent) setLoading(true)

    const { data, error: rpcError } = await supabase.rpc(
      'my_student_summary'
    )

    if (!silent) setLoading(false)

    if (rpcError) {
      console.error(rpcError)
      setError('정보를 불러오지 못했어요. 잠시 후 다시 시도해주세요.')
      return null
    }

    if (!data?.ok) {
      if (data?.code === 'not_linked') {
        setPortal(null)
        setLinkNeeded(true)
        return null
      }

      if (data?.code === 'not_authenticated') {
        setPortal(null)
        setLinkNeeded(false)
        setAuthUser(null)
        return null
      }

      setError(data?.message || '정보를 불러오지 못했어요.')
      return null
    }

    setPortal(data)
    setLinkNeeded(false)
    return data
  }, [authUser, isAdminUser])

  useEffect(() => {
    if (!authChecked || !adminChecked) return
    loadPortal()
  }, [authChecked, adminChecked, loadPortal])

  // =========================
  // 내 추천인 현황 불러오기 (my_referral_summary · auth.uid() 기준)
  // =========================
  const loadReferral = useCallback(async () => {
    if (!authUser) {
      setReferral(null)
      return null
    }

    setReferralLoading(true)

    const { data, error: rpcError } = await supabase.rpc('my_referral_summary')

    setReferralLoading(false)

    if (rpcError) {
      console.error(rpcError)
      setReferral(null)
      setReferralError(
        '추천인 혜택 정보를 불러오지 못했어요. 잠시 후 다시 시도해주세요.'
      )
      return null
    }

    if (!data?.ok) {
      setReferral(null)
      return null
    }

    setReferralError('')
    setReferral(data)

    // 신청 폼 기본값: 회원 정보의 이름·연락처 (이미 입력한 값은 유지)
    setRefForm((prev) => ({
      ...prev,
      name: prev.name || data.name || '',
      phone: prev.phone || (data.phone ? formatPhoneInput(data.phone) : ''),
    }))

    // 내 보상 받는 방법 기본값
    if (data.payout) {
      setPayoutType((prev) => prev || data.payout.reward_type || '')
      setPayoutBank((prev) => prev || data.payout.bank_name || '')
      setPayoutAccount((prev) => prev || data.payout.account_number || '')
      setPayoutHolder((prev) => prev || data.payout.account_holder || '')
    }

    return data
  }, [authUser])

  useEffect(() => {
    // 강사 미리보기는 loadPreviewMember 가 추천인 요약을 따로 불러옵니다.
    if (isAdminUser) return

    if (portal) {
      loadReferral()
    } else {
      setReferral(null)
    }
  }, [portal, loadReferral, isAdminUser])

  // =========================
  // 강사(is_admin) 전용 — 수강생 화면 미리보기 (읽기 전용)
  //   - admin_list_preview_members(): 회원 목록(연락처는 마스킹 · 트레이닝 더미는 맨 아래)
  //   - admin_preview_student_summary(id) / admin_preview_referral_summary(id):
  //     수강생이 보는 것과 같은 JSON 구조를 회원 기준으로 조회 (DB 쓰기 없음)
  // =========================
  const loadPreviewMembers = useCallback(async () => {
    setPreviewMembersLoading(true)
    setPreviewMembersError('')

    const { data, error: rpcError } = await supabase.rpc(
      'admin_list_preview_members'
    )

    setPreviewMembersLoading(false)

    if (rpcError) {
      console.error(rpcError)
      setPreviewMembers([])
      setPreviewMembersError(
        '미리 볼 회원 목록을 불러오지 못했어요. SQL 패치(supabase_v2_admin_preview_patch.sql)를 실행했는지 확인해주세요.'
      )
      return
    }

    setPreviewMembers(Array.isArray(data) ? data : [])
  }, [])

  useEffect(() => {
    if (!isAdminUser) {
      setPreviewMembers([])
      setPreviewMembersError('')
      return
    }

    loadPreviewMembers()
  }, [isAdminUser, loadPreviewMembers])

  const clearPreviewData = useCallback(() => {
    previewReqRef.current += 1

    setPortal(null)
    setLinkNeeded(false)
    setPreviewError('')
    setPreviewLoading(false)
    setReferral(null)
    setReferralError('')
    setReferralNotice('')
    setCodeCopied(false)
    setPayoutType('')
    setPayoutBank('')
    setPayoutAccount('')
    setPayoutHolder('')
    setPayoutError('')
    setRefForm({
      code: '',
      name: '',
      phone: '',
      rewardType: '',
      bankName: '',
      accountNumber: '',
      accountHolder: '',
      confirmed: false,
    })
    setRefFormError('')
    setLessonForm({
      date: '',
      time: '',
      location: '',
      customLocation: '',
      registration_id: '',
      memo: '',
    })
    setFormError('')
    setFormNotice('')
    setError('')
    setNotice('')
    setModal(null)
    setApplyTarget(null)
    setApplyError('')
    setLoginError('')
    setLinkError('')
    setActionLoading('')
    setSelectedDate(null)
    setActiveTab('calendar')
    setScrollTarget(null)
    setNotifications([])
    setUnreadCount(0)
    setNotifError('')
    setNotifLoading(false)
    setNotifBusy(false)
    notifSignatureRef.current = ''
  }, [])

  const loadPreviewMember = useCallback(async (memberId) => {
    if (!memberId) return null

    const reqId = previewReqRef.current + 1
    previewReqRef.current = reqId

    setPreviewLoading(true)
    setPreviewError('')
    setError('')
    setNotice('')
    setFormError('')
    setFormNotice('')

    const [summaryRes, referralRes] = await Promise.all([
      supabase.rpc('admin_preview_student_summary', {
        p_member_id: Number(memberId),
      }),
      supabase.rpc('admin_preview_referral_summary', {
        p_member_id: Number(memberId),
      }),
    ])

    if (previewReqRef.current !== reqId) return null

    setPreviewLoading(false)

    if (summaryRes.error) {
      console.error(summaryRes.error)
      setPortal(null)
      setReferral(null)
      setPreviewError(
        '미리보기 정보를 불러오지 못했어요. SQL 패치(supabase_v2_admin_preview_patch.sql) 실행 여부를 확인해주세요.'
      )
      return null
    }

    if (!summaryRes.data?.ok) {
      setPortal(null)
      setReferral(null)
      setPreviewError(
        summaryRes.data?.message || '미리보기 정보를 불러오지 못했어요.'
      )
      return null
    }

    setPortal(summaryRes.data)

    if (referralRes.error) {
      console.error(referralRes.error)
      setReferral(null)
      setReferralError(
        '추천인 혜택 정보를 불러오지 못했어요. 잠시 후 다시 시도해주세요.'
      )
    } else if (referralRes.data?.ok) {
      const previewReferral = referralRes.data

      setReferralError('')
      setReferral(previewReferral)

      // 신청 폼 · 보상 방법 기본값도 실제 수강생 화면과 동일하게 채워 둡니다.
      setRefForm((prev) => ({
        ...prev,
        name: prev.name || previewReferral.name || '',
        phone:
          prev.phone ||
          (previewReferral.phone
            ? formatPhoneInput(previewReferral.phone)
            : ''),
      }))

      if (previewReferral.payout) {
        setPayoutType((prev) => prev || previewReferral.payout.reward_type || '')
        setPayoutBank((prev) => prev || previewReferral.payout.bank_name || '')
        setPayoutAccount(
          (prev) => prev || previewReferral.payout.account_number || ''
        )
        setPayoutHolder(
          (prev) => prev || previewReferral.payout.account_holder || ''
        )
      }
    } else {
      setReferral(null)
    }

    return summaryRes.data
  }, [])

  // 미리보기 중 쓰기 동작(신청 · 취소 · 저장)을 누르면 DB 호출 대신 alert 로 차단
  function blockPreviewWrite() {
    if (!isAdminPreview) return false

    window.alert(PREVIEW_READONLY_MESSAGE)
    return true
  }

  // =========================
  // 🔔 알림 불러오기
  //   - 수강생 본인: get_my_notifications()
  //   - 강사 미리보기: admin_preview_student_notifications(p_member_id) (읽기 전용)
  // =========================
  const hasPortal = Boolean(portal)

  const loadNotifications = useCallback(
    async ({ silent = false } = {}) => {
      const reqId = notifReqRef.current + 1
      notifReqRef.current = reqId

      let rpcName = null
      let params

      if (isAdminPreview) {
        rpcName = 'admin_preview_student_notifications'
        params = { p_member_id: Number(previewMemberId) }
      } else if (authUser && !isAdminUser && hasPortal) {
        rpcName = 'get_my_notifications'
      } else {
        setNotifications([])
        setUnreadCount(0)
        setNotifError('')
        notifSignatureRef.current = ''
        return null
      }

      if (!silent) setNotifLoading(true)

      const { data, error: rpcError } = await supabase.rpc(rpcName, params)

      if (notifReqRef.current !== reqId) return null
      if (!silent) setNotifLoading(false)

      if (rpcError) {
        console.error(rpcError)
        // 알림 SQL 패치 전이어도 수강생 페이지 나머지는 그대로 동작해야 합니다.
        setNotifError(
          '알림을 불러오지 못했어요. 알림 기능 SQL 패치(supabase_v2_student_tabs_notify_fix.sql)를 실행했는지 확인해주세요.'
        )
        return null
      }

      if (!data?.ok) {
        setNotifications([])
        setUnreadCount(0)
        setNotifError('')
        notifSignatureRef.current = ''
        return null
      }

      const list = Array.isArray(data.notifications) ? data.notifications : []

      setNotifError('')
      setNotifications(list)
      setUnreadCount(Number(data.unread_count || 0))
      notifSignatureRef.current = list
        .map((item) => `${item.id}:${item.is_read ? 1 : 0}`)
        .join(',')

      return data
    },
    // portal 객체가 아니라 hasPortal 로 구분해 불필요한 재호출을 막습니다.
    [isAdminPreview, previewMemberId, authUser, isAdminUser, hasPortal]
  )

  // 로그인 · 회원 연결 · 미리보기 회원이 바뀌면 알림 다시 불러오기
  useEffect(() => {
    notifSignatureRef.current = ''
    loadNotifications()
  }, [loadNotifications])

  // 로그아웃 · 미리보기 종료처럼 portal 이 사라지면 알림 비우기
  useEffect(() => {
    if (portal) return

    notifReqRef.current += 1
    setNotifications([])
    setUnreadCount(0)
    setNotifError('')
    setNotifLoading(false)
    setNotifBusy(false)
    notifSignatureRef.current = ''
  }, [portal])

  // 30초마다 알림 폴링 — 새 알림이 쌓였으면(수업 삭제 · 취소 등)
  // 수강생 요약과 달력도 최신 DB 상태로 다시 불러옵니다.
  useEffect(() => {
    if (!portal) return undefined

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return

      loadNotifications({ silent: true }).then((data) => {
        if (!data) return
        if (isAdminPreview) return

        loadPortal({ silent: true })
        loadSchedule(calendarDate, { silent: true })
      })
    }, NOTIF_POLL_MS)

    return () => window.clearInterval(timer)
  }, [
    portal,
    isAdminPreview,
    loadNotifications,
    loadPortal,
    loadSchedule,
    calendarDate,
  ])

  // 앱(탭)으로 돌아왔을 때 최신 DB 상태로 다시 불러오기 (화면 캐시 최소화)
  useEffect(() => {
    if (!portal) return undefined

    function refreshOnReturn() {
      if (document.visibilityState === 'hidden') return

      loadNotifications({ silent: true })
      loadSchedule(calendarDate, { silent: true })

      if (!isAdminPreview) loadPortal({ silent: true })
    }

    document.addEventListener('visibilitychange', refreshOnReturn)
    window.addEventListener('focus', refreshOnReturn)

    return () => {
      document.removeEventListener('visibilitychange', refreshOnReturn)
      window.removeEventListener('focus', refreshOnReturn)
    }
  }, [
    portal,
    isAdminPreview,
    loadNotifications,
    loadSchedule,
    loadPortal,
    calendarDate,
  ])

  // 탭 전환 · 스크롤 이동
  function switchTab(tab) {
    if (tab === activeTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    setActiveTab(tab)
    setScrollTarget(null)
    window.scrollTo({ top: 0 })

    // 탭을 열 때마다 최신 DB 상태를 다시 불러옵니다.
    if (tab === 'calendar') {
      loadSchedule(calendarDate, { silent: true })
      loadNotifications({ silent: true })
      return
    }

    if (isAdminPreview) {
      loadPreviewMember(previewMemberId)
    } else if (tab === 'lessons') {
      loadPortal({ silent: true })
    } else if (tab === 'referral') {
      loadPortal({ silent: true })
      loadReferral()
    }

    loadNotifications({ silent: true })
  }

  // 탭이 바뀐 뒤 지정한 위치(강습 신청 폼 등)로 스크롤
  useEffect(() => {
    if (!scrollTarget) return

    const targetId = scrollTarget
    setScrollTarget(null)

    window.requestAnimationFrame(() => {
      document
        .getElementById(targetId)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [scrollTarget, activeTab])

  // 🔔 알림 열기 · 읽음 처리
  function openNotifications() {
    setModal('notifications')
    loadNotifications()
  }

  async function handleMarkAllRead() {
    // 강사 미리보기 모드: 읽기 전용 안내만 띄우고 DB 호출 없음
    if (blockPreviewWrite()) return
    if (unreadCount === 0 || notifBusy) return

    setNotifBusy(true)
    setNotifError('')

    const { data, error: rpcError } = await supabase.rpc(
      'mark_notifications_read',
      { p_ids: null }
    )

    setNotifBusy(false)

    if (rpcError) {
      console.error(rpcError)
      setNotifError('알림을 읽음 처리하지 못했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setNotifError(data?.message || '알림을 읽음 처리하지 못했어요.')
      return
    }

    await loadNotifications({ silent: true })
  }

  async function handleReadNotification(notification) {
    if (!notification || notification.is_read || notifBusy) return
    // 강사 미리보기 모드: 읽기 전용 안내만 띄우고 DB 호출 없음
    if (blockPreviewWrite()) return

    setNotifBusy(true)
    setNotifError('')

    const { data, error: rpcError } = await supabase.rpc(
      'mark_notifications_read',
      { p_ids: [notification.id] }
    )

    setNotifBusy(false)

    if (rpcError) {
      console.error(rpcError)
      setNotifError('알림을 읽음 처리하지 못했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setNotifError(data?.message || '알림을 읽음 처리하지 못했어요.')
      return
    }

    await loadNotifications({ silent: true })
  }

  // 로그인 + 회원 연결이 안 됐으면 첫 1회 연결 모달을 띄웁니다.
  //   - 강사(관리자) 계정은 수강생 연결 대상이 아니므로 띄우지 않습니다.
  useEffect(() => {
    if (!authUser || isAdminUser || !adminChecked) return
    if (linkNeeded && !linkPromptDismissed) {
      setModal((prev) => (prev === 'apply' ? prev : 'link'))
    }
  }, [authUser, isAdminUser, adminChecked, linkNeeded, linkPromptDismissed])

  const todayString = portal?.today || getKstDateString()

  const registrations = portal?.registrations || []
  const usableTickets = registrations.filter(
    (item) => Number(item.remaining_count || 0) > 0
  )
  const myRequests = portal?.my_requests || []
  const lessons = portal?.lessons || []
  const coachingSessions = portal?.coaching_sessions || []
  const pastLessons = portal?.past_lessons || []

  // 소셜 로그인 리다이렉트 후: 하려던 '참가 신청' / '강습 신청'을 이어서 진행
  useEffect(() => {
    if (!portal || isAdminUser) return

    const pendingApply = sessionStorage.getItem(PENDING_APPLY_KEY)
    const pendingFormDate = sessionStorage.getItem(PENDING_FORM_DATE_KEY)

    if (pendingFormDate) {
      sessionStorage.removeItem(PENDING_FORM_DATE_KEY)
      setLessonForm((prev) => ({ ...prev, date: pendingFormDate }))
      setActiveTab('lessons')
      setScrollTarget('student-request-form')
    }

    if (!pendingApply) return

    sessionStorage.removeItem(PENDING_APPLY_KEY)

    let target = null

    try {
      target = JSON.parse(pendingApply)
    } catch (err) {
      console.error(err)
      return
    }

    if (!target?.date || !target?.start_time) return

    setSelectedDate(target.date)
    setActiveTab('calendar')

    if (target.joinable) {
      const matched = (portal.coaching_sessions || []).find(
        (session) => Number(session.id) === Number(target.id)
      )

      if (matched?.my_request_id) {
        setNotice('이미 이 일정에 참가 신청되어 있어요.')
        return
      }

      if (
        matched &&
        matched.max_capacity != null &&
        Number(matched.enrolled_count || 0) >= Number(matched.max_capacity)
      ) {
        setNotice('정원이 마감된 일정이에요.')
        return
      }
    }

    const tickets = (portal.registrations || []).filter(
      (item) => Number(item.remaining_count || 0) > 0
    )

    setApplyTicketId(tickets.length === 1 ? String(tickets[0].id) : '')
    setApplyError('')
    setApplyTarget(target)
    setModal('apply')
  }, [portal, isAdminUser])

  // =========================
  // 로그인 / 회원 연결 / 로그아웃
  // =========================
  function openLogin() {
    setLoginError('')
    setError('')
    setApplyTarget(null)
    setModal('login')
  }

  function openLinkModal() {
    setLinkError('')
    setLinkPromptDismissed(false)
    setModal('link')
  }

  function closeModal() {
    const wasLink = modal === 'link'
    setModal(null)
    setApplyTarget(null)
    setApplyError('')
    setLoginError('')
    setLinkError('')

    if (wasLink) {
      setLinkPromptDismissed(true)
    }
  }

  async function handleSocialLogin(provider) {
    if (oauthLoading) return

    setLoginError('')
    setOauthLoading(provider)

    // OAuth 는 페이지가 새로고침되므로, 하려던 참가 신청을 sessionStorage 에 남겨둡니다.
    if (applyTarget) {
      sessionStorage.setItem(PENDING_APPLY_KEY, JSON.stringify(applyTarget))
    } else {
      sessionStorage.removeItem(PENDING_APPLY_KEY)
    }

    const redirectTo = `${window.location.origin}/${STUDENT_REDIRECT_HASH}`

    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    })

    if (oauthError) {
      console.error(oauthError)
      setOauthLoading('')
      setLoginError('소셜 로그인을 시작하지 못했어요. 잠시 후 다시 시도해주세요.')
    }
  }

  async function handleLinkSubmit(e) {
    e.preventDefault()

    // 강사(관리자) 계정은 수강생 연결 대상이 아닙니다.
    if (isAdminUser) return

    const name = nameInput.trim()
    const phone = phoneInput.trim()

    if (!name) {
      setLinkError('이름을 입력해주세요.')
      return
    }

    if (!phone) {
      setLinkError('전화번호를 입력해주세요.')
      return
    }

    setLinkError('')
    setError('')
    setNotice('')

    const { data, error: rpcError } = await supabase.rpc(
      'link_student_account',
      { p_name: name, p_phone: phone }
    )

    if (rpcError) {
      console.error(rpcError)
      setLinkError('연결에 실패했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setLinkError(data?.message || '수강생 정보를 연결하지 못했어요.')
      return
    }

    const summary = await loadPortal()

    if (summary?.ok) {
      setNotice(data.message || '수강생 정보 연결이 완료되었어요.')
      setNameInput('')
      setPhoneInput('')
      setLinkPromptDismissed(false)
      setModal(null)
    } else {
      setLinkError('연결은 됐지만 정보를 불러오지 못했어요. 새로고침해주세요.')
    }
  }

  // =========================
  // 강사 전용 — 수강생 화면 미리보기 선택 / 종료
  // =========================
  async function handlePreviewSelect(e) {
    const memberId = e.target.value

    clearPreviewData()
    setPreviewMemberId(memberId)

    if (!memberId) return

    await loadPreviewMember(memberId)
  }

  function handlePreviewExit() {
    clearPreviewData()
    setPreviewMemberId('')
  }

  async function handleLogout() {
    await supabase.auth.signOut()

    sessionStorage.removeItem(PENDING_APPLY_KEY)
    sessionStorage.removeItem(PENDING_FORM_DATE_KEY)

    clearPreviewData()
    setPreviewMemberId('')
    setPreviewMembers([])
    setPreviewMembersError('')
    setPreviewMembersLoading(false)
    setAuthUser(null)
    setPortal(null)
    setLinkNeeded(false)
    setLinkPromptDismissed(false)
    setError('')
    setNotice('')
    setFormNotice('')
    setFormError('')
    setLoginError('')
    setLinkError('')
    setModal(null)
    setApplyTarget(null)
    setOauthLoading('')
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
    setReferral(null)
    setReferralError('')
    setReferralNotice('')
    setCodeCopied(false)
    setPayoutType('')
    setPayoutBank('')
    setPayoutAccount('')
    setPayoutHolder('')
    setPayoutError('')
    setRefForm({
      code: '',
      name: '',
      phone: '',
      rewardType: '',
      bankName: '',
      accountNumber: '',
      accountHolder: '',
      confirmed: false,
    })
    setRefFormError('')
    setActiveTab('calendar')
    setScrollTarget(null)
    setNotifications([])
    setUnreadCount(0)
    setNotifError('')
    setNotifLoading(false)
    setNotifBusy(false)
    notifSignatureRef.current = ''
  }

  // =========================
  // 추천인 혜택: 코드 복사 / 내 보상 방법 저장 / 혜택 신청
  // =========================
  function updateRefForm(patch) {
    setRefForm((prev) => ({ ...prev, ...patch }))
    setRefFormError('')
  }

  function choosePayoutType(type) {
    setPayoutType(type)
    setPayoutError('')
  }

  async function handleCopyReferralCode() {
    const code = referral?.referral_code
    if (!code) return

    const ok = await copyText(code)

    if (!ok) {
      setReferralError('복사에 실패했어요. 코드를 길게 눌러 직접 복사해주세요.')
      return
    }

    setReferralError('')
    setCodeCopied(true)
    window.setTimeout(() => setCodeCopied(false), 1800)
  }

  async function handleSavePayout(e) {
    e.preventDefault()

    if (blockPreviewWrite()) return

    setPayoutError('')
    setReferralNotice('')

    if (payoutType !== 'giftcard' && payoutType !== 'payback') {
      setPayoutError('보상 받는 방법을 선택해주세요.')
      return
    }

    if (
      payoutType === 'payback' &&
      (!payoutBank.trim() || !payoutAccount.trim() || !payoutHolder.trim())
    ) {
      setPayoutError(
        '현금 페이백 선택 시 입금받을 은행·계좌번호·예금주를 모두 입력해 주세요.'
      )
      return
    }

    setPayoutSaving(true)

    const { data, error: rpcError } = await supabase.rpc(
      'save_my_referral_payout',
      {
        p_reward_type: payoutType,
        p_bank_name: payoutType === 'payback' ? payoutBank.trim() : null,
        p_account_number:
          payoutType === 'payback' ? payoutAccount.trim() : null,
        p_account_holder:
          payoutType === 'payback' ? payoutHolder.trim() : null,
      }
    )

    setPayoutSaving(false)

    if (rpcError) {
      console.error(rpcError)
      setPayoutError('저장에 실패했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setPayoutError(data?.message || '저장에 실패했어요.')
      return
    }

    setReferralNotice(data.message || '보상 받는 방법을 저장했어요.')
    await loadReferral()
  }

  async function handleReferralSubmit(e) {
    e.preventDefault()

    if (blockPreviewWrite()) return

    setRefFormError('')
    setReferralNotice('')

    const code = refForm.code.trim()
    const name = refForm.name.trim()
    const phoneDigits = refForm.phone.replace(/\D/g, '')

    if (!code) {
      setRefFormError('추천인 코드를 입력해주세요.')
      return
    }

    if (!name) {
      setRefFormError('본인 이름을 입력해주세요.')
      return
    }

    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      setRefFormError('본인 연락처를 정확히 입력해주세요.')
      return
    }

    if (refForm.rewardType !== 'giftcard' && refForm.rewardType !== 'payback') {
      setRefFormError('받을 보상 방법을 선택해주세요.')
      return
    }

    if (refForm.rewardType === 'payback') {
      if (
        !refForm.bankName.trim() ||
        !refForm.accountNumber.trim() ||
        !refForm.accountHolder.trim()
      ) {
        setRefFormError(
          '현금 페이백 선택 시 입금받을 은행·계좌번호·예금주를 모두 입력해 주세요.'
        )
        return
      }

      if (!refForm.confirmed) {
        setRefFormError('입력한 계좌 정보가 정확한지 확인 체크해주세요.')
        return
      }
    }

    setRefSubmitting(true)

    const { data, error: rpcError } = await supabase.rpc(
      'submit_referral_claim',
      {
        p_code: code,
        p_referee_name: name,
        p_referee_phone: refForm.phone.trim(),
        p_reward_type: refForm.rewardType,
        p_bank_name:
          refForm.rewardType === 'payback' ? refForm.bankName.trim() : null,
        p_account_number:
          refForm.rewardType === 'payback'
            ? refForm.accountNumber.trim()
            : null,
        p_account_holder:
          refForm.rewardType === 'payback'
            ? refForm.accountHolder.trim()
            : null,
      }
    )

    setRefSubmitting(false)

    if (rpcError) {
      console.error(rpcError)
      setRefFormError('신청에 실패했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setRefFormError(data?.message || '신청에 실패했어요.')
      return
    }

    setReferralNotice(data.message || '추천인 혜택 신청이 완료되었어요.')
    setRefForm((prev) => ({
      ...prev,
      code: '',
      rewardType: '',
      bankName: '',
      accountNumber: '',
      accountHolder: '',
      confirmed: false,
    }))
    await loadReferral()
  }

  // =========================
  // 달력 표시용
  // =========================
  const itemsByDate = useMemo(() => {
    const map = {}

    for (const item of scheduleItems) {
      if (!item?.date) continue
      if (!map[item.date]) map[item.date] = []
      map[item.date].push(item)
    }

    for (const key of Object.keys(map)) {
      map[key].sort(
        (a, b) =>
          timeText(a.start_time).localeCompare(timeText(b.start_time)) ||
          Number(a.id) - Number(b.id)
      )
    }

    return map
  }, [scheduleItems])

  function changeMonth(amount) {
    setCalendarDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + amount, 1)
    )
    setSelectedDate(null)
  }

  function goToday() {
    setCalendarDate(getKstMonthDate())
    setSelectedDate(getKstDateString())
  }

  // 달력 칸 표시용 문구
  //   - 코칭반(joinable): 07:00 용인 (1/4)   ← (현재/최대 정원)
  //   - 강습반: 10:00 잠실 (2명)  · 인원 정보가 없으면 (강습)
  function calendarItemText(item) {
    const location = item.location || '풀장 미정'
    const count = Number(item.attendee_count || 0)

    if (item.joinable) {
      const capacity = item.capacity == null ? null : Number(item.capacity)

      if (capacity != null) {
        return `${location} (${count}/${capacity})`
      }

      return `${location} (${count}명)`
    }

    if (item.attendee_count == null) {
      return `${location} (강습)`
    }

    return `${location} (${count}명)`
  }

  // 달력 칸: 시간 · 풀장 · 인원 (코칭반 = 청록 / 강습반 = 파랑)
  function renderCalendarEvents(dateString) {
    const items = itemsByDate[dateString] || []

    return (
      <>
        {items.slice(0, 3).map((item) => (
          <div
            key={item.key || `${item.date}-${item.start_time}-${item.id}`}
            className={`schedule-event scheduled student-event ${
              item.joinable ? 'is-coaching' : 'is-lesson'
            }`}
          >
            <span className="schedule-event-time">
              {timeText(item.start_time)}
            </span>

            <span className="schedule-event-name">
              {calendarItemText(item)}
            </span>
          </div>
        ))}

        {items.length > 3 && (
          <span className="more-events">+{items.length - 3}건 더보기</span>
        )}
      </>
    )
  }

  // =========================
  // 내 신청 상태 확인 (로그인한 본인 정보만)
  // =========================
  function isMyLesson(item) {
    if (!portal) return false
    const ids = (item.lesson_ids || [item.id]).map(Number)
    return lessons.some((lesson) => ids.includes(Number(lesson.id)))
  }

  function coachingSessionFor(item) {
    if (!portal || !item.joinable) return null
    return (
      coachingSessions.find(
        (session) => Number(session.id) === Number(item.id)
      ) || null
    )
  }

  function pendingRequestFor(item) {
    if (!portal) return null
    return (
      myRequests.find(
        (request) =>
          request.request_type === 'lesson' &&
          request.status === 'pending' &&
          request.requested_date === item.date &&
          timeText(request.start_time) === timeText(item.start_time) &&
          (request.location || '') === (item.location || '')
      ) || null
    )
  }

  // =========================
  // 참가 신청 (달력 → 카드 → 참가 신청)
  // =========================
  function handleApplyClick(item) {
    if (blockPreviewWrite()) return

    setNotice('')
    setError('')
    setApplyError('')
    setLoginError('')
    setLinkError('')
    setApplyTarget(item)

    if (!authUser) {
      setModal('login')
      return
    }

    if (!portal) {
      // 소셜 로그인은 됐지만 아직 수강생 정보 연결 전 → 연결 화면으로
      setLinkPromptDismissed(false)
      setModal('link')
      return
    }

    setApplyTicketId(
      usableTickets.length === 1 ? String(usableTickets[0].id) : ''
    )
    setModal('apply')
  }

  function handleRequestForDate(dateString) {
    if (!portal) {
      sessionStorage.setItem(PENDING_FORM_DATE_KEY, dateString)

      if (authUser) {
        setLinkPromptDismissed(false)
        setModal('link')
      } else {
        setLoginError('')
        setApplyTarget(null)
        setModal('login')
      }
      return
    }

    setLessonForm((prev) => ({ ...prev, date: dateString }))
    // 강습 신청 폼은 '내 수업' 탭에 있습니다 → 탭을 바꾸고 폼으로 스크롤
    setActiveTab('lessons')
    setScrollTarget('student-request-form')
  }

  async function handleCoachingApply(item) {
    if (blockPreviewWrite()) return
    if (!authUser || !item) return

    setApplyError('')
    setActionLoading(`coaching-${item.id}`)

    const { data, error: rpcError } = await supabase.rpc(
      'student_submit_request',
      {
        p_request_type: 'coaching',
        p_coaching_lesson_id: item.id,
      }
    )

    setActionLoading('')

    if (rpcError) {
      console.error(rpcError)
      setApplyError('신청에 실패했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setApplyError(data?.message || '신청에 실패했어요.')
      await loadPortal()
      await loadSchedule(calendarDate)
      return
    }

    await loadPortal()
    await loadSchedule(calendarDate)
    setNotice(data.message || '참가 신청이 완료되었어요.')
    setModal(null)
    setApplyTarget(null)
  }

  async function handleCoachingCancel(item, requestId) {
    if (blockPreviewWrite()) return
    if (!authUser) return

    if (!window.confirm('참가 신청을 취소할까요?')) return

    setNotice('')
    setError('')
    setActionLoading(`coaching-${item.id}`)

    const { data, error: rpcError } = await supabase.rpc(
      'student_cancel_request',
      { p_request_id: requestId }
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

    await loadPortal()
    await loadSchedule(calendarDate)
    setNotice(data.message || '참가 신청이 취소되었어요.')
  }

  async function handleApplySubmit(e) {
    e.preventDefault()

    if (blockPreviewWrite()) return

    if (!authUser || !applyTarget) return

    setApplyError('')

    if (!applyTarget.location) {
      setApplyError('풀장 정보가 없는 일정이라 신청할 수 없어요.')
      return
    }

    if (!applyTicketId) {
      setApplyError('사용할 수강권을 선택해주세요.')
      return
    }

    setActionLoading('apply-submit')

    const { data, error: rpcError } = await supabase.rpc(
      'student_submit_request',
      {
        p_request_type: 'lesson',
        p_registration_id: Number(applyTicketId),
        p_requested_date: applyTarget.date,
        p_start_time: timeText(applyTarget.start_time),
        p_end_time: null,
        p_location: applyTarget.location,
        p_lesson_type: '개인레슨',
        p_memo: null,
        p_coaching_lesson_id: null,
      }
    )

    setActionLoading('')

    if (rpcError) {
      console.error(rpcError)
      setApplyError('신청에 실패했어요. 잠시 후 다시 시도해주세요.')
      return
    }

    if (!data?.ok) {
      setApplyError(data?.message || '신청에 실패했어요.')
      return
    }

    await loadPortal()
    await loadSchedule(calendarDate)
    setNotice(data.message || '참가 신청이 접수되었어요.')
    setModal(null)
    setApplyTarget(null)
  }

  async function handleCancelRequest(request) {
    if (blockPreviewWrite()) return
    if (!authUser) return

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
      { p_request_id: request.id }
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

    await loadPortal()
    await loadSchedule(calendarDate)
    setNotice(data.message || '신청이 취소되었어요.')
  }

  async function handleLessonSubmit(e) {
    e.preventDefault()

    if (blockPreviewWrite()) return

    if (!authUser) return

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
    await loadPortal()
  }

  function canCancelRequest(request) {
    if (request.status === 'pending') return true
    if (request.request_type === 'coaching' && request.status === 'approved') {
      return !request.requested_date || request.requested_date >= todayString
    }
    return false
  }

  const myReferralClaims = referral?.my_claims || []
  const activeReferralClaim =
    myReferralClaims.find((claim) => claim.status !== 'rejected') || null
  const referralFriends = referral?.friends || []
  const myReferralCode = referral?.referral_code || ''

  const upcomingLessons = [
    ...lessons
      .filter(
        (lesson) =>
          lesson.lesson_date >= todayString &&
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
      .filter(
        (session) =>
          session.my_request_id && session.lesson_date >= todayString
      )
      .map((session) => ({
        key: `coaching-${session.id}`,
        kind: 'coaching',
        lesson_date: session.lesson_date,
        start_time: session.start_time,
        end_time: session.end_time,
        title: '코칭반 참가',
        location: session.location,
      })),
  ].sort((a, b) =>
    `${a.lesson_date} ${a.start_time || ''}`.localeCompare(
      `${b.lesson_date} ${b.start_time || ''}`
    )
  )

  // 날짜를 눌렀을 때 나오는 일정 카드
  //   - 코칭반(joinable): 코칭반 배지 + 정원이 남으면 '참여 신청' 버튼
  //   - 강습반: 강습반 배지 + '일행끼리만 수강' 안내 배너 (자동 합류/신청 버튼 없음)
  function renderDayCard(item) {
    const mine = isMyLesson(item)
    const coaching = coachingSessionFor(item)
    const pending = pendingRequestFor(item)
    const isPast = item.date < todayString
    const count = Number(item.attendee_count || 0)
    const capacity = item.capacity == null ? null : Number(item.capacity)
    const isFull = item.joinable && capacity != null && count >= capacity
    const busy = actionLoading === `coaching-${item.id}`
    const isCoaching = Boolean(item.joinable)

    let action = null

    if (isCoaching) {
      if (coaching?.my_request_id) {
        action = (
          <>
            <span className="student-day-badge">✓ 참가 완료</span>
            <button
              type="button"
              className="student-secondary-button small"
              onClick={() =>
                handleCoachingCancel(item, coaching.my_request_id)
              }
              disabled={busy}
            >
              {busy ? '처리 중...' : '참가 취소'}
            </button>
          </>
        )
      } else if (isPast) {
        action = null
      } else if (isFull) {
        action = <span className="student-day-badge full">정원 마감</span>
      } else {
        action = (
          <button
            type="button"
            className="student-primary-button small"
            onClick={() => handleApplyClick(item)}
          >
            참여 신청
          </button>
        )
      }
    } else if (mine) {
      action = <span className="student-day-badge">내 수업</span>
    } else if (pending) {
      action = <span className="student-day-badge waiting">신청 대기 중</span>
    }

    return (
      <article
        key={item.key || `${item.date}-${item.start_time}-${item.id}`}
        className={`student-day-card ${isCoaching ? 'coaching' : 'lesson'}`}
      >
        <div className="student-day-card-top">
          <div className="student-day-card-main">
            <div className="student-day-title">
              <strong className="student-day-time">
                {timeText(item.start_time)}
                {item.end_time ? ` ~ ${timeText(item.end_time)}` : ''}
              </strong>

              <span
                className={`student-day-type-badge ${
                  isCoaching ? 'coaching' : 'lesson'
                }`}
              >
                {isCoaching ? '코칭반' : '강습반'}
              </span>
            </div>

            <span className="student-day-meta">
              📍 {item.location || '풀장 미정'} · 참석 {count}명
              {capacity != null ? ` / 정원 ${capacity}명` : ''}
            </span>
          </div>

          {action && <div className="student-day-card-action">{action}</div>}
        </div>

        {!isCoaching && !isPast && (
          <div className="student-day-notice lesson">
            강습반은 일행끼리만 수강할 수 있어요. 조인을 원하시면 강사에게 문의해 주세요.
          </div>
        )}
      </article>
    )
  }

  function renderModalSlot(item) {
    if (!item) return null

    return (
      <div className="student-modal-slot">
        <strong>
          {dateLabel(item.date)} {timeText(item.start_time)}
          {item.end_time ? ` ~ ${timeText(item.end_time)}` : ''}
        </strong>
        <span>
          📍 {item.location || '풀장 미정'} · 참석 {item.attendee_count}명
          {item.capacity != null ? ` / 정원 ${item.capacity}명` : ''}
        </span>
      </div>
    )
  }

  const selectedItems = selectedDate ? itemsByDate[selectedDate] || [] : []

  return (
    <div className="student-page">
      <header className="student-topbar">
        <div className="student-topbar-inner">
          <div className="student-brand">
            <span className="student-brand-icon">🤿</span>

            <div>
              <strong>2H 프리다이빙</strong>
              <span>수업 일정 · 참가 신청</span>
            </div>
          </div>

          <div className="student-topbar-actions">
            {portal && (
              <button
                type="button"
                className="student-bell-button"
                aria-label={`알림${unreadCount > 0 ? ` (안 읽음 ${unreadCount}건)` : ''}`}
                title="알림"
                onClick={openNotifications}
              >
                <span className="student-bell-icon" aria-hidden="true">
                  🔔
                </span>
                {unreadCount > 0 && (
                  <span className="student-bell-badge">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
            )}

            {authUser ? (
              <button
                type="button"
                className="student-text-button"
                onClick={handleLogout}
              >
                로그아웃
              </button>
            ) : (
              <button
                type="button"
                className="student-text-button"
                onClick={openLogin}
              >
                수강생 로그인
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
        {/* =====================
            강사(is_admin) 전용 — 수강생 화면 미리보기 바
            (일반 수강생·비로그인에게는 전혀 보이지 않습니다)
        ====================== */}
        {isAdminUser && adminChecked && (
          <div
            className="admin-preview-bar"
            role="region"
            aria-label="강사 미리보기"
          >
            <div className="admin-preview-bar-main">
              <strong className="admin-preview-bar-title">
                👁️ 강사 미리보기
              </strong>

              <select
                className="admin-preview-select"
                aria-label="미리 볼 회원 선택"
                value={previewMemberId}
                onChange={handlePreviewSelect}
                disabled={previewMembersLoading || previewLoading}
              >
                <option value="">
                  {previewMembersLoading
                    ? '회원 목록 불러오는 중...'
                    : '회원 선택...'}
                </option>
                {previewMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {previewMemberLabel(member)}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="admin-preview-exit"
                onClick={handlePreviewExit}
                disabled={!previewMemberId}
              >
                미리보기 종료
              </button>
            </div>

            <span className="admin-preview-hint">
              {isAdminPreview
                ? previewLoading
                  ? '수강생 화면을 불러오는 중...'
                  : '읽기 전용 · 실제 신청·취소·변경은 저장되지 않아요.'
                : '회원을 선택하면 그 수강생에게 보이는 화면 그대로 보여요. (읽기 전용)'}
            </span>

            {previewMembersError && (
              <div className="admin-preview-error">{previewMembersError}</div>
            )}
          </div>
        )}

        {isAdminPreview && portal && (
          <div className="admin-preview-banner" role="status">
            {`👁️ 강사 미리보기 모드 (읽기 전용) · ${portal.member?.name || ''} — 실제 신청·취소·변경은 실행되지 않아요.`}
          </div>
        )}

        {isAdminPreview && previewError && (
          <div className="student-error-banner">{previewError}</div>
        )}

        {authChecked && portal && (
          <div className="student-account-strip">
            <div className="student-account-text">
              <strong>{portal.member?.name}님</strong>
              <span>
                수강권 {registrations.length}개 · 신청 {myRequests.length}건
              </span>
            </div>

            <div className="student-account-actions">
              <button
                type="button"
                className="student-secondary-button small"
                onClick={() => switchTab('lessons')}
              >
                내 수업
              </button>
              <button
                type="button"
                className="student-refresh-button small"
                onClick={() => {
                  if (isAdminPreview) {
                    loadPreviewMember(previewMemberId)
                  } else {
                    loadPortal()
                  }
                  loadSchedule(calendarDate)
                  loadNotifications({ silent: true })
                }}
                disabled={loading || previewLoading}
              >
                새로고침
              </button>
            </div>
          </div>
        )}

        {authChecked && authUser && !isAdminUser && !portal && (
          <div className="student-login-banner">
            <div className="student-account-text">
              <strong>소셜 로그인이 완료됐어요 · 첫 1회만 수강생 정보를 연결해요</strong>
              <span>
                강사에게 등록한 이름 + 전화번호로 본인 수강생 정보와 연결해요.
              </span>
            </div>

            <button
              type="button"
              className="student-primary-button small"
              onClick={openLinkModal}
            >
              회원 연결
            </button>
          </div>
        )}

        {authChecked && !authUser && (
          <div className="student-login-banner">
            <div className="student-account-text">
              <strong>달력에서 수업 일정을 확인하고 참가 신청하세요</strong>
              <span>카카오 · 구글 계정으로 로그인하면 돼요.</span>
            </div>

            <button
              type="button"
              className="student-primary-button small"
              onClick={openLogin}
            >
              수강생 로그인
            </button>
          </div>
        )}

        {(error || notice) && (
          <div
            className={
              error ? 'student-error-banner' : 'student-notice-banner'
            }
          >
            {error || notice}
          </div>
        )}

                {/* =====================
            메인 탭 (달력 · 내 수업 · 추천인) + 🔔 알림
        ====================== */}
        <nav
          className="student-tabbar"
          role="tablist"
          aria-label="수강생 화면 탭"
        >
          {STUDENT_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`student-tab-${tab.key}`}
              aria-selected={activeTab === tab.key}
              aria-controls={`student-tabpanel-${tab.key}`}
              className={`student-tab ${activeTab === tab.key ? 'active' : ''}`}
              onClick={() => switchTab(tab.key)}
            >
              <span className="student-tab-icon" aria-hidden="true">
                {tab.icon}
              </span>
              <span className="student-tab-label">{tab.label}</span>
            </button>
          ))}
        </nav>

        {/* 탭 1 · 📅 달력 */}
        {activeTab === 'calendar' && (
          <div
            className="student-tab-panel"
            role="tabpanel"
            id="student-tabpanel-calendar"
            aria-labelledby="student-tab-calendar"
          >
  {/* =====================
              수업 달력 (첫 화면)
          ====================== */}
          <div className="student-calendar-legend" aria-label="일정 색상 범례">
            <span className="student-legend-chip coaching">
              <i aria-hidden="true" />
              코칭반 <em>· 현재/정원</em>
            </span>
            <span className="student-legend-chip lesson">
              <i aria-hidden="true" />
              강습반 <em>· 참석 인원</em>
            </span>
          </div>

          <MonthCalendar
            calendarDate={calendarDate}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onChangeMonth={changeMonth}
            onToday={goToday}
            getDayCount={(dateString) => (itemsByDate[dateString] || []).length}
            renderDayEvents={renderCalendarEvents}
          >
            {scheduleLoading && (
              <div className="student-calendar-note">일정을 불러오는 중...</div>
            )}

            {!scheduleLoading && scheduleError && (
              <div className="student-calendar-note is-error">
                {scheduleError}
              </div>
            )}

            {!scheduleLoading &&
              !scheduleError &&
              scheduleItems.length === 0 &&
              !selectedDate && (
                <div className="student-calendar-note">
                  이번 달에는 등록된 일정이 없어요.
                </div>
              )}

            {selectedDate && (
              <div className="student-day-panel">
                <div className="student-day-header">
                  <div>
                    <strong>{dateLabel(selectedDate)}</strong>
                    <span>{selectedItems.length}건</span>
                  </div>

                  <button type="button" onClick={() => setSelectedDate(null)}>
                    닫기
                  </button>
                </div>

                {scheduleLoading ? (
                  <div className="student-day-empty">불러오는 중...</div>
                ) : selectedItems.length === 0 ? (
                  <div className="student-day-empty">
                    이 날짜에 등록된 일정이 없어요.
                  </div>
                ) : (
                  <div className="student-day-list">
                    {selectedItems.map((item) => renderDayCard(item))}
                  </div>
                )}

                {selectedDate >= todayString && (
                  <div className="student-day-foot">
                    <button
                      type="button"
                      className="student-day-more"
                      onClick={() => handleRequestForDate(selectedDate)}
                    >
                      이 날짜로 강습 신청하기 ›
                    </button>
                  </div>
                )}
              </div>
            )}
          </MonthCalendar>
          </div>
        )}

        {/* 탭 2 · 📋 내 수업 */}
        {activeTab === 'lessons' && (
          <div
            className="student-tab-panel"
            role="tabpanel"
            id="student-tabpanel-lessons"
            aria-labelledby="student-tab-lessons"
          >
            {portal ? (
              <div id="student-my">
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
                      const remaining = Number(
                        registration.remaining_count || 0
                      )
                      const percent =
                        total > 0
                          ? Math.min(
                              100,
                              Math.round((remaining / total) * 100)
                            )
                          : 0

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

            
  {/* 확정된 내 수업 */}
              <section className="student-section">
                <div className="student-section-head">
                  <h2>📋 예정된 내 수업</h2>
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

            
  {/* 내 신청 내역 */}
              <section className="student-section">
                <div className="student-section-head">
                  <h2>📝 신청 처리 내역</h2>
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

            
  {/* 일반 강습 신청 */}
              <section className="student-section" id="student-request-form">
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
                        min={todayString || undefined}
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

            
                {/* 출석 · 지난 수업 이력 */}
                <section className="student-section" id="student-past">
                  <div className="student-section-head">
                    <h2>🗂️ 출석 · 지난 수업 이력</h2>
                    <span>{pastLessons.length}건</span>
                  </div>

                  {pastLessons.length === 0 ? (
                    <div className="student-empty">
                      아직 지난 수업 이력이 없어요.
                    </div>
                  ) : (
                    <div className="student-past-list">
                      {pastLessons.map((item) => (
                        <div
                          key={`past-${item.is_coaching ? 'coaching' : 'lesson'}-${item.id}`}
                          className="student-past-card"
                        >
                          <div className="student-past-date">
                            <strong>{dateLabel(item.lesson_date)}</strong>
                            <span>
                              {timeText(item.start_time)}
                              {item.end_time
                                ? ` ~ ${timeText(item.end_time)}`
                                : ''}
                            </span>
                          </div>

                          <div className="student-past-body">
                            <strong>
                              {item.lesson_type ||
                                (item.is_coaching ? '코칭반' : '강습')}
                            </strong>
                            <span>📍 {item.location || '장소 미정'}</span>
                          </div>

                          <span
                            className={`student-past-status ${item.status}`}
                          >
                            {PAST_STATUS_LABEL[item.status] || item.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            ) : (
              <div className="student-tab-empty">
                <span>🔒 로그인하면 내 수강권 · 예정된 수업 · 신청 내역을 볼 수 있어요.</span>
                {authUser ? (
                  <button
                    type="button"
                    className="student-primary-button small"
                    onClick={openLinkModal}
                  >
                    회원 연결
                  </button>
                ) : (
                  <button
                    type="button"
                    className="student-primary-button small"
                    onClick={openLogin}
                  >
                    수강생 로그인
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* 탭 3 · 🎁 추천인 */}
        {activeTab === 'referral' && (
          <div
            className="student-tab-panel"
            role="tabpanel"
            id="student-tabpanel-referral"
            aria-labelledby="student-tab-referral"
          >
            {portal ? (
              <>
                {/* 추천인 혜택 */}
              <section
                className="student-section student-referral"
                id="student-referral"
              >
                <div className="student-section-head">
                  <h2>🎁 추천인 혜택</h2>
                  <span>친구도 나도 1만 원!</span>
                </div>

                <div className="referral-conditions">
                  <span className="referral-condition-chip">각 10,000원</span>
                  <span className="referral-condition-chip">
                    상품권 · 페이백 택 1
                  </span>
                  <span className="referral-condition-chip">
                    첫 강습 출석 확인 후 지급
                  </span>
                </div>

                {referral && (referralError || referralNotice) && (
                  <div
                    className={
                      referralError
                        ? 'student-error referral-banner'
                        : 'student-notice-banner referral-banner'
                    }
                  >
                    {referralError || referralNotice}
                  </div>
                )}

                {referralLoading && !referral ? (
                  <div className="student-empty">
                    추천인 혜택 정보를 불러오는 중...
                  </div>
                ) : referral ? (
                  <>
                    {/* 내 추천인 코드 */}
                    <div className="referral-code-card">
                      <div className="referral-code-head">
                        <strong>내 추천인 코드</strong>
                        <span>친구가 이 코드로 신청하면 나도 10,000원!</span>
                      </div>

                      <div className="referral-code-row">
                        <code className="referral-code-value">
                          {myReferralCode || '-'}
                        </code>

                        <button
                          type="button"
                          className="student-primary-button small referral-copy-button"
                          onClick={handleCopyReferralCode}
                          disabled={!myReferralCode}
                        >
                          {codeCopied ? '복사됨 ✓' : '복사'}
                        </button>
                      </div>

                      <p className="referral-help">
                        친구가 아래 '추천인 코드 입력하고 혜택 받기'에 이 코드를
                        넣고 신청하면, 나와 친구 모두 10,000원을 받아요.
                      </p>
                    </div>

                    {/* 내 보상 받는 방법 */}
                    <form className="referral-payout-box" onSubmit={handleSavePayout}>
                      <div className="referral-subhead">
                        <strong>내 보상 받는 방법</strong>
                        <span>상품권 / 현금 페이백 중 택 1</span>
                      </div>

                      <div
                        className="referral-choice-row"
                        role="radiogroup"
                        aria-label="내 보상 받는 방법"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={payoutType === 'giftcard'}
                          className={`referral-choice ${payoutType === 'giftcard' ? 'active' : ''}`}
                          onClick={() => choosePayoutType('giftcard')}
                        >
                          <strong>모바일 상품권</strong>
                          <span>10,000원 상품권</span>
                        </button>

                        <button
                          type="button"
                          role="radio"
                          aria-checked={payoutType === 'payback'}
                          className={`referral-choice ${payoutType === 'payback' ? 'active' : ''}`}
                          onClick={() => choosePayoutType('payback')}
                        >
                          <strong>현금 페이백</strong>
                          <span>10,000원 계좌 입금</span>
                        </button>
                      </div>

                      {payoutType === 'payback' && (
                        <div className="referral-payback-box">
                          <p className="referral-payback-note">
                            💡 페이백 선택 시 입금받을 계좌번호(은행/계좌번호/예금주)를
                            입력해 주세요.
                          </p>

                          <div className="student-form-grid">
                            <label className="student-field">
                              <span>
                                은행 <em>*</em>
                              </span>
                              <input
                                type="text"
                                value={payoutBank}
                                onChange={(e) => {
                                  setPayoutBank(e.target.value)
                                  setPayoutError('')
                                }}
                                placeholder="예: 국민은행"
                              />
                            </label>

                            <label className="student-field">
                              <span>
                                계좌번호 <em>*</em>
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={payoutAccount}
                                onChange={(e) => {
                                  setPayoutAccount(e.target.value)
                                  setPayoutError('')
                                }}
                                placeholder="예: 123456-01-234567"
                              />
                            </label>

                            <label className="student-field student-field-full">
                              <span>
                                예금주 <em>*</em>
                              </span>
                              <input
                                type="text"
                                value={payoutHolder}
                                onChange={(e) => {
                                  setPayoutHolder(e.target.value)
                                  setPayoutError('')
                                }}
                                placeholder="예: 홍길동 (본인 명의)"
                              />
                            </label>
                          </div>
                        </div>
                      )}

                      {payoutError && (
                        <div className="student-error referral-inline-error">
                          {payoutError}
                        </div>
                      )}

                      <div className="referral-box-actions">
                        <button
                          type="submit"
                          className="student-secondary-button"
                          disabled={payoutSaving}
                        >
                          {payoutSaving ? '저장 중...' : '보상 받는 방법 저장'}
                        </button>

                        {referral.payout && (
                          <span className="referral-saved">
                            저장됨:{' '}
                            {REFERRAL_REWARD_LABEL[referral.payout.reward_type] ||
                              referral.payout.reward_type}
                            {referral.payout.reward_type === 'payback' &&
                            referral.payout.account_number
                              ? ` · ${referral.payout.bank_name || ''} ${referral.payout.account_number}`
                              : ''}
                          </span>
                        )}
                      </div>
                    </form>

                    {referralFriends.length > 0 && (
                      <div className="referral-friends">
                        <strong>
                          내 코드로 신청한 친구 {referralFriends.length}명
                        </strong>
                        <ul>
                          {referralFriends.map((friend) => (
                            <li key={friend.id}>
                              <span>{friend.referee_name_masked}</span>
                              <span
                                className={`student-status-tag ${friend.status}`}
                              >
                                {REFERRAL_STATUS_LABEL[friend.status] ||
                                  friend.status}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* 내가 신청한 혜택 현황 */}
                    {myReferralClaims.length > 0 && (
                      <div className="referral-my-claims">
                        {myReferralClaims.map((claim) => (
                          <div
                            key={claim.id}
                            className={`referral-claim-card status-${claim.status}`}
                          >
                            <div className="referral-claim-top">
                              <strong>친구 코드로 신청한 혜택</strong>
                              <span
                                className={`student-status-tag ${claim.status}`}
                              >
                                {REFERRAL_STATUS_LABEL[claim.status] ||
                                  claim.status}
                              </span>
                            </div>

                            <div className="referral-claim-meta">
                              <span>추천인</span>
                              <strong>
                                {claim.referrer_name || '-'} (
                                {claim.referrer_code})
                              </strong>
                              <span>내 보상</span>
                              <strong>
                                {REFERRAL_REWARD_LABEL[claim.reward_type] ||
                                  claim.reward_type}{' '}
                                10,000원
                              </strong>
                              <span>신청일</span>
                              <strong>{dateTimeLabel(claim.created_at)}</strong>
                            </div>

                            <p className="referral-help">
                              정규 과정 첫 강습 출석 확인 후 지급돼요.
                              (환불·노쇼 방지를 위해 출석 확인 후 지급됩니다.)
                            </p>

                            {claim.memo && (
                              <div className="student-admin-memo">
                                <span>강사 안내</span>
                                <p>{claim.memo}</p>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 추천인 코드 등록 / 혜택 신청 */}
                    {!activeReferralClaim && (
                      <form className="referral-form" onSubmit={handleReferralSubmit}>
                        <div className="referral-subhead">
                          <strong>추천인 코드 입력하고 혜택 받기</strong>
                          <span>친구에게 받은 코드를 넣어주세요</span>
                        </div>

                        <div className="student-form-grid">
                          <label className="student-field student-field-full">
                            <span>
                              추천인 코드 <em>*</em>
                            </span>
                            <input
                              type="text"
                              value={refForm.code}
                              onChange={(e) =>
                                updateRefForm({ code: e.target.value.toUpperCase() })
                              }
                              placeholder="예: 2H-K7M2QX"
                              autoCapitalize="characters"
                              autoComplete="off"
                            />
                          </label>

                          <label className="student-field">
                            <span>
                              본인 이름 <em>*</em>
                            </span>
                            <input
                              type="text"
                              value={refForm.name}
                              onChange={(e) => updateRefForm({ name: e.target.value })}
                              placeholder="예: 홍길동"
                              autoComplete="name"
                            />
                          </label>

                          <label className="student-field">
                            <span>
                              본인 연락처 <em>*</em>
                            </span>
                            <input
                              type="tel"
                              inputMode="numeric"
                              value={refForm.phone}
                              onChange={(e) =>
                                updateRefForm({
                                  phone: formatPhoneInput(e.target.value),
                                })
                              }
                              placeholder="010-1234-5678"
                              autoComplete="tel"
                            />
                          </label>
                        </div>

                        <div className="referral-field-label">
                          받을 보상 선택 <em>*</em>
                        </div>

                        <div
                          className="referral-choice-row"
                          role="radiogroup"
                          aria-label="받을 보상 선택"
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={refForm.rewardType === 'giftcard'}
                            className={`referral-choice ${refForm.rewardType === 'giftcard' ? 'active' : ''}`}
                            onClick={() => updateRefForm({ rewardType: 'giftcard' })}
                          >
                            <strong>모바일 상품권</strong>
                            <span>10,000원 상품권</span>
                          </button>

                          <button
                            type="button"
                            role="radio"
                            aria-checked={refForm.rewardType === 'payback'}
                            className={`referral-choice ${refForm.rewardType === 'payback' ? 'active' : ''}`}
                            onClick={() => updateRefForm({ rewardType: 'payback' })}
                          >
                            <strong>현금 페이백</strong>
                            <span>10,000원 계좌 입금</span>
                          </button>
                        </div>

                        {refForm.rewardType === 'payback' && (
                          <div className="referral-payback-box">
                            <p className="referral-payback-note">
                              💡 페이백 선택 시 입금받을 계좌번호(은행/계좌번호/예금주)를
                              입력해 주세요. (은행·계좌번호·예금주 모두 필수)
                            </p>

                            <div className="student-form-grid">
                              <label className="student-field">
                                <span>
                                  은행 <em>*</em>
                                </span>
                                <input
                                  type="text"
                                  value={refForm.bankName}
                                  onChange={(e) =>
                                    updateRefForm({ bankName: e.target.value })
                                  }
                                  placeholder="예: 국민은행"
                                />
                              </label>

                              <label className="student-field">
                                <span>
                                  계좌번호 <em>*</em>
                                </span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={refForm.accountNumber}
                                  onChange={(e) =>
                                    updateRefForm({ accountNumber: e.target.value })
                                  }
                                  placeholder="예: 123456-01-234567"
                                />
                              </label>

                              <label className="student-field student-field-full">
                                <span>
                                  예금주 <em>*</em>
                                </span>
                                <input
                                  type="text"
                                  value={refForm.accountHolder}
                                  onChange={(e) =>
                                    updateRefForm({ accountHolder: e.target.value })
                                  }
                                  placeholder="예: 홍길동 (본인 명의)"
                                />
                              </label>
                            </div>

                            <label className="referral-confirm">
                              <input
                                type="checkbox"
                                checked={refForm.confirmed}
                                onChange={(e) =>
                                  updateRefForm({ confirmed: e.target.checked })
                                }
                              />
                              <span>
                                입력한 은행·계좌번호·예금주가{' '}
                                <strong>본인 명의</strong>로 정확한지
                                확인했어요 (필수)
                              </span>
                            </label>
                          </div>
                        )}

                        <div className="referral-pay-note">
                          정규 과정 <strong>첫 강습 출석 확인 후 지급</strong>돼요.
                          (환불·노쇼 방지를 위해 출석 확인 후 지급됩니다.)
                        </div>

                        {refFormError && (
                          <div className="student-error">{refFormError}</div>
                        )}

                        <div className="student-form-actions">
                          <button
                            type="submit"
                            className="student-primary-button"
                            disabled={refSubmitting}
                          >
                            {refSubmitting ? '신청 중...' : '추천인 혜택 신청하기'}
                          </button>
                        </div>
                      </form>
                    )}
                  </>
                ) : (
                  <div className="student-empty">
                    {referralError || '추천인 혜택 정보를 불러오지 못했어요.'}
                  </div>
                )}
              </section>
              </>
            ) : (
              <div className="student-tab-empty">
                <span>🎁 로그인하면 내 추천인 코드와 혜택 현황을 볼 수 있어요.</span>
                {authUser ? (
                  <button
                    type="button"
                    className="student-primary-button small"
                    onClick={openLinkModal}
                  >
                    회원 연결
                  </button>
                ) : (
                  <button
                    type="button"
                    className="student-primary-button small"
                    onClick={openLogin}
                  >
                    수강생 로그인
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <p className="student-foot-note">
          수업 일정 변경이나 문의는 강사(2H 프리다이빙)에게 직접
          연락해주세요.
        </p>
      </main>

      {/* =====================
          🔔 알림 드로어/모달
          - 본인: get_my_notifications · mark_notifications_read
          - 강사 미리보기: admin_preview_student_notifications (읽기 전용 · 읽음 처리 차단)
      ====================== */}
      {modal === 'notifications' && (
        <div
          className="student-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal()
          }}
        >
          <div
            className="student-modal student-notif-modal"
            role="dialog"
            aria-modal="true"
            aria-label="알림"
          >
            <div className="student-modal-head">
              <strong className="student-notif-head">
                🔔 알림
                {unreadCount > 0 && (
                  <span className="student-notif-count">
                    안 읽음 {unreadCount}
                  </span>
                )}
              </strong>

              <button
                type="button"
                className="student-modal-close"
                onClick={closeModal}
                aria-label="닫기"
              >
                ✕
              </button>
            </div>

            {isAdminPreview && (
              <div className="admin-preview-banner student-notif-preview">
                👁️ 강사 미리보기 모드 (읽기 전용) · 알림은 읽음 처리되지 않아요.
              </div>
            )}

            {notifError && <div className="student-error">{notifError}</div>}

            {notifLoading ? (
              <div className="student-empty">알림을 불러오는 중...</div>
            ) : notifications.length === 0 ? (
              <div className="student-empty">아직 받은 알림이 없어요.</div>
            ) : (
              <div className="student-notif-list">
                {notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`student-notif-item ${item.is_read ? 'is-read' : 'unread'}`}
                    onClick={() => handleReadNotification(item)}
                    aria-label={`${item.title}${item.is_read ? '' : ' (안 읽음)'}`}
                  >
                    <span className="student-notif-icon" aria-hidden="true">
                      {NOTIF_ICON[item.category] || '🔔'}
                    </span>

                    <span className="student-notif-body">
                      <span className="student-notif-title">
                        {item.title}
                      </span>

                      {item.body && (
                        <span className="student-notif-text">{item.body}</span>
                      )}

                      <span className="student-notif-time">
                        {formatKstDateTime(item.created_at)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="student-notif-actions">
              <button
                type="button"
                className="student-secondary-button"
                onClick={handleMarkAllRead}
                disabled={notifBusy || unreadCount === 0}
              >
                {notifBusy ? '처리 중...' : '모두 읽음'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================
          수강생 로그인 모달 (카카오 · 구글 소셜 로그인)
          - 참가 신청을 누르다 로그인이 필요하면 이 모달이 뜨고,
            로그인 후에는 하려던 참가 신청으로 이어집니다.
      ====================== */}
      {modal === 'login' && (
        <div
          className="student-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal()
          }}
        >
          <div
            className="student-modal"
            role="dialog"
            aria-modal="true"
            aria-label="수강생 로그인"
          >
            <div className="student-modal-head">
              <strong>수강생 로그인</strong>
              <button
                type="button"
                className="student-modal-close"
                onClick={closeModal}
                aria-label="닫기"
              >
                ✕
              </button>
            </div>

            {renderModalSlot(applyTarget)}

            <p className="student-login-desc">
              카카오 또는 구글 계정으로 로그인하면{' '}
              {applyTarget
                ? '참가 신청을 이어서 할 수 있어요.'
                : '내 수강권과 신청 내역을 볼 수 있어요.'}
            </p>

            <div className="student-social-buttons">
              <button
                type="button"
                className="student-social-button kakao"
                onClick={() => handleSocialLogin('kakao')}
                disabled={!!oauthLoading}
              >
                <span className="student-social-icon" aria-hidden="true">
                  K
                </span>
                {oauthLoading === 'kakao'
                  ? '카카오로 이동 중...'
                  : '카카오로 로그인'}
              </button>

              <button
                type="button"
                className="student-social-button google"
                onClick={() => handleSocialLogin('google')}
                disabled={!!oauthLoading}
              >
                <span className="student-social-icon" aria-hidden="true">
                  G
                </span>
                {oauthLoading === 'google'
                  ? 'Google로 이동 중...'
                  : 'Google로 로그인'}
              </button>
            </div>

            {loginError && <div className="student-error">{loginError}</div>}

            <p className="student-login-help">
              처음 로그인하면 이름 + 전화번호로 강사에게 등록된 수강생 정보와
              한 번만 연결해요. 아직 등록 전이라면 강사(2H 프리다이빙)에게 먼저
              연락해주세요.
            </p>
          </div>
        </div>
      )}

      {/* =====================
          첫 1회 회원 연결 모달
          - 소셜 로그인 계정(auth.uid())과 등록된 회원을 이름+전화번호로 연결
      ====================== */}
      {modal === 'link' && (
        <div
          className="student-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal()
          }}
        >
          <div
            className="student-modal"
            role="dialog"
            aria-modal="true"
            aria-label="수강생 정보 연결"
          >
            <div className="student-modal-head">
              <strong>수강생 정보 연결</strong>
              <button
                type="button"
                className="student-modal-close"
                onClick={closeModal}
                aria-label="닫기"
              >
                ✕
              </button>
            </div>

            {renderModalSlot(applyTarget)}

            <p className="student-login-desc">
              처음 1회만, 강사에게 등록한 <strong>이름</strong>과{' '}
              <strong>전화번호</strong>로 수강생 정보와 연결해요. 연결되면
              다음부터는 소셜 로그인만으로 자동 로그인돼요.
            </p>

            <form className="student-login-form" onSubmit={handleLinkSubmit}>
              <label className="student-field">
                <span>이름</span>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="예: 홍길동"
                  autoComplete="name"
                  autoFocus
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

              {linkError && <div className="student-error">{linkError}</div>}

              <button
                type="submit"
                className="student-primary-button"
                disabled={loading}
              >
                {loading ? '연결 중...' : '연결하기'}
              </button>
            </form>

            <p className="student-login-help">
              이미 다른 계정에 연결된 수강생 정보는 연결되지 않아요. 문의는
              강사(2H 프리다이빙)에게 해주세요.
            </p>
          </div>
        </div>
      )}

      {/* =====================
          참가 신청 모달
          - 일반/그룹 수업: 사용할 수강권을 골라 참가 신청 (강사 승인 후 확정)
          - 코칭반 일정: 바로 참가 신청 (정원 내 자동 확정)
      ====================== */}
      {modal === 'apply' && applyTarget && (
        <div
          className="student-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal()
          }}
        >
          <div
            className="student-modal"
            role="dialog"
            aria-modal="true"
            aria-label="참가 신청"
          >
            <div className="student-modal-head">
              <strong>참가 신청</strong>
              <button
                type="button"
                className="student-modal-close"
                onClick={closeModal}
                aria-label="닫기"
              >
                ✕
              </button>
            </div>

            {renderModalSlot(applyTarget)}

            {applyTarget.joinable ? (
              <>
                <p className="student-modal-desc">
                  이 일정에 참가를 신청할까요?
                </p>

                {applyError && (
                  <div className="student-error">{applyError}</div>
                )}

                <div className="student-modal-actions">
                  <button
                    type="button"
                    className="student-secondary-button"
                    onClick={closeModal}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    className="student-primary-button small"
                    onClick={() => handleCoachingApply(applyTarget)}
                    disabled={actionLoading === `coaching-${applyTarget.id}`}
                  >
                    {actionLoading === `coaching-${applyTarget.id}`
                      ? '신청 중...'
                      : '참여 신청'}
                  </button>
                </div>
              </>
            ) : (
              <form className="student-apply-form" onSubmit={handleApplySubmit}>
                <label className="student-field">
                  <span>
                    사용할 수강권 <em>*</em>
                  </span>
                  <select
                    value={applyTicketId}
                    onChange={(e) => setApplyTicketId(e.target.value)}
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

                <p className="student-modal-hint">
                  {usableTickets.length === 0
                    ? '수강권 등록은 강사(2H 프리다이빙)에게 문의해주세요.'
                    : '강사 확인 후 승인되면 확정돼요. 승인 전에는 ‘내 신청 내역’에서 취소할 수 있어요.'}
                </p>

                {applyError && (
                  <div className="student-error">{applyError}</div>
                )}

                <div className="student-modal-actions">
                  <button
                    type="button"
                    className="student-secondary-button"
                    onClick={closeModal}
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="student-primary-button small"
                    disabled={
                      actionLoading === 'apply-submit' ||
                      usableTickets.length === 0
                    }
                  >
                    {actionLoading === 'apply-submit'
                      ? '신청 중...'
                      : '참가 신청'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default StudentPortal
