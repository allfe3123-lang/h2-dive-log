function Sidebar({ page, setPage, handleLogout }) {
  return (
    <>
      {/* =====================
          PC 사이드바
      ====================== */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">
            🤿
          </div>

          <div>
            <strong>강습관리</strong>
          </div>
        </div>

        <nav>
          <button
            className={page === 'home' ? 'nav-active' : ''}
            onClick={() => setPage('home')}
          >
            홈
          </button>

          <button
            className={page === 'schedule' ? 'nav-active' : ''}
            onClick={() => setPage('schedule')}
          >
            스케줄
          </button>

          <button
            className={page === 'members' ? 'nav-active' : ''}
            onClick={() => setPage('members')}
          >
            회원
          </button>

          <button
            className={page === 'payments' ? 'nav-active' : ''}
            onClick={() => setPage('payments')}
          >
            수강권 · 결제
          </button>
        </nav>

        <button
          className="logout"
          onClick={handleLogout}
        >
          로그아웃
        </button>
      </aside>

      {/* =====================
          모바일 하단 메뉴
      ====================== */}
      <nav className="mobile-bottom-nav">
        <button
          className={page === 'home' ? 'mobile-nav-active' : ''}
          onClick={() => setPage('home')}
        >
          <span>🏠</span>
          <small>홈</small>
        </button>

        <button
          className={page === 'schedule' ? 'mobile-nav-active' : ''}
          onClick={() => setPage('schedule')}
        >
          <span>📅</span>
          <small>스케줄</small>
        </button>

        <button
          className={page === 'members' ? 'mobile-nav-active' : ''}
          onClick={() => setPage('members')}
        >
          <span>👤</span>
          <small>회원</small>
        </button>

        <button
          className={page === 'payments' ? 'mobile-nav-active' : ''}
          onClick={() => setPage('payments')}
        >
          <span>💳</span>
          <small>결제</small>
        </button>

        <button
          onClick={handleLogout}
        >
          <span>👋</span>
          <small>로그아웃</small>
        </button>
      </nav>
    </>
  )
}

export default Sidebar