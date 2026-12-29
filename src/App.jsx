import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

import Sidebar from './components/Sidebar'
import Home from './pages/Home'
import Schedule from './pages/Schedule'
import Members from './pages/Members'
import Payments from './pages/Payments'

function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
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

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)

      if (data.session) {
        loadMembers()
      }
    })

    

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
  setSession(newSession)

  if (newSession) {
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
  }
})

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
  localStorage.setItem('currentPage', page)
}, [page])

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
  setPage('home')
}

  if (loading) {
    return <div className="loading-screen">불러오는 중...</div>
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
    />

      <main className="content">
        {page === 'home' && (
         <Home
  members={members}
  setPage={setPage}
/>
        )}

        {page === 'schedule' && <Schedule loadMembers={loadMembers} />}

        {page === 'members' && (
          <Members
            members={members}
            loadMembers={loadMembers}
            membersLoading={membersLoading}
          />
        )}

        {page === 'payments' && <Payments />}
      </main>
    </div>
  )
}

export default App