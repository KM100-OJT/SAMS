import { CheckCircle2, Clock, Radio, Users } from 'lucide-react';
import type { DashboardKPIs } from '../types';

interface KpiBarProps {
  kpis: DashboardKPIs;
}

export function KpiBar({ kpis }: KpiBarProps) {
  const hasLiveSessions = kpis.openSessionsToday > 0;

  return (
    <section aria-label="Attendance KPIs" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {/* Enrolled Students */}
      <div className="rounded-xl border border-(--km-border) bg-(--km-surface) p-3.5 sm:p-4 shadow-2xs hover:border-(--km-border-strong) transition-colors">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] sm:text-xs font-medium text-(--km-text-muted) truncate">
            Enrolled Students
          </p>
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-(--km-surface-muted) text-(--km-text-muted)">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight font-mono-tabular text-(--km-text)">
          {kpis.totalStudents}
        </p>
        <p className="mt-1 text-[11px] text-(--km-text-muted) tabular-nums truncate">
          <span className="font-semibold text-(--km-text)">{kpis.activeStudents}</span> active
        </p>
      </div>

      {/* In Class Now */}
      <div className="rounded-xl border border-(--km-border) bg-(--km-surface) p-3.5 sm:p-4 shadow-2xs hover:border-(--km-border-strong) transition-colors">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] sm:text-xs font-medium text-(--km-text-muted) truncate">
            In Class Now
          </p>
          <span
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              hasLiveSessions
                ? 'bg-orange-50 text-(--km-primary) dark:bg-orange-950/50 dark:text-orange-400'
                : 'bg-(--km-surface-muted) text-(--km-text-muted)'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight font-mono-tabular text-(--km-text)">
          {kpis.currentlyOnSite}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-[11px] text-(--km-text-muted) tabular-nums truncate">
          {hasLiveSessions && (
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
          )}
          <span>
            {kpis.openSessionsToday} open{' '}
            {kpis.openSessionsToday === 1 ? 'session' : 'sessions'}
          </span>
        </p>
      </div>

      {/* Present */}
      <div className="rounded-xl border border-(--km-border) bg-(--km-surface) p-3.5 sm:p-4 shadow-2xs hover:border-(--km-border-strong) transition-colors">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] sm:text-xs font-medium text-(--km-text-muted) truncate">
            Present Today
          </p>
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight font-mono-tabular text-emerald-700 dark:text-emerald-400">
          {kpis.presentToday}
        </p>
        <p className="mt-1 text-[11px] text-(--km-text-muted) truncate">On time check-ins</p>
      </div>

      {/* Late / Absent */}
      <div className="rounded-xl border border-(--km-border) bg-(--km-surface) p-3.5 sm:p-4 shadow-2xs hover:border-(--km-border-strong) transition-colors">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] sm:text-xs font-medium text-(--km-text-muted) truncate">
            Late / Absent
          </p>
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight font-mono-tabular">
          <span className="text-amber-700 dark:text-amber-400">{kpis.lateToday}</span>
          <span className="mx-1 text-base font-normal text-(--km-text-muted)">/</span>
          <span className="text-rose-700 dark:text-rose-400">{kpis.absentToday}</span>
        </p>
        <p className="mt-1 text-[11px] text-(--km-text-muted) tabular-nums truncate">
          {kpis.excusedToday} excused
        </p>
      </div>
    </section>
  );
}

/**
 * Compact single-line status strip for non-Dashboard views.
 */
export function LiveStatusStrip({ kpis }: KpiBarProps) {
  return (
    <div
      aria-label="Live Status"
      className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-(--km-border) bg-(--km-surface) shadow-2xs overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-(--km-border) text-xs"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-r lg:border-r-0 border-(--km-border)">
        <span className="text-[11px] font-medium text-(--km-text-muted)">Enrolled</span>
        <span className="font-mono-tabular text-xs font-bold text-(--km-text)">
          {kpis.activeStudents}
          <span className="font-normal text-(--km-text-muted)">/{kpis.totalStudents}</span>
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <span className="text-[11px] font-medium text-(--km-text-muted)">In Class</span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono-tabular text-xs font-bold text-(--km-text)">
            {kpis.currentlyOnSite}
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-(--km-surface-muted) px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-(--km-text-muted)">
            {kpis.openSessionsToday > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            )}
            {kpis.openSessionsToday} open
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-r lg:border-r-0 border-(--km-border)">
        <span className="text-[11px] font-medium text-(--km-text-muted)">Present</span>
        <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400">
          {kpis.presentToday}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <span className="text-[11px] font-medium text-(--km-text-muted)">Late / Absent</span>
        <div className="flex items-center gap-1 font-mono-tabular text-xs font-bold">
          <span className="text-amber-700 dark:text-amber-400">{kpis.lateToday}</span>
          <span className="text-(--km-text-muted) font-normal">/</span>
          <span className="text-rose-700 dark:text-rose-400">{kpis.absentToday}</span>
        </div>
      </div>
    </div>
  );
}
