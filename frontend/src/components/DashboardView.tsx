import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  QrCode,
  ScanLine,
  Users,
} from 'lucide-react';
import { DIPLOMA_PROGRAMS, PROGRAM_MAP } from '../constants/programs';
import type { ClassSession, ProgramCode, SessionAttendance, Student, UserProfile } from '../types';
import { computeTrainingSummaries } from '../utils/analytics';
import {
  formatHHMMTo12h,
  formatManilaTime,
  formatSessionDateLabel,
  formatTrainingHours,
  getManilaDateString,
} from '../utils/time';

interface DashboardViewProps {
  user: UserProfile;
  students: Student[];
  sessions: ClassSession[];
  attendance: SessionAttendance[];
  onNavigate: (tab: 'attendance' | 'students' | 'programs' | 'logs') => void;
  onOpenSession: (sessionId: string) => void;
}

export function DashboardView({
  user,
  students,
  sessions,
  attendance,
  onNavigate,
  onOpenSession,
}: DashboardViewProps) {
  const today = getManilaDateString();
  const [sessionProgramFilter, setSessionProgramFilter] = useState<ProgramCode | 'ALL'>('ALL');
  const [showAllSessions, setShowAllSessions] = useState(false);

  const todaySessions = useMemo(
    () => sessions.filter((s) => s.session_date === today),
    [sessions, today]
  );

  const todayPrograms = useMemo(() => {
    const counts = new Map<ProgramCode, number>();
    for (const s of todaySessions) {
      counts.set(s.program_code, (counts.get(s.program_code) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [todaySessions]);

  const filteredTodaySessions = useMemo(() => {
    if (sessionProgramFilter === 'ALL') return todaySessions;
    return todaySessions.filter((s) => s.program_code === sessionProgramFilter);
  }, [todaySessions, sessionProgramFilter]);

  const visibleTodaySessions = useMemo(
    () => (showAllSessions ? filteredTodaySessions : filteredTodaySessions.slice(0, 6)),
    [filteredTodaySessions, showAllSessions]
  );

  const recentScans = useMemo(() => {
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const sessionMap = new Map(sessions.map((s) => [s.id, s]));
    return attendance
      .filter((a) => Boolean(a.scanned_at))
      .sort((a, b) => (b.scanned_at ?? '').localeCompare(a.scanned_at ?? ''))
      .slice(0, 6)
      .map((rec) => ({
        rec,
        student: studentMap.get(rec.student_id),
        session: sessionMap.get(rec.session_id),
      }))
      .filter((x) => x.student && x.session);
  }, [attendance, students, sessions]);

  const summaries = useMemo(
    () => computeTrainingSummaries(students, sessions, attendance),
    [students, sessions, attendance]
  );

  const totalWeekMinutes = useMemo(
    () => summaries.reduce((sum, item) => sum + item.weekMinutes, 0),
    [summaries]
  );

  const visiblePrograms = useMemo(() => {
    if (user.role === 'instructor' && user.assigned_courses.length > 0) {
      return DIPLOMA_PROGRAMS.filter((p) => user.assigned_courses.includes(p.code));
    }
    return DIPLOMA_PROGRAMS;
  }, [user]);

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-(--km-text)">
            {user.full_name}
          </h2>
          <span
            className={`rounded-md px-2 py-0.5 font-mono-tabular text-[10px] font-bold uppercase tracking-wide ${
              user.role === 'admin'
                ? 'bg-orange-50 text-(--km-primary) border border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900/60'
                : 'bg-(--km-surface-muted) text-(--km-text-muted) border border-(--km-border)'
            }`}
          >
            {user.role}
          </span>
          <span className="rounded-md border border-(--km-border) bg-(--km-surface) px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-(--km-text-muted)">
            {formatSessionDateLabel(today)}
          </span>
        </div>

        {user.role !== 'admin' ? (
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="inline-flex min-h-10 sm:min-h-9.5 items-center justify-center gap-2 rounded-lg bg-(--km-primary) hover:bg-(--km-primary-hover) active:scale-[0.985] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer transition-all shrink-0 self-start sm:self-auto"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>Start Session</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="inline-flex min-h-10 sm:min-h-9.5 items-center justify-center gap-2 rounded-lg border border-(--km-border-strong) bg-(--km-surface) hover:bg-(--km-surface-muted) active:scale-[0.985] px-3.5 py-2 text-xs font-semibold text-(--km-text) cursor-pointer transition-all shrink-0 self-start sm:self-auto"
          >
            <Users className="h-4 w-4 text-(--km-primary)" aria-hidden="true" />
            <span>Manage Students</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Active / Today's Class Sessions */}
        <div className="lg:col-span-2 rounded-xl border border-(--km-border) bg-(--km-surface) overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:px-5 border-b border-(--km-border)">
            <h3 className="text-sm font-bold text-(--km-text)">
              Today&apos;s Class Sessions
            </h3>
            <button
              type="button"
              onClick={() => onNavigate(user.role === 'admin' ? 'logs' : 'attendance')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
            >
              <span>{user.role === 'admin' ? 'View Logs' : 'Roll Call'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {todayPrograms.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 sm:px-5 border-b border-(--km-border) bg-(--km-surface-muted)/35">
              <button
                type="button"
                onClick={() => {
                  setSessionProgramFilter('ALL');
                  setShowAllSessions(false);
                }}
                className={`min-h-9 sm:min-h-0 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  sessionProgramFilter === 'ALL'
                    ? 'bg-(--km-primary) text-white'
                    : 'bg-(--km-surface) text-(--km-text-muted) border border-(--km-border) hover:text-(--km-text)'
                }`}
              >
                All ({todaySessions.length})
              </button>
              {todayPrograms.map(([code, count]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setSessionProgramFilter(code);
                    setShowAllSessions(false);
                  }}
                  className={`min-h-9 sm:min-h-0 rounded-md px-2.5 py-1 font-mono-tabular text-[11px] font-semibold transition-colors cursor-pointer ${
                    sessionProgramFilter === code
                      ? 'bg-(--km-primary) text-white'
                      : 'bg-(--km-surface) text-(--km-text-muted) border border-(--km-border) hover:text-(--km-text)'
                  }`}
                >
                  {code} ({count})
                </button>
              ))}
            </div>
          )}

          {filteredTodaySessions.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-2">
              <div className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-xl bg-(--km-surface-muted) text-(--km-text-muted)">
                <CalendarClock className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-xs font-semibold text-(--km-text)">No class sessions today</p>
              <p className="text-[11px] text-(--km-text-muted) max-w-xs mx-auto">
                {user.role === 'admin'
                  ? 'Active instructor sessions for today will appear here automatically.'
                  : 'Launch a new class session to begin scanning QR badges or recording roll call.'}
              </p>
              {user.role !== 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-(--km-primary) hover:bg-(--km-primary-hover) px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Open Attendance</span>
                </button>
              )}
            </div>
          ) : (
            <div className="p-3.5 sm:p-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {visibleTodaySessions.map((sess) => {
                  const prog = PROGRAM_MAP[sess.program_code];
                  const sessAtt = attendance.filter((a) => a.session_id === sess.id);
                  const cohortCount = students.filter(
                    (s) =>
                      s.status === 'Active' &&
                      s.program_code === sess.program_code &&
                      s.year_level === sess.year_level &&
                      s.batch_section === sess.batch_section
                  ).length;

                  return (
                    <div
                      key={sess.id}
                      className="rounded-lg border border-(--km-border) bg-(--km-surface-muted)/20 p-3 flex flex-col justify-between gap-2.5 hover:bg-(--km-surface-muted)/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            title={prog?.name}
                            className="rounded border border-(--km-border-strong) bg-(--km-surface) px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-(--km-text)"
                          >
                            {sess.program_code}
                          </span>
                          <span className="text-[11px] font-medium text-(--km-text-muted)">
                            {sess.year_level} · {sess.batch_section}
                          </span>
                          <span
                            className={`text-[10px] font-bold ${
                              sess.status === 'open'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-(--km-text-muted)'
                            }`}
                          >
                            {sess.status === 'open' ? 'LIVE / OPEN' : 'FINALIZED'}
                          </span>
                        </div>
                        <h4 className="mt-1 text-xs font-bold text-(--km-text) truncate">
                          {sess.subject_title}
                        </h4>
                        <p className="mt-0.5 text-[11px] text-(--km-text-muted) truncate">
                          {sess.instructor_name}
                          {sess.start_time ? ` · ${formatHHMMTo12h(sess.start_time)}` : ''} ·{' '}
                          {sessAtt.length}/{cohortCount} recorded
                        </p>
                      </div>

                      {user.role !== 'admin' ? (
                        <button
                          type="button"
                          onClick={() => onOpenSession(sess.id)}
                          className="inline-flex min-h-10 sm:min-h-0 items-center justify-center gap-1.5 rounded-lg bg-[#2e2e30] dark:bg-(--km-primary) hover:bg-[#3b3b3d] dark:hover:bg-(--km-primary-hover) px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          <span>{sess.status === 'open' ? 'Open Scanner' : 'View Roll Call'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate('logs')}
                          className="inline-flex min-h-10 sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-(--km-border-strong) bg-(--km-surface) hover:bg-(--km-surface-muted) px-3 py-1.5 text-xs font-semibold text-(--km-text) cursor-pointer"
                        >
                          <span>View Logs</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {filteredTodaySessions.length > 6 && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAllSessions((v) => !v)}
                    className="inline-flex min-h-10 sm:min-h-0 items-center gap-1.5 rounded-lg border border-(--km-border-strong) bg-(--km-surface) hover:bg-(--km-surface-muted) px-4 py-1.5 text-xs font-semibold text-(--km-text) cursor-pointer"
                  >
                    {showAllSessions
                      ? 'Show fewer sessions'
                      : `Show all ${filteredTodaySessions.length} sessions`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Scan Feed */}
        <div className="rounded-xl border border-(--km-border) bg-(--km-surface) overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:px-5 border-b border-(--km-border)">
            <h3 className="text-sm font-bold text-(--km-text)">
              Recent Check-Ins
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('logs')}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
            >
              All Logs
            </button>
          </div>

          {recentScans.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-2">
              <div className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-xl bg-(--km-surface-muted) text-(--km-text-muted)">
                <ScanLine className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-xs font-semibold text-(--km-text)">No check-ins yet</p>
              <p className="text-[11px] text-(--km-text-muted)">
                QR and NFC student check-ins will stream here live.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-(--km-border)">
              {recentScans.map(({ rec, student, session }) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-2 px-4 py-3 sm:px-5 hover:bg-(--km-surface-muted)/40 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-(--km-text) truncate">
                      {student?.full_name}
                    </p>
                    <p className="text-[11px] text-(--km-text-muted) truncate">
                      {student?.program_code} · {session?.subject_title}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block text-[11px] font-bold ${
                        rec.status === 'Present'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {rec.status}
                    </span>
                    <p className="mt-0.5 text-[10px] font-mono text-(--km-text-muted)">
                      {formatManilaTime(rec.scanned_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Program Enrollment & Weekly Training Hours Summary */}
      <div className="rounded-xl border border-(--km-border) bg-(--km-surface) p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
          <h3 className="text-sm font-bold text-(--km-text)">
            {user.role === 'instructor' ? 'Assigned Programs' : 'Programs'}
          </h3>
          <span className="text-xs text-(--km-text-muted)">
            This week:{' '}
            <strong className="text-(--km-text) font-mono-tabular">
              {formatTrainingHours(totalWeekMinutes)}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {visiblePrograms.map((prog) => {
            const count = students.filter(
              (s) => s.program_code === prog.code && s.status === 'Active'
            ).length;
            return (
              <button
                key={prog.code}
                type="button"
                onClick={() => onNavigate(user.role === 'admin' ? 'programs' : 'students')}
                className="group text-left rounded-lg border border-(--km-border) bg-(--km-surface-muted)/45 hover:bg-(--km-surface) hover:border-(--km-border-strong) p-3 transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded border border-(--km-border-strong) bg-(--km-surface) px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-(--km-text)">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: prog.accentColor }}
                    />
                    {prog.code}
                  </span>
                </div>
                <p className="mt-2 text-lg font-bold font-mono-tabular text-(--km-text) group-hover:text-(--km-primary) transition-colors">
                  {count}
                </p>
                <p className="text-[10px] text-(--km-text-muted) line-clamp-2 leading-tight">
                  {prog.name}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
