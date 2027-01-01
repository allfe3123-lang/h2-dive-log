import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

import Sidebar from './components/Sidebar'
import Home from './pages/Home'
import Schedule from './pages/Schedule'
import Members from './pages/Members'
import Payments from './pages/Payments'
import Requests from './pages/Requests'
import StudentPortal from './pages/StudentPortal'

// 로그인한 계정이 강사(관리자)인지는 서버 is_admin() 결과만으로 판단합니다.
//   - public.admin_users 명단에 있으면 카카오·구글·이메일 어느 로그인이든 관리자 화면 허용
//   - 명단에 없는 일반 수강생은 provider 와 관계없이 차단 (DB 쪽 is_admin() 도 동일)
//   - 확인에 실패하면 안전하게 관리자가 아닌 것으로 봅니다.
async function checkIsAdmin() {
  const { data, error } = await supabase.rpc('is_admin')

  if (error) {
    console.error(error)
    return false
  }

  return data === true
}

function App() {
  const [session, setSession] = useState(null)
  const [signedInUser, setSignedInUser] = useState(null)
  const [adminChecking, setAdminChecking] = useState(false)
  const [socialLoginLoading, setSocialLoginLoading] = useState('')
  const [socialLoginError, setSocialLoginError] = useState('')
  const adminCheckRef = useRef(0)
  const [loading, setLoading] = useState(true)
  const [route, setRoute] = useState(() =>
    window.location.hash.startsWith('#/student') ? 'student' : 'admin'
  )
  const [pendingRequestCount, setPendingRequestCount] = useState(0)
const [showWelcome, setShowWelcome] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [error, setError] = useState('')

  const [page, setPage] = useState(() => {
  return localStorage.getItem('currentPage') || 'home'
})

  const [members, setMembers] = useState([])
  const [membersLoading, setMembersLoading] = useState(false)

  // 결제 내역이 바뀌면(삭제 등) 회원 상세의 결제이력과 결제 탭(목록·합계)이
  // 서로 즉시 갱신되도록 공유하는 버전 키입니다.
  const [paymentsVersion, setPaymentsVersion] = useState(0)
  const handlePaymentsChanged = useCallback(() => {
    setPaymentsVersion((version) => version + 1)
  }, [])

  useEffect(() => {
    function handleHashChange() {
      setRoute(
        window.location.hash.startsWith('#/student') ? 'student' : 'admin'
      )
    }

    window.addEventListener('hashchange', handleHashChange)

    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const loadPendingRequestCount = useCallback(async () => {
    const { count, error } = await supabase
      .from('lesson_requests')
      .select('id', { count: 'exact', head: true })
      .eq('request_type', 'lesson')
      .eq('status', 'pending')

    if (error) {
      console.error(error)
      return
    }

    setPendingRequestCount(count || 0)
  }, [])

  // 로그인 세션을 받으면 서버 is_admin() 으로 강사 여부를 확인한 뒤에만 관리자 화면을 엽니다.
  //   - is_admin() = true : 카카오·구글·이메일 무관하게 관리자 화면 허용 (겸용 강사)
  //   - is_admin() = false: session 은 비워 관리자 화면을 막고, 어떤 계정으로 로그인돼 있는지만 남깁니다.
  const applyAuthSession = useCallback(async (newSession, options = {}) => {
    const reqId = adminCheckRef.current + 1
    adminCheckRef.current = reqId

    if (!newSession) {
      setAdminChecking(false)
      setSignedInUser(null)
      setSession(null)
      setMembers([])
      setPendingRequestCount(0)
      return false
    }

    setAdminChecking(true)
    setSignedInUser(newSession.user || null)

    const isAdmin = await checkIsAdmin()

    // 더 최신 요청이 들어왔으면 이 결과는 버립니다. (로그아웃 · 계정 전환 경합 방지)
    if (adminCheckRef.current !== reqId) return false

    setAdminChecking(false)

    if (!isAdmin) {
      setSession(null)
      setMembers([])
      setPendingRequestCount(0)
      return false
    }

    setSignedInUser(null)
    setSession(newSession)
    loadMembers()

    if (options.welcome) {
      const alreadyShown = sessionStorage.getItem('welcomeShown')

      if (!alreadyShown) {
        setShowWelcome(true)
        sessionStorage.setItem('welcomeShown', 'true')
      }
    }

    return true
  }, [])

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(async ({ data }) => {
      await applyAuthSession(data.session || null)

      if (mounted) setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      // 최초 세션은 위 getSession() 이 처리합니다.
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return

      applyAuthSession(newSession, { welcome: event === 'SIGNED_IN' })
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [applyAuthSession])

  useEffect(() => {
    localStorage.setItem('currentPage', page)
  }, [page])

  useEffect(() => {
    if (!session || route !== 'admin') return

    let cancelled = false

    async function run() {
      const { count, error } = await supabase
        .from('lesson_requests')
        .select('id', { count: 'exact', head: true })
        .eq('request_type', 'lesson')
        .eq('status', 'pending')

      if (cancelled) return

      if (error) {
        console.error(error)
        return
      }

      setPendingRequestCount(count || 0)
    }

    run()

    return () => {
      cancelled = true
    }
  }, [page, route, session])

 async function loadMembers() {
  setMembersLoading(true)

  // 회원 목록 불러오기
  const { data: memberData, error: memberError } =
    await supabase
      .from('members')
      .select('*')
      .order('created_at', { ascending: false })

  if (memberError) {
    console.error(memberError)
    setMembersLoading(false)
    return
  }

  // 회원별 수강권 불러오기
  const { data: registrationData, error: registrationError } =
    await supabase
      .from('registrations')
      .select(`
        id,
        member_id,
        ticket_name,
        total_count,
        remaining_count,
        active,
        created_at
      `)

  if (registrationError) {
    console.error(registrationError)
    setMembersLoading(false)
    return
  }

  // 회원과 해당 회원의 수강권 연결
  const mergedMembers = (memberData || []).map((member) => ({
    ...member,

    registrations: (registrationData || []).filter(
      (registration) =>
        Number(registration.member_id) === Number(member.id)
    ),
  }))
console.log('회원:', memberData)
console.log('수강권:', registrationData)
console.log('합친결과:', mergedMembers)
  setMembers(mergedMembers)
  setMembersLoading(false)
}

  const handleLogin = async (e) => {
    e.preventDefault()

    setError('')
    setLoginLoading(true)

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setError('이메일 또는 비밀번호를 확인해주세요.')
    }

    setLoginLoading(false)
  }

  const handleLogout = async () => {
  sessionStorage.removeItem('welcomeShown')

  await supabase.auth.signOut()
  adminCheckRef.current += 1
  setAdminChecking(false)
  setSignedInUser(null)
  setSession(null)
  setPendingRequestCount(0)
  setPage('home')
}

  // 강사 로그인 화면의 카카오 · 구글 로그인 (admin_users 에 등록된 소셜 계정 강사용)
  const handleSocialAdminLogin = async (provider) => {
    if (socialLoginLoading) return

    setError('')
    setSocialLoginError('')
    setSocialLoginLoading(provider)

    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/` },
    })

    if (oauthError) {
      console.error(oauthError)
      setSocialLoginLoading('')
      setSocialLoginError(
        '소셜 로그인을 시작하지 못했어요. 잠시 후 다시 시도해주세요.'
      )
    }
  }

  function exitStudentPortal() {
    if (window.location.hash.startsWith('#/student')) {
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search
      )
    }

    setRoute('admin')
  }

  if (loading) {
    return <div className="loading-screen">불러오는 중...</div>
  }

  if (route === 'student') {
    return <StudentPortal onExit={exitStudentPortal} />
  }

  if (!session) {
    return (
     <div className="login-page">
  <div className="login-box">
    <div className="login-brand">
      <img
        className="login-brand-logo"
        src="/logo-2h.png"
        alt="2H FREEDIVING 로고"
      />
      <h1>상혁쌤 강습관리</h1>
    </div>

    <p className="login-description">
      회원 및 수업 관리
    </p>

          {adminChecking && (
            <div className="login-checking">강사 권한을 확인하는 중...</div>
          )}

          {signedInUser && !adminChecking && (
            <div className="login-denied" role="status">
              <strong>강사 권한이 없는 계정이에요</strong>
              <span>
                수강생 페이지에서 수업 일정과 내 수업을 이용할 수 있어요. 강사
                화면은 admin_users 명단에 등록된 계정만 들어올 수 있어요.
              </span>
              <button
                type="button"
                className="login-denied-logout"
                onClick={handleLogout}
              >
                다른 계정으로 로그인
              </button>
            </div>
          )}

          <form onSubmit={handleLogin}>
            <label>이메일</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <label>비밀번호</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            {error && (
              <div className="login-error">{error}</div>
            )}

            <button type="submit" disabled={loginLoading}>
              {loginLoading ? '로그인 중...' : '로그인'}
            </button>
          </form>

          <div className="login-divider">
            <span>또는</span>
          </div>

          <div className="login-social-row">
            <button
              type="button"
              className="login-social-button kakao"
              onClick={() => handleSocialAdminLogin('kakao')}
              disabled={!!socialLoginLoading}
            >
              <span className="login-social-icon" aria-hidden="true">
                K
              </span>
              {socialLoginLoading === 'kakao'
                ? '카카오로 이동 중...'
                : '카카오 강사 로그인'}
            </button>

            <button
              type="button"
              className="login-social-button google"
              onClick={() => handleSocialAdminLogin('google')}
              disabled={!!socialLoginLoading}
            >
              <span className="login-social-icon" aria-hidden="true">
                G
              </span>
              {socialLoginLoading === 'google'
                ? '구글로 이동 중...'
                : '구글 강사 로그인'}
            </button>
          </div>

          <p className="login-social-hint">
            강사 명단(admin_users)에 등록된 카카오·구글 계정만 강사
            화면으로 들어와요. 등록된 강사는 강사 화면과 수강생 화면을 함께
            쓸 수 있어요.
          </p>

          {socialLoginError && (
            <div className="login-error">{socialLoginError}</div>
          )}

          <button
            type="button"
            className="login-student-button"
            onClick={() => {
              window.location.hash = '#/student'
            }}
          >
            🧑‍🎓 수강생 페이지 · 수업 일정
          </button>
        </div>
      </div>
    )
  }

  return (
  <div className="admin-page">

    {showWelcome && (
      <div className="welcome-overlay">
        <div className="welcome-popup">
          <img
            className="welcome-icon welcome-logo"
            src="/logo-2h-mark.png"
            alt="2H 프리다이빙 로고"
          />

          <h2>오늘도 화이팅!</h2>
          <p>토랑해토랑아 💙</p>

          <button
            type="button"
            onClick={() => setShowWelcome(false)}
          >
            좋아! 🫶
          </button>
        </div>
      </div>
    )}

    <Sidebar
      page={page}
      setPage={setPage}
      handleLogout={handleLogout}
      pendingRequestCount={pendingRequestCount}
    />

      <main className="content">
        {page === 'home' && (
         <Home
  members={members}
  setPage={setPage}
  pendingRequestCount={pendingRequestCount}
/>
        )}

        {page === 'schedule' && <Schedule loadMembers={loadMembers} />}

        {page === 'members' && (
          <Members
            members={members}
            loadMembers={loadMembers}
            membersLoading={membersLoading}
            paymentsVersion={paymentsVersion}
            onPaymentsChanged={handlePaymentsChanged}
          />
        )}

        {page === 'payments' && (
          <Payments
            paymentsVersion={paymentsVersion}
            onPaymentsChanged={handlePaymentsChanged}
          />
        )}

        {page === 'requests' && (
          <Requests
            refreshPendingCount={loadPendingRequestCount}
            setPage={setPage}
          />
        )}
      </main>
    </div>
  )
}

export default App