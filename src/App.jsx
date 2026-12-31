import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

import Sidebar from './components/Sidebar'
import Home from './pages/Home'
import Schedule from './pages/Schedule'
import Members from './pages/Members'
import Payments from './pages/Payments'
import Requests from './pages/Requests'
import StudentPortal from './pages/StudentPortal'

// 수강생이 카카오/구글 소셜 로그인으로 들어와도 관리자 화면은 열리지 않게 합니다.
// (관리자 = 이메일/비밀번호 강사 계정. DB 쪽에서도 is_admin() 정책으로 한 번 더 막습니다)
function isAdminSession(session) {
  const provider = session?.user?.app_metadata?.provider
  return !!session && provider !== 'kakao' && provider !== 'google'
}

function App() {
  const [session, setSession] = useState(null)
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

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const adminSession = isAdminSession(data.session) ? data.session : null
      setSession(adminSession)
      setLoading(false)

      if (adminSession) {
        loadMembers()
      }
    })

    

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
  const adminSession = isAdminSession(newSession) ? newSession : null
  setSession(adminSession)

  if (adminSession) {
    loadMembers()

    if (event === 'SIGNED_IN') {
  const alreadyShown =
    sessionStorage.getItem('welcomeShown')

  if (!alreadyShown) {
    setShowWelcome(true)
    sessionStorage.setItem('welcomeShown', 'true')
  }
}
  } else {
    setMembers([])
    setPendingRequestCount(0)
  }
})

    return () => subscription.unsubscribe()
  }, [])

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
  setPendingRequestCount(0)
  setPage('home')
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
      <span className="login-brand-icon">🤿</span>
      <h1>상혁쌤 강습관리</h1>
    </div>

    <p className="login-description">
      회원 및 수업 관리
    </p>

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
          <div className="welcome-icon">🤿</div>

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