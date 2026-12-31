import { useMemo } from 'react'
import { getKstDateString } from '../utils/kst'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function pad(value) {
  return String(value).padStart(2, '0')
}

function dateToString(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function getTodayString() {
  // 오늘 표시도 항상 한국 시간(KST) 기준
  return getKstDateString()
}

// =========================================================
//   월간 달력 (공용)
//   - 강사 스케줄(Schedule)과 수강생 페이지(StudentPortal)가 같은 달력을 씁니다.
//   - 헤더(월 이동 · 오늘) / 요일 / 날짜 격자까지 이 컴포넌트가 그리고,
//     날짜 칸 안의 일정 내용은 renderDayEvents 로, 날짜를 눌렀을 때 나오는
//     상세 영역은 children 으로 받습니다.
// =========================================================
function MonthCalendar({
  calendarDate,
  selectedDate,
  onSelectDate,
  onChangeMonth,
  onToday,
  getDayCount,
  renderDayEvents,
  children,
}) {
  const year = calendarDate.getFullYear()
  const month = calendarDate.getMonth()
  const todayString = getTodayString()

  const days = useMemo(() => {
    const firstDay = new Date(year, month, 1)
    const lastDay = new Date(year, month + 1, 0)
    const list = []

    for (let i = 0; i < firstDay.getDay(); i++) {
      list.push(null)
    }

    for (let day = 1; day <= lastDay.getDate(); day++) {
      list.push(new Date(year, month, day))
    }

    while (list.length % 7 !== 0) {
      list.push(null)
    }

    return list
  }, [year, month])

  return (
    <section className="panel schedule-calendar">
      <div className="schedule-calendar-header">
        <div className="calendar-month-nav">
          <button
            type="button"
            onClick={() => onChangeMonth(-1)}
            aria-label="이전 달"
          >
            ‹
          </button>

          <h2>
            {year}년 {month + 1}월
          </h2>

          <button
            type="button"
            onClick={() => onChangeMonth(1)}
            aria-label="다음 달"
          >
            ›
          </button>
        </div>

        <button type="button" className="today-button" onClick={onToday}>
          오늘
        </button>
      </div>

      <div className="schedule-weekdays">
        {WEEKDAYS.map((label, index) => (
          <div
            key={label}
            className={
              index === 0 ? 'sunday' : index === 6 ? 'saturday' : undefined
            }
          >
            {label}
          </div>
        ))}
      </div>

      <div className="schedule-calendar-grid">
        {days.map((date, index) => {
          if (!date) {
            return (
              <div
                key={`blank-${index}`}
                className="schedule-calendar-cell blank-cell"
              />
            )
          }

          const dateString = dateToString(date)
          const isToday = dateString === todayString
          const isSelected = dateString === selectedDate
          const dayOfWeek = date.getDay()
          const dayCount = getDayCount ? getDayCount(dateString) : 0

          return (
            <button
              type="button"
              key={dateString}
              className={[
                'schedule-calendar-cell',
                isToday ? 'is-today' : '',
                isSelected ? 'is-selected' : '',
                dayOfWeek === 0 ? 'is-sunday' : '',
                dayOfWeek === 6 ? 'is-saturday' : '',
              ].join(' ')}
              onClick={() => onSelectDate(isSelected ? null : dateString)}
            >
              <div className="schedule-date-row">
                <span className="schedule-date-number">{date.getDate()}</span>

                {dayCount > 0 && (
                  <span className="lesson-count">{dayCount}</span>
                )}
              </div>

              <div className="schedule-day-events">
                {renderDayEvents ? renderDayEvents(dateString) : null}
              </div>
            </button>
          )
        })}
      </div>

      {children}
    </section>
  )
}

export default MonthCalendar
