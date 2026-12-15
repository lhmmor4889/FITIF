import { Activity, ChevronLeft, ChevronRight, Info, Mic, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router";

import { useAuth } from "../auth/AuthProvider";
import { calendarDateLink, getCalendarDayRange, readCalendarDate } from "../health/calendarDate";
import { loadCalendarRecordDays, loadPressurePoints } from "../health/calendarRecordDays";
import HealthSummaryStatus from "../health/HealthSummaryStatus";
import { useHealthSummary } from "../health/useHealthSummary";
import { getStressDate } from "../stress/stressRecords";
import { homeHealthCards } from "./homeHealthCards";
import { getSummaryPeriod, type SummaryPeriod } from "./homeSummaryPeriod";
import DailyHealthNotebook from "../components/DailyHealthNotebook";
import "./HomePage.css";

const DAY = 24 * 3_600_000;
const KOREA_OFFSET = 9 * 3_600_000;
const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

const monthTitle = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric", month: "long", timeZone: "UTC",
});
const shortDate = new Intl.DateTimeFormat("ko-KR", {
  month: "long", day: "numeric", timeZone: "UTC",
});
const fullDate = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric", month: "long", day: "numeric", weekday: "long", timeZone: "UTC",
});

type CalendarView = "week" | "month";

function startOfWeek(day: number) {
  return day - new Date(day).getUTCDay() * DAY;
}

function calendarDays(selected: number, view: CalendarView) {
  const date = new Date(selected);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const first = view === "week" ? startOfWeek(selected) : startOfWeek(Date.UTC(year, month, 1));
  const count = view === "week" ? 7 : (startOfWeek(Date.UTC(year, month + 1, 0)) - first) / DAY + 7;
  return Array.from({ length: count }, (_, index) => first + index * DAY);
}

function movePeriod(selected: number, view: CalendarView, direction: -1 | 1) {
  if (view === "week") return selected + direction * 7 * DAY;
  const date = new Date(selected);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + direction;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay));
}

async function loadDailyPressure(token: string, period: SummaryPeriod | undefined, signal: AbortSignal) {
  if (!period) return undefined;
  const points = await loadPressurePoints(token, period.start, period.end, signal);
  return points.reduce<(typeof points)[number] | undefined>((latest, point) =>
    !latest || point.timestamp > latest.timestamp ? point : latest, undefined);
}

function PressurePreview({ period }: { period: SummaryPeriod }) {
  const { result, retry } = useHealthSummary(period, loadDailyPressure);
  if (result.status === "loading") return <HealthSummaryStatus status="loading" />;
  if (result.status === "error") return <HealthSummaryStatus status="error" retry={retry} label="혈압" />;
  if (!result.data) return <HealthSummaryStatus status="empty" />;
  return <span>{result.data.systolic} / {result.data.diastolic} mmHg</span>;
}

function DateRecords({ selected, today }: { selected: number; today: number }) {
  const date = new Date(selected).toISOString().slice(0, 10);
  const period = useMemo((): SummaryPeriod => {
    if (selected === today) return getSummaryPeriod(1);
    return { days: 1, ...getCalendarDayRange(date) };
  }, [date, selected, today]);

  return (
    <section className="home-date-records" aria-labelledby="home-date-title">
      <Link
        to="/records"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          textDecoration: "none",
          color: "inherit",
        }}
      >
        <h2 id="home-date-title" aria-live="polite" style={{ margin: 0 }}>
          {shortDate.format(selected)} 건강기록
        </h2>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "2px",
            fontSize: "12px",
            fontWeight: 600,
            color: "#0f766e",
          }}
        >
          전체 보기 <ChevronRight size={15} aria-hidden="true" />
        </span>
      </Link>
      {selected > today ? <p className="home-card-status">아직 기록할 수 없는 날짜예요.</p> : (
        <>
          <ul className="home-record-list">
            {homeHealthCards.map(({ id, title, icon: Icon, href, Preview }) => (
              <li key={id}>
                <Link to={calendarDateLink(href, date)} className="home-record-link">
                  <span className="home-card-icon"><Icon size={17} aria-hidden="true" /></span>
                  <span>{title}</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
                <div className="home-record-value"><Preview period={period} /></div>
              </li>
            ))}
            <li>
              <Link to={calendarDateLink("/chat/record", date)} className="home-record-link">
                <span className="home-card-icon"><Activity size={17} aria-hidden="true" /></span>
                <span>혈압</span>
                <ChevronRight size={15} aria-hidden="true" />
              </Link>
              <div className="home-record-value"><PressurePreview period={period} /></div>
            </li>
          </ul>
          <DailyHealthNotebook date={date} />
          <Link className="home-record-link" to={calendarDateLink("/chat/record", date)}>채팅으로 기록</Link>
        </>
      )}
    </section>
  );
}

export default function HomePage() {
  const { member } = useAuth();
  const displayName = member?.name?.trim() || member?.login_id || "회원";
  // 날짜는 한국 기준으로 선택하고, 달력 계산은 브라우저 시간대에 영향을 받지 않게 한다.
  const today = Date.parse(getStressDate());
  const { search } = useLocation();
  const [selected, setSelected] = useState(() => {
    const date = readCalendarDate(search);
    return date ? Date.parse(date) : today;
  });
  const [view, setView] = useState<CalendarView>("month");
  const days = calendarDays(selected, view);
  const first = days[0];
  const rangeStart = first - KOREA_OFFSET;
  const rangeEnd = Math.min(first + (days.length - 1) * DAY, today) + DAY - KOREA_OFFSET;
  const calendarRange = useMemo(() => rangeStart < rangeEnd
    ? { start: rangeStart, end: rangeEnd }
    : undefined, [rangeStart, rangeEnd]);
  const { result: records, retry } = useHealthSummary(calendarRange, loadCalendarRecordDays);
  const title = view === "month" ? monthTitle.format(selected) :
    `${shortDate.format(days[0])} – ${shortDate.format(days[6])}`;
  const periodName = view === "month" ? "달" : "주";

  return (
    <div className="home-page home-summary">
      <header className="home-summary-heading">
        <h1 id="health-calendar-title">건강 캘린더</h1>
        <p>안녕하세요, {displayName}님!</p>
      </header>

      <section className="home-calendar" aria-labelledby="health-calendar-title">
        <div className="home-calendar-controls">
          <div className="home-calendar-views" role="group" aria-label="달력 보기">
            <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")}>주간</button>
            <button type="button" aria-pressed={view === "month"} onClick={() => setView("month")}>월간</button>
          </div>
          <button type="button" className="home-calendar-today" onClick={() => setSelected(today)}>오늘</button>
        </div>
        <div className="home-calendar-navigation">
          <button type="button" aria-label={`이전 ${periodName}`}
            onClick={() => setSelected((day) => movePeriod(day, view, -1))}>
            <ChevronLeft size={21} aria-hidden="true" />
          </button>
          <h2 aria-live="polite">{title}</h2>
          <button type="button" aria-label={`다음 ${periodName}`}
            onClick={() => setSelected((day) => movePeriod(day, view, 1))}>
            <ChevronRight size={21} aria-hidden="true" />
          </button>
        </div>
        <div className="home-calendar-grid">
          {weekdays.map((day) => <span key={day} className="home-calendar-weekday">{day}</span>)}
          {days.map((day) => {
            const key = new Date(day).toISOString().slice(0, 10);
            const recorded = records.status === "ready" && records.data.days.has(key);
            const known = recorded || day > today || (records.status === "ready" && records.data.complete);
            const recordState = recorded ? "present" : known ? "empty" : "unknown";
            const recordLabel = recorded ? "기록 있음" : known ? "기록 없음" : "기록 확인 전";
            return (
              <button
                key={day}
                type="button"
                className="home-calendar-day"
                data-outside-month={view === "month" && new Date(day).getUTCMonth() !== new Date(selected).getUTCMonth()}
                data-record-state={recordState}
                aria-label={`${fullDate.format(day)}, ${recordLabel}`}
                aria-current={day === today ? "date" : undefined}
                aria-pressed={day === selected}
                onClick={() => setSelected(day)}
              >
                <span>{new Date(day).getUTCDate()}</span>
                <span className="home-calendar-dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <div className="home-calendar-legend">
          <span data-record-state="present"><span className="home-calendar-dot" aria-hidden="true" />기록 있음</span>
          <span data-record-state="empty"><span className="home-calendar-dot" aria-hidden="true" />기록 없음</span>
        </div>
        {records.status === "loading" && first <= today && (
          <span className="home-card-status" role="status">기록 표시를 불러오는 중</span>
        )}
        {(records.status === "error" || (records.status === "ready" && !records.data.complete)) && (
          <HealthSummaryStatus status="error" label="캘린더 기록" retry={retry} />
        )}
      </section>

      <Link to="/diet" className="home-kidney-card" aria-label="신장 · 식단 기록 보기">
        <div><strong>신장 · 식단 기록</strong><span>분석 미제공</span></div>
        <p>저장된 영양제와 오늘 식단 기록 확인하기</p>
      </Link>

      <DateRecords selected={selected} today={today} />

      <Link to="/chat" className="home-summary-chat">
        <span className="home-chat-icon"><Mic size={21} aria-hidden="true" /></span>
        <strong>FITIF AI에 건강 이야기하기</strong>
        <Send size={19} aria-hidden="true" />
      </Link>

      <div className="medical-notice">
        <Info size={20} aria-hidden="true" />
        <p>FITIF는 건강 관리를 돕는 정보를 제공하며, 의료 전문가의 진단이나 치료를 대신하지 않습니다.</p>
      </div>
    </div>
  );
}
