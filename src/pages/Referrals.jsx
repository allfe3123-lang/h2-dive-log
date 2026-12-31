import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { copyText } from '../utils/clipboard'
import {
  REFERRAL_REWARD_LABEL,
  REFERRAL_STATUS_LABEL,
  dateTimeLabel,
  formatPhoneNumber,
  wonText,
} from '../utils/referral'

const FILTERS = [
  { key: 'pending', label: '대기' },
  { key: 'approved', label: '출석확인' },
  { key: 'paid', label: '지급완료' },
  { key: 'rejected', label: '반려' },
  { key: 'all', label: '전체' },
]

function Referrals() {
  const [claims, setClaims] = useState([])
  const [members, setMembers] = useState([])

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [filter, setFilter] = useState('pending')
  const [savingId, setSavingId] = useState(null)
  const [rejectPanel, setRejectPanel] = useState(null)
  const [copiedKey, setCopiedKey] = useState('')

  useEffect(() => {
    loadAll()
  }, [])

  async function loadAll() {
    setLoading(true)
    setLoadError('')

    const [claimRes, memberRes] = await Promise.all([
      supabase
        .from('referral_claims')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase.from('members').select('id, name, phone, referral_code'),
    ])

    if (claimRes.error) {
      console.error(claimRes.error)
      setLoadError(
        `추천인 혜택 신청 목록을 불러오지 못했어요. Supabase SQL Editor에서 supabase_v2_referral_patch.sql을 먼저 실행했는지 확인해주세요. (${claimRes.error.message})`
      )
      setLoading(false)
      return
    }

    if (memberRes.error) console.error(memberRes.error)

    setClaims(claimRes.data || [])
    setMembers(memberRes.data || [])
    setLoading(false)
  }

  const memberMap = useMemo(() => {
    const map = new Map()
    members.forEach((member) => map.set(String(member.id), member))
    return map
  }, [members])

  const enriched = useMemo(
    () =>
      claims.map((claim) => ({
        ...claim,
        referrer: memberMap.get(String(claim.referrer_member_id)) || null,
      })),
    [claims, memberMap]
  )

  const counts = useMemo(() => {
    const result = { all: enriched.length, pending: 0, approved: 0, paid: 0, rejected: 0 }
    enriched.forEach((item) => {
      if (result[item.status] !== undefined) result[item.status] += 1
    })
    return result
  }, [enriched])

  const filtered = useMemo(() => {
    if (filter === 'all') return enriched
    return enriched.filter((item) => item.status === filter)
  }, [enriched, filter])

  async function copyValue(key, value, message) {
    const ok = await copyText(value)
    if (!ok) {
      alert('복사에 실패했어요. 직접 선택해서 복사해주세요.')
      return
    }
    setCopiedKey(key)
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? '' : prev))
    }, 1800)
    if (message) alert(message)
  }

  async function updateStatus(claim, status, memo = null) {
    if (status === 'paid') {
      const ok = window.confirm(
        '지급완료로 변경할까요?\n실제로 10,000원 지급을 마친 뒤 눌러주세요.'
      )
      if (!ok) return
    }

    setSavingId(claim.id)

    const { data, error } = await supabase.rpc('admin_update_referral_claim', {
      p_claim_id: claim.id,
      p_status: status,
      p_memo: memo,
    })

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

    setRejectPanel(null)
    await loadAll()
    alert(data.message || '저장되었어요.')
  }

  function renderRewardDetail(claim, side) {
    const isReferee = side === 'referee'
    const rewardType = isReferee ? claim.reward_type : claim.referrer_reward_type
    const bank = isReferee ? claim.bank_name : claim.referrer_bank_name
    const account = isReferee ? claim.account_number : claim.referrer_account_number
    const holder = isReferee ? claim.account_holder : claim.referrer_account_holder

    if (!rewardType) {
      return <strong className="referral-missing">미설정 — 추천인에게 확인 필요</strong>
    }

    if (rewardType !== 'payback') {
      return (
        <strong>
          {REFERRAL_REWARD_LABEL.giftcard} {wonText(10000)}
        </strong>
      )
    }

    const accountText = `${bank || '-'} ${account || '-'} (${holder || '-'})`
    const copyKey = `${side}-${claim.id}`

    return (
      <strong className="referral-account-line">
        <span>
          {REFERRAL_REWARD_LABEL.payback} · {accountText}
        </span>
        <button
          type="button"
          className="referral-copy-mini"
          onClick={() =>
            copyValue(
              copyKey,
              `${bank || ''} ${account || ''} ${holder || ''}`.trim(),
              '계좌 정보를 복사했어요.'
            )
          }
        >
          {copiedKey === copyKey ? '복사됨' : '복사'}
        </button>
      </strong>
    )
  }

  return (
    <>
      <div className="referral-guide">
        <strong>🎁 추천인 혜택 안내</strong>
        <span>
          추천인 · 신규(피추천인) 각 {wonText(10000)} · 모바일 상품권 / 현금
          페이백 택 1 · 정규 과정 첫 강습 출석 확인 후 지급
        </span>
      </div>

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
          <div className="empty">추천인 혜택 신청 목록을 불러오는 중...</div>
        </section>
      ) : loadError ? (
        <section className="panel">
          <div className="req-load-error">{loadError}</div>
        </section>
      ) : filtered.length === 0 ? (
        <section className="panel">
          <div className="empty">
            {filter === 'pending'
              ? '대기 중인 추천인 혜택 신청이 없어요.'
              : '해당하는 추천인 혜택 신청이 없어요.'}
          </div>
        </section>
      ) : (
        <section className="req-list">
          {filtered.map((claim) => {
            const busy = savingId === claim.id
            const rejectOpen = rejectPanel?.id === claim.id
            const rewardBadge =
              claim.reward_type === 'payback' ? 'payback' : 'giftcard'

            return (
              <article
                key={claim.id}
                className={`req-card status-${claim.status}`}
              >
                <div className="req-card-head">
                  <div className="req-who">
                    <strong>{claim.referee_name || '-'}</strong>
                    <span className="req-phone">
                      {formatPhoneNumber(claim.referee_phone)}
                    </span>
                    <span className={`referral-reward-badge ${rewardBadge}`}>
                      {REFERRAL_REWARD_LABEL[claim.reward_type] || claim.reward_type}
                    </span>
                  </div>

                  <span className={`req-status ${claim.status}`}>
                    {REFERRAL_STATUS_LABEL[claim.status] || claim.status}
                  </span>
                </div>

                <div className="req-info-grid referral-info-grid">
                  <div>
                    <span>신청일</span>
                    <strong>{dateTimeLabel(claim.created_at)}</strong>
                  </div>

                  <div>
                    <span>추천인 (코드)</span>
                    <strong>
                      {claim.referrer?.name || '-'} · {claim.referrer_code}
                    </strong>
                  </div>

                  <div>
                    <span>피추천인 연락처</span>
                    <strong>{formatPhoneNumber(claim.referee_phone)}</strong>
                  </div>

                  <div>
                    <span>피추천인 선택 보상</span>
                    {renderRewardDetail(claim, 'referee')}
                  </div>

                  <div>
                    <span>추천인 보상</span>
                    {renderRewardDetail(claim, 'referrer')}
                  </div>

                  <div>
                    <span>지급일</span>
                    <strong>
                      {claim.paid_at ? dateTimeLabel(claim.paid_at) : '-'}
                    </strong>
                  </div>
                </div>

                {claim.memo && !rejectOpen && (
                  <div className="req-memo">
                    <span>강사 메모 / 반려 사유</span>
                    <p>{claim.memo}</p>
                  </div>
                )}

                {claim.status === 'pending' && (
                  <div className="req-actions">
                    <button
                      type="button"
                      className="req-btn approve"
                      onClick={() => updateStatus(claim, 'approved')}
                      disabled={busy}
                    >
                      ✔ 출석확인 · 승인
                    </button>

                    <button
                      type="button"
                      className={`req-btn reject ${rejectOpen ? 'open' : ''}`}
                      onClick={() =>
                        setRejectPanel(rejectOpen ? null : { id: claim.id, memo: '' })
                      }
                      disabled={busy}
                    >
                      ✕ 반려
                    </button>
                  </div>
                )}

                {claim.status === 'approved' && (
                  <div className="req-actions">
                    <button
                      type="button"
                      className="req-btn approve"
                      onClick={() => updateStatus(claim, 'paid')}
                      disabled={busy}
                    >
                      💳 지급완료
                    </button>

                    <button
                      type="button"
                      className="req-btn adjust"
                      onClick={() => updateStatus(claim, 'pending')}
                      disabled={busy}
                    >
                      ↩ 대기로
                    </button>

                    <button
                      type="button"
                      className={`req-btn reject ${rejectOpen ? 'open' : ''}`}
                      onClick={() =>
                        setRejectPanel(rejectOpen ? null : { id: claim.id, memo: '' })
                      }
                      disabled={busy}
                    >
                      ✕ 반려
                    </button>
                  </div>
                )}

                {claim.status === 'paid' && (
                  <div className="req-actions">
                    <button
                      type="button"
                      className="req-btn adjust"
                      onClick={() => updateStatus(claim, 'approved')}
                      disabled={busy}
                    >
                      ↩ 승인으로 되돌리기
                    </button>
                  </div>
                )}

                {claim.status === 'rejected' && (
                  <div className="req-actions">
                    <button
                      type="button"
                      className="req-btn adjust"
                      onClick={() => updateStatus(claim, 'pending')}
                      disabled={busy}
                    >
                      ↩ 대기로 되돌리기
                    </button>
                  </div>
                )}

                {rejectOpen && (
                  <div className="req-action-panel">
                    <h3>✕ 반려 처리</h3>
                    <p className="req-action-help">
                      반려 사유를 적어주세요. 수강생 화면에 그대로 표시돼요.
                    </p>

                    <textarea
                      className="req-memo-input"
                      value={rejectPanel.memo}
                      onChange={(e) =>
                        setRejectPanel((prev) => ({ ...prev, memo: e.target.value }))
                      }
                      placeholder="예: 등록된 회원 정보의 연락처와 달라요. 강사에게 문의해주세요."
                    />

                    <div className="req-panel-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setRejectPanel(null)}
                        disabled={busy}
                      >
                        취소
                      </button>

                      <button
                        type="button"
                        className="req-btn reject solid"
                        onClick={() => updateStatus(claim, 'rejected', rejectPanel.memo.trim())}
                        disabled={busy}
                      >
                        {busy ? '저장 중...' : '반려하기'}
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
  )
}

export default Referrals
