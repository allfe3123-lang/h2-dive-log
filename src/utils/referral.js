// 추천인 코드 제도 공통 상수 · 표시 도우미
//  - 추천인 · 신규(피추천인) 각 10,000원
//  - 모바일 상품권 / 현금 페이백 중 택 1
//  - 정규 과정 첫 강습 출석 확인 후 지급
import { formatKstDateTime } from './kst'

export const REFERRAL_AMOUNT = 10000

// 추천인 코드 등록 기한 — 사이트 가입(auth 계정 생성) 후 3일(72시간) 이내
//   · 서버(submit_referral_claim)도 auth.users.created_at + 3일 로 최종 차단합니다.
export const REFERRAL_SIGNUP_WINDOW_HOURS = 72

export const REFERRAL_REWARD_LABEL = {
  giftcard: '모바일 상품권',
  payback: '현금 페이백',
}

export const REFERRAL_STATUS_LABEL = {
  pending: '대기',
  approved: '출석확인',
  paid: '지급완료',
  rejected: '반려',
}

export function wonText(value) {
  const amount = Number(value || 0)
  if (Number.isNaN(amount)) return `${value}`
  return `${amount.toLocaleString('ko-KR')}원`
}

// 숫자만 있으면 보기 좋게 010-1234-5678 형태로
export function formatPhoneNumber(value) {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 3) return digits
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
  }
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`
}

export function dateTimeLabel(value) {
  return formatKstDateTime(value)
}

// 사이트 가입 시각(auth.users.created_at) 기준 추천인 코드 등록 기한(Date). 값이 없으면 null
export function referralSignupDeadline(authCreatedAt) {
  if (!authCreatedAt) return null

  const created = new Date(authCreatedAt)
  if (Number.isNaN(created.getTime())) return null

  return new Date(
    created.getTime() + REFERRAL_SIGNUP_WINDOW_HOURS * 60 * 60 * 1000
  )
}

// 남은 시간을 '2일 3시간' · '5시간 20분' · '12분' 처럼 간결하게
export function formatRemainingTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0분'

  const totalMinutes = Math.floor(ms / 60000)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const minutes = totalMinutes % 60

  if (days > 0) return hours > 0 ? `${days}일 ${hours}시간` : `${days}일`
  if (hours > 0) return minutes > 0 ? `${hours}시간 ${minutes}분` : `${hours}시간`
  return `${Math.max(minutes, 1)}분`
}
