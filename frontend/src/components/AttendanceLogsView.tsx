import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  Search,
  X,
} from 'lucide-react';
import { DIPLOMA_PROGRAMS, PROGRAM_MAP } from '../constants/programs';
import type {
  ClassSession,
  ProgramCode,
  SessionAttendance,
  Student,
  TimeRangeFilter,
  UserProfile,
} from '../types';
import { computeTrainingSummaries } from '../utils/analytics';
import {
  exportAttendanceSummaryToXlsx,
  exportScanHistoryToCsv,
} from '../utils/export';
import {
  formatManilaDateTime,
  formatSessionDateLabel,
  formatTrainingHours,
  getManilaPeriodBounds,
} from '../utils/time';
import { SemesterAttendanceModal } from './SemesterAttendanceModal';
import { StudentTodayDrawer } from './StudentTodayDrawer';

interface AttendanceLogsViewProps {
  user: UserProfile;
  students: Student[];
  sessions: ClassSession[];
  attendance: SessionAttendance[];
}

export function AttendanceLogsView({
  user,
  students,
  sessions,
  attendance,
}: AttendanceLogsViewProps) {
  const bounds = useMemo(() => getManilaPeriodBounds(), []);
  const [range, setRange] = useState<TimeRangeFilter | 'date'>('today');
  const [selectedDate, setSelectedDate] = useState<string>(bounds.today);
  const [programFilter, setProgramFilter] = useState<ProgramCode | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'hours' | 'history'>('hours');
  const [drawerStudent, setDrawerStudent] = useState<Student | null>(null);
  const [semesterModalStudentId, setSemesterModalStudentId] = useState<string | 'ALL' | null>(null);

  const summaries = useMemo(
    () => computeTrainingSummaries(students, sessions, attendance),
    [students, sessions, attendance]
  );

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries.filter((item) => {
      if (programFilter !== 'ALL' && item.student.program_code !== programFilter) return false;
      if (q) {
        const match =
          item.student.full_name.toLowerCase().includes(q) ||
          item.student.student_code.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [summaries, programFilter, search]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return attendance
      .filter((rec) => {
        const st = studentMap.get(rec.student_id);
        const sess = sessionMap.get(rec.session_id);
        if (!st || !sess) return false;
        if (programFilter !== 'ALL' && sess.program_code !== programFilter) return false;

        if (range === 'today' && sess.session_date !== bounds.today) return false;
        if (range === 'date' && sess.session_date !== selectedDate) return false;
        if (
          range === 'week' &&
          (sess.session_date < bounds.weekStart || sess.session_date > bounds.weekEnd)
        ) {
          return false;
        }
        if (range === 'month' && !sess.session_date.startsWith(bounds.monthPrefix)) return false;

        if (q) {
          const match =
            st.full_name.toLowerCase().includes(q) ||
            st.student_code.toLowerCase().includes(q) ||
            sess.subject_title.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => (b.scanned_at ?? b.updated_at).localeCompare(a.scanned_at ?? a.updated_at));
  }, [attendance, studentMap, sessionMap, programFilter, range, selectedDate, bounds, search]);

  const totalRangeMinutes = useMemo(() => {
    if (range === 'date') {
      return filteredLogs.reduce((acc, rec) => acc + (rec.training_minutes || 0), 0);
    }
    return filteredSummaries.reduce((acc, item) => {
      if (range === 'today') return acc + item.todayMinutes;
      if (range === 'week') return acc + item.weekMinutes;
      return acc + item.monthMinutes;
    }, 0);
  }, [filteredSummaries, filteredLogs, range]);

  const rangeLabel =
    range === 'today'
      ? 'Today'
      : range === 'date'
      ? formatSessionDateLabel(selectedDate)
      : range === 'week'
      ? 'This Week'
      : 'This Month';

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="text-lg font-bold tracking-tight text-(--km-text)">
            Attendance &amp; Hours
          </h2>
          <span className="text-xs text-(--km-text-muted)">
            {rangeLabel}:{' '}
            <strong className="font-mono-tabular text-(--km-primary)">
              {formatTrainingHours(totalRangeMinutes)}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSemesterModalStudentId('ALL')}
            className="col-span-2 sm:col-span-1 inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-lg bg-(--km-primary) hover:bg-(--km-primary-hover) px-3.5 text-xs font-semibold text-white cursor-pointer"
          >
            <CalendarDays className="h-4 w-4" />
            <span>Semester Report</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void exportAttendanceSummaryToXlsx(filteredSummaries, filteredLogs, sessions, students)
            }
            className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-3.5 text-xs font-semibold text-(--km-text) hover:bg-(--km-surface-muted) cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Export (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => exportScanHistoryToCsv(filteredLogs, sessions, students)}
            className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-3.5 text-xs font-semibold text-(--km-text) hover:bg-(--km-surface-muted) cursor-pointer"
          >
            <Download className="h-4 w-4 text-(--km-primary)" />
            <span>Logs (.csv)</span>
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <div className="grid grid-cols-2 sm:inline-flex rounded-lg border border-(--km-border) bg-(--km-surface-muted) p-0.5">
            {(
              [
                ['hours', 'Hours'],
                ['history', 'Scan Logs'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`min-h-10 sm:min-h-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  tab === key
                    ? 'bg-(--km-surface) text-(--km-text) border border-(--km-border)'
                    : 'text-(--km-text-muted) hover:text-(--km-text) border border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 sm:inline-flex rounded-lg border border-(--km-border) bg-(--km-surface-muted) p-0.5">
            {(
              [
                ['today', 'Today'],
                ['week', 'This Week'],
                ['month', 'Monthly'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`min-h-10 sm:min-h-0 rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  range === key
                    ? 'bg-(--km-surface) text-(--km-text) shadow-xs border border-(--km-border)'
                    : 'text-(--km-text-muted) hover:text-(--km-text) border border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Calendar className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-(--km-text-muted)" />
            <input
              type="date"
              aria-label="Filter attendance by specific date"
              value={selectedDate}
              onChange={(e) => {
                if (!e.target.value) return;
                setSelectedDate(e.target.value);
                setRange('date');
                setTab('history');
              }}
              className={`w-full sm:w-auto min-h-10 sm:min-h-0 rounded-lg border pl-8 pr-2.5 py-1.5 text-base sm:text-xs font-mono-tabular font-semibold transition-colors focus:border-(--km-primary) ${
                range === 'date'
                  ? 'border-(--km-primary) bg-orange-50 dark:bg-orange-950/40 text-(--km-primary) dark:text-orange-300'
                  : 'border-(--km-border-strong) bg-(--km-surface) text-(--km-text)'
              }`}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-(--km-text-muted)" />
            <input
              type="text"
              aria-label="Search student or subject"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or subject…"
              className="w-full sm:w-56 rounded-lg border border-(--km-border-strong) bg-(--km-surface) pl-9 pr-8 py-1.5 text-base sm:text-xs text-(--km-text) placeholder:text-(--km-text-muted) focus:border-(--km-primary)"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-md text-(--km-text-muted) hover:bg-(--km-surface-muted) hover:text-(--km-text) cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Filter logs by program"
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value as ProgramCode | 'ALL')}
            className="rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-2.5 py-1.5 text-base sm:text-xs text-(--km-text) focus:border-(--km-primary)"
          >
            <option value="ALL">All Programs</option>
            {(user.role === 'instructor' && user.assigned_courses.length > 0
              ? DIPLOMA_PROGRAMS.filter((p) => user.assigned_courses.includes(p.code))
              : DIPLOMA_PROGRAMS
            ).map((p) => (
              <option key={p.code} value={p.code}>
                {p.code}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tab === 'hours' ? (
        <div className="rounded-xl border border-(--km-border) bg-(--km-surface) overflow-hidden">
          {filteredSummaries.length === 0 ? (
            <div className="p-8 text-center text-xs text-(--km-text-muted)">
              <Clock className="mx-auto h-6 w-6 text-(--km-text-muted) mb-2" />
              No matching students
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-(--km-border)">
                {filteredSummaries.map((item) => {
                  const prog = PROGRAM_MAP[item.student.program_code];
                  return (
                    <button
                      key={item.student.id}
                      type="button"
                      onClick={() => setDrawerStudent(item.student)}
                      className="w-full text-left p-3.5 space-y-2.5 active:bg-(--km-surface-muted)/60 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-(--km-text) truncate">
                            {item.student.full_name}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-tabular text-[11px] font-semibold text-(--km-primary)">
                              {item.student.student_code}
                            </span>
                            <span
                              title={prog?.name}
                              className="rounded border border-(--km-border-strong) bg-(--km-surface-muted) px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-(--km-text)"
                            >
                              {item.student.program_code}
                            </span>
                            <span className="text-[11px] text-(--km-text-muted)">
                              {item.student.year_level} · {item.student.batch_section}
                            </span>
                          </div>
                        </div>
                        <ChevronRight
                          className="h-4 w-4 mt-1 text-(--km-text-muted) shrink-0"
                          aria-hidden="true"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg border border-(--km-border) bg-(--km-surface-muted)/50 p-2 text-center">
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-(--km-text-muted)">
                            Today
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-xs font-bold text-(--km-text)">
                            {formatTrainingHours(item.todayMinutes)}
                          </p>
                        </div>
                        <div className="border-x border-(--km-border)">
                          <p className="text-[10px] uppercase tracking-wide text-(--km-text-muted)">
                            Week
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-xs font-bold text-(--km-primary)">
                            {formatTrainingHours(item.weekMinutes)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-(--km-text-muted)">
                            Month
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            {formatTrainingHours(item.monthMinutes)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-(--km-text-muted)">
                        <span>
                          P:{item.presentCount} · L:{item.lateCount} · A:{item.absentCount} · E:{item.excusedCount}
                        </span>
                        <span className="truncate">
                          {formatManilaDateTime(item.lastScannedAt)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-(--km-border) bg-(--km-surface-muted) text-[11px] uppercase tracking-wide text-(--km-text-muted) font-semibold">
                      <th className="px-4 py-3">Student</th>
                      <th className="px-3 py-3">Program / Cohort</th>
                      <th className="px-3 py-3">Today</th>
                      <th className="px-3 py-3">This Week</th>
                      <th className="px-3 py-3">Monthly</th>
                      <th className="px-3 py-3 text-center">P / L / A / E</th>
                      <th className="px-4 py-3">Last Scanned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--km-border)">
                    {filteredSummaries.map((item) => {
                      const prog = PROGRAM_MAP[item.student.program_code];
                      return (
                        <tr
                          key={item.student.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setDrawerStudent(item.student)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDrawerStudent(item.student);
                            }
                          }}
                          className="group hover:bg-(--km-surface-muted)/60 cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-(--km-text) group-hover:text-(--km-primary) transition-colors">
                              {item.student.full_name}
                            </p>
                            <p className="font-mono-tabular text-[11px] text-(--km-text-muted)">
                              {item.student.student_code}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              title={prog?.name}
                              className="inline-block rounded border border-(--km-border-strong) bg-(--km-surface-muted) px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-(--km-text) mr-1.5"
                            >
                              {item.student.program_code}
                            </span>
                            <span className="text-(--km-text-muted)">
                              {item.student.year_level} · {item.student.batch_section}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono-tabular font-semibold text-(--km-text)">
                            {formatTrainingHours(item.todayMinutes)}
                          </td>
                          <td className="px-3 py-3 font-mono-tabular font-semibold text-(--km-primary)">
                            {formatTrainingHours(item.weekMinutes)}
                          </td>
                          <td className="px-3 py-3 font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatTrainingHours(item.monthMinutes)}
                          </td>
                          <td className="px-3 py-3 text-center font-mono-tabular text-[11px] text-(--km-text-muted)">
                            {item.presentCount} / {item.lateCount} / {item.absentCount} /{' '}
                            {item.excusedCount}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-(--km-text-muted) whitespace-nowrap">
                            <div className="flex items-center justify-between gap-2">
                              <span>{formatManilaDateTime(item.lastScannedAt)}</span>
                              <ChevronRight
                                className="h-4 w-4 text-(--km-text-muted) group-hover:text-(--km-primary) transition-colors shrink-0"
                                aria-hidden="true"
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-(--km-border) bg-(--km-surface) overflow-hidden">
          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-(--km-text-muted)">
              <Clock className="mx-auto h-6 w-6 text-(--km-text-muted) mb-2" />
              No records for {rangeLabel}
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-(--km-border)">
                {filteredLogs.map((rec) => {
                  const st = studentMap.get(rec.student_id);
                  const sess = sessionMap.get(rec.session_id);
                  if (!st || !sess) return null;
                  const statusPillClass =
                    rec.status === 'Present'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : rec.status === 'Late'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : rec.status === 'Excused'
                      ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                      : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';

                  return (
                    <div key={rec.id} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-(--km-text) truncate">
                            {st.full_name}
                          </p>
                          <p className="font-mono-tabular text-[11px] text-(--km-text-muted)">
                            {st.student_code} · {sess.program_code} ({sess.year_level})
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${statusPillClass}`}
                        >
                          {rec.status}
                        </span>
                      </div>

                      <p className="text-xs font-medium text-(--km-text) leading-snug">
                        {sess.subject_title}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono-tabular text-(--km-text-muted)">
                        <span>
                          {sess.session_date} · {rec.scan_method.replace('_', ' ').toUpperCase()}
                        </span>
                        <span className="font-semibold text-(--km-text)">
                          {formatTrainingHours(rec.training_minutes)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-(--km-text-muted)">
                        <span className="font-mono-tabular">
                          {formatManilaDateTime(rec.scanned_at)}
                        </span>
                        {rec.remarks && (
                          <span className="truncate max-w-[55%] italic">
                            {rec.remarks}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-(--km-border) bg-(--km-surface-muted) text-[11px] uppercase tracking-wide text-(--km-text-muted) font-semibold">
                      <th className="px-4 py-3">Date &amp; Subject</th>
                      <th className="px-3 py-3">Student</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Method</th>
                      <th className="px-3 py-3">Hours</th>
                      <th className="px-3 py-3">Scanned At</th>
                      <th className="px-4 py-3">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--km-border)">
                    {filteredLogs.map((rec) => {
                      const st = studentMap.get(rec.student_id);
                      const sess = sessionMap.get(rec.session_id);
                      if (!st || !sess) return null;
                      const badgeClass =
                        rec.status === 'Present'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : rec.status === 'Late'
                          ? 'text-amber-700 dark:text-amber-400'
                          : rec.status === 'Excused'
                          ? 'text-sky-700 dark:text-sky-400'
                          : 'text-rose-700 dark:text-rose-400';

                      return (
                        <tr
                          key={rec.id}
                          className="hover:bg-(--km-surface-muted)/60"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-(--km-text)">
                              {sess.subject_title}
                            </p>
                            <p className="text-[11px] text-(--km-text-muted)">
                              {sess.session_date} · {sess.program_code} ({sess.year_level})
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-semibold text-(--km-text)">
                              {st.full_name}
                            </p>
                            <p className="font-mono-tabular text-[11px] text-(--km-text-muted)">
                              {st.student_code}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass}`}>
                              {rec.status}
                            </span>
                          </td>
                          <td className="px-3 py-3 uppercase font-mono text-[10px] text-(--km-text-muted)">
                            {rec.scan_method.replace('_', ' ')}
                          </td>
                          <td className="px-3 py-3 font-mono-tabular font-semibold text-(--km-text)">
                            {formatTrainingHours(rec.training_minutes)}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap font-mono-tabular text-(--km-text-muted)">
                            {formatManilaDateTime(rec.scanned_at)}
                          </td>
                          <td className="px-4 py-3 text-(--km-text-muted) max-w-xs truncate">
                            {rec.remarks || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {drawerStudent && (
        <StudentTodayDrawer
          student={drawerStudent}
          dateYmd={range === 'date' ? selectedDate : bounds.today}
          onClose={() => setDrawerStudent(null)}
          onOpenSemester={(st) => {
            setDrawerStudent(null);
            setSemesterModalStudentId(st.id);
          }}
        />
      )}

      {semesterModalStudentId !== null && (
        <SemesterAttendanceModal
          students={students}
          initialStudentId={semesterModalStudentId}
          programFilter={programFilter}
          onClose={() => setSemesterModalStudentId(null)}
        />
      )}
    </div>
  );
}
