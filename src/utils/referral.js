// 추천인 코드 제도 공통 상수 · 표시 도우미
//  - 추천인 · 신규(피추천인) 각 10,000원
//  - 모바일 상품권 / 현금 페이백 중 택 1
//  - 정규 과정 첫 강습 출석 확인 후 지급
export const REFERRAL_AMOUNT = 10000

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
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10)
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(
    date.getDate()
  ).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}`
}
