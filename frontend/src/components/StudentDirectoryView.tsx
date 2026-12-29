import { useMemo, useState } from 'react';
import {
  CreditCard,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  QrCode,
  Search,
  Trash2,
  User,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { DIPLOMA_PROGRAMS, PROGRAM_MAP, YEAR_LEVELS } from '../constants/programs';
import type { StudentPayload } from '../services/dataService';
import type { ProgramCode, Student, StudentStatus, YearLevel } from '../types';
import { exportStudentsToXlsx } from '../utils/export';
import { downloadBrandedQrPng } from '../utils/qr';
import { Cr80PassModal } from './Cr80PassModal';
import { ModalDialog } from './ModalDialog';
import { StudentFormModal } from './StudentFormModal';

interface StudentDirectoryViewProps {
  students: Student[];
  batches: string[];
  isAdmin: boolean;
  onSaveStudent: (payload: StudentPayload, existingId?: string) => Promise<void>;
  onToggleStatus: (student: Student) => Promise<void>;
  onReissueToken: (student: Student) => Promise<Student>;
  onDeleteStudent: (student: Student) => Promise<void>;
}

export function StudentDirectoryView({
  students,
  batches,
  isAdmin,
  onSaveStudent,
  onToggleStatus,
  onReissueToken,
  onDeleteStudent,
}: StudentDirectoryViewProps) {
  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState<ProgramCode | 'ALL'>('ALL');
  const [yearFilter, setYearFilter] = useState<YearLevel | 'ALL'>('ALL');
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StudentStatus | 'ALL'>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [passStudent, setPassStudent] = useState<Student | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (programFilter !== 'ALL' && s.program_code !== programFilter) return false;
      if (yearFilter !== 'ALL' && s.year_level !== yearFilter) return false;
      if (batchFilter !== 'ALL' && s.batch_section !== batchFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (q) {
        const match =
          s.full_name.toLowerCase().includes(q) ||
          s.student_code.toLowerCase().includes(q) ||
          s.qr_token.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [students, search, programFilter, yearFilter, batchFilter, statusFilter]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      programFilter !== 'ALL' ||
      yearFilter !== 'ALL' ||
      batchFilter !== 'ALL' ||
      statusFilter !== 'ALL'
  );

  const clearAllFilters = () => {
    setSearch('');
    setProgramFilter('ALL');
    setYearFilter('ALL');
    setBatchFilter('ALL');
    setStatusFilter('ALL');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteStudent(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-lg font-bold tracking-tight text-(--km-text)">
            Students
          </h2>
          <span className="font-mono-tabular text-xs text-(--km-text-muted)">
            {filtered.length}/{students.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exporting || filtered.length === 0}
            onClick={() => {
              setExporting(true);
              void exportStudentsToXlsx(filtered).finally(() => setExporting(false));
            }}
            className="inline-flex min-h-11 sm:min-h-0 sm:h-9 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-3.5 text-xs font-semibold text-(--km-text) hover:bg-(--km-surface-muted) disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>{exporting ? 'Exporting…' : 'Export (.xlsx)'}</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingStudent(null);
                setFormOpen(true);
              }}
              className="inline-flex min-h-11 sm:min-h-0 sm:h-9 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg bg-(--km-primary) hover:bg-(--km-primary-hover) px-3.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Student</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 sm:gap-2.5">
        <div className="relative col-span-2 lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-(--km-text-muted)" />
          <input
            type="text"
            aria-label="Search students by name, code, or token"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ID, or token…"
            className="w-full rounded-lg border border-(--km-border-strong) bg-(--km-surface) pl-9 pr-8 py-2 text-base sm:text-xs text-(--km-text) placeholder-slate-500 dark:placeholder-slate-400 focus:border-(--km-primary)"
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
          aria-label="Filter by Diploma Program"
          value={programFilter}
          onChange={(e) => setProgramFilter(e.target.value as ProgramCode | 'ALL')}
          className="rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-2.5 py-2 text-base sm:text-xs text-(--km-text) focus:border-(--km-primary)"
        >
          <option value="ALL">All Programs</option>
          {DIPLOMA_PROGRAMS.map((p) => (
            <option key={p.code} value={p.code}>
              {p.code} — {p.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Year Level"
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value as YearLevel | 'ALL')}
          className="rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-2.5 py-2 text-base sm:text-xs text-(--km-text) focus:border-(--km-primary)"
        >
          <option value="ALL">All Years</option>
          {YEAR_LEVELS.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Batch or Section"
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          className="rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-2.5 py-2 text-base sm:text-xs text-(--km-text) focus:border-(--km-primary)"
        >
          <option value="ALL">All Sections</option>
          {batches.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Enrollment Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StudentStatus | 'ALL')}
          className="rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-2.5 py-2 text-base sm:text-xs text-(--km-text) focus:border-(--km-primary)"
        >
          <option value="ALL">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {hasActiveFilters && (
        <div className="flex items-center justify-between gap-2 text-xs text-(--km-text-muted)">
          <span>
            Showing <strong className="font-mono-tabular text-(--km-text)">{filtered.length}</strong> of{' '}
            <strong className="font-mono-tabular text-(--km-text)">{students.length}</strong> students
          </span>
          <button
            type="button"
            onClick={clearAllFilters}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-(--km-primary) hover:bg-orange-50 dark:hover:bg-orange-950/40 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>Clear filters</span>
          </button>
        </div>
      )}

      {/* Registrar Table */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-(--km-border-strong) bg-(--km-surface) p-8 text-center space-y-2">
          <div className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-xl bg-(--km-surface-muted) text-(--km-text-muted)">
            <QrCode className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-(--km-text)">
            {hasActiveFilters ? 'No students match your filters' : 'No students enrolled yet'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-(--km-border-strong) bg-(--km-surface) hover:bg-(--km-surface-muted) px-3.5 py-1.5 text-xs font-semibold text-(--km-text) cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-(--km-border) bg-(--km-surface) overflow-hidden">
          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-(--km-border)">
            {filtered.map((student) => {
              const prog = PROGRAM_MAP[student.program_code];
              return (
                <div key={student.id} className="p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-10 w-10 rounded-full border border-(--km-border) bg-(--km-surface-muted) overflow-hidden shrink-0 flex items-center justify-center">
                        {student.photo_url ? (
                          <img
                            src={student.photo_url}
                            alt={student.full_name}
                            width={40}
                            height={40}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <User className="h-4 w-4 text-(--km-text-muted)" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-(--km-text) truncate">
                          {student.full_name}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="font-mono-tabular text-xs font-semibold text-(--km-primary)">
                            {student.student_code}
                          </span>
                          <span
                            title={prog?.name}
                            className="rounded border border-(--km-border-strong) bg-(--km-surface-muted) px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-(--km-text)"
                          >
                            {student.program_code}
                          </span>
                          {student.nfc_uid && (
                            <span className="rounded border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-sky-700 dark:text-sky-300">
                              NFC
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-(--km-text-muted) mt-0.5">
                          {student.year_level} · {student.batch_section}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        student.status === 'Active'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {student.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPassStudent(student)}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-2.5 text-xs font-semibold text-(--km-text) hover:bg-(--km-surface-muted) cursor-pointer"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-(--km-primary)" />
                      <span>CR80 Pass</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadBrandedQrPng(student)}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-(--km-border-strong) bg-(--km-surface) px-2.5 text-xs font-semibold text-(--km-text) hover:bg-(--km-surface-muted) cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>QR PNG</span>
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => void onToggleStatus(student)}
                          aria-label={
                            student.status === 'Active'
                              ? `Mark ${student.full_name} inactive`
                              : `Mark ${student.full_name} active`
                          }
                          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-(--km-border-strong) text-(--km-text-muted) hover:bg-(--km-surface-muted) cursor-pointer"
                        >
                          {student.status === 'Active' ? (
                            <UserX className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                          ) : (
                            <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStudent(student);
                            setFormOpen(true);
                          }}
                          aria-label={`Edit ${student.full_name}`}
                          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-(--km-border-strong) text-(--km-text-muted) hover:bg-(--km-surface-muted) cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(student)}
                          aria-label={`Delete ${student.full_name}`}
                          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-(--km-border) bg-(--km-surface-muted) text-[11px] font-semibold uppercase tracking-wide text-(--km-text-muted)">
                  <th className="px-4 py-2.5">Student</th>
                  <th className="px-3 py-2.5">Student ID</th>
                  <th className="px-3 py-2.5">Program</th>
                  <th className="px-3 py-2.5">Year &amp; Section</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--km-border)">
                {filtered.map((student) => {
                  const prog = PROGRAM_MAP[student.program_code];
                  return (
                    <tr
                      key={student.id}
                      className="hover:bg-(--km-surface-muted)/60 transition-colors"
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5 min-w-45">
                          <div className="h-8 w-8 rounded-full border border-(--km-border) bg-(--km-surface-muted) overflow-hidden shrink-0 flex items-center justify-center">
                            {student.photo_url ? (
                              <img
                                src={student.photo_url}
                                alt={student.full_name}
                                width={32}
                                height={32}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <User className="h-4 w-4 text-(--km-text-muted)" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-(--km-text) truncate">
                              {student.full_name}
                            </p>
                            {student.email && (
                              <p className="text-[11px] text-(--km-text-muted) truncate">
                                {student.email}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="font-mono-tabular font-semibold text-(--km-primary)">
                          {student.student_code}
                        </span>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          title={prog?.name}
                          className="inline-block rounded border border-(--km-border-strong) bg-(--km-surface-muted) px-1.5 py-0.5 font-mono-tabular text-[11px] font-bold text-(--km-text)"
                        >
                          {student.program_code}
                        </span>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap text-(--km-text-muted)">
                        <span className="font-medium text-(--km-text)">
                          {student.year_level}
                        </span>
                        <span className="mx-1.5 text-(--km-border-strong)">·</span>
                        <span>{student.batch_section}</span>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            student.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {student.status}
                        </span>
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setPassStudent(student)}
                            aria-label={`View or print CR80 ID pass for ${student.full_name}`}
                            title="View / Print CR80 ID Pass"
                            className="inline-flex min-h-11 sm:min-h-0 sm:h-8 items-center gap-1 rounded-md border border-(--km-border-strong) bg-(--km-surface) px-2 text-[11px] font-semibold text-(--km-text) hover:bg-(--km-surface-muted) cursor-pointer"
                          >
                            <CreditCard className="h-3.5 w-3.5 text-(--km-primary)" />
                            <span className="hidden sm:inline">CR80 Pass</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void downloadBrandedQrPng(student)}
                            aria-label={`Download QR PNG for ${student.full_name}`}
                            title="Download 1000x1000 QR PNG"
                            className="inline-flex min-h-11 sm:min-h-0 sm:h-8 items-center gap-1 rounded-md border border-(--km-border-strong) bg-(--km-surface) px-2 text-[11px] font-semibold text-(--km-text) hover:bg-(--km-surface-muted) cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="hidden md:inline">QR PNG</span>
                          </button>

                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => void onToggleStatus(student)}
                                aria-label={
                                  student.status === 'Active'
                                    ? `Mark ${student.full_name} inactive`
                                    : `Mark ${student.full_name} active`
                                }
                                title={student.status === 'Active' ? 'Mark Inactive' : 'Mark Active'}
                                className="inline-flex min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 items-center justify-center rounded-md text-(--km-text-muted) hover:bg-(--km-surface-muted) cursor-pointer"
                              >
                                {student.status === 'Active' ? (
                                  <UserX className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                                ) : (
                                  <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStudent(student);
                                  setFormOpen(true);
                                }}
                                aria-label={`Edit ${student.full_name}`}
                                title="Edit Student"
                                className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-md text-(--km-text-muted) hover:bg-(--km-surface-muted) hover:text-(--km-primary) cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(student)}
                                aria-label={`Delete ${student.full_name}`}
                                title="Delete Student"
                                className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-md text-(--km-text-muted) hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {formOpen && (
        <StudentFormModal
          initialStudent={editingStudent}
          batches={batches}
          onSave={onSaveStudent}
          onClose={() => {
            setFormOpen(false);
            setEditingStudent(null);
          }}
        />
      )}

      {passStudent && (
        <Cr80PassModal
          student={students.find((s) => s.id === passStudent.id) ?? passStudent}
          canReissue={isAdmin}
          onReissueToken={async (st) => {
            const updated = await onReissueToken(st);
            setPassStudent(updated);
          }}
          onClose={() => setPassStudent(null)}
        />
      )}

      {deleteTarget && (
        <ModalDialog
          ariaLabel="Confirm Cascading Student Deletion"
          onClose={() => setDeleteTarget(null)}
          disabled={deleting}
          className="p-5"
        >
            <h3 className="text-base font-bold text-(--km-text)">
              Delete Student &amp; Attendance History?
            </h3>
            <p className="mt-2 text-xs text-(--km-text-muted) leading-relaxed">
              You are about to permanently delete{' '}
              <span className="font-bold text-(--km-text)">
                {deleteTarget.full_name} ({deleteTarget.student_code})
              </span>
              . This will cascade and remove all attendance records linked to this student.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-(--km-border-strong) px-3.5 py-2 text-xs font-semibold text-(--km-text) hover:bg-(--km-surface-muted) cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {deleting ? 'Deleting…' : 'Delete Permanently'}
              </button>
            </div>
        </ModalDialog>
      )}
    </div>
  );
}
