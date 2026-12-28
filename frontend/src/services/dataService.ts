import { DEFAULT_BATCH_SECTIONS, DEFAULT_SESSION_DURATION_MINUTES } from '../constants/programs';
import type {
  ApprovalStatus,
  AttendanceStatus,
  ClassSession,
  ProgramCode,
  ScanMethod,
  SessionAttendance,
  Student,
  StudentStatus,
  UserProfile,
  YearLevel,
} from '../types';
import { computeSessionDurationMinutes } from '../utils/time';
import { supabase } from './supabaseClient';

export interface AppDataBundle {
  students: Student[];
  sessions: ClassSession[];
  attendance: SessionAttendance[];
  batches: string[];
  profiles: UserProfile[];
}

export interface InstructorRequestPayload {
  fullName: string;
  email: string;
  password: string;
  assignedCourses: ProgramCode[];
}

export interface InstructorRequestResult {
  profile: UserProfile | null;
  requiresEmailConfirmation: boolean;
}

export interface AdminAccountPayload {
  fullName: string;
  email: string;
  password: string;
}

export interface AdminCreationResult {
  profile: UserProfile | null;
  requiresEmailConfirmation: boolean;
}

export interface StudentPayload {
  full_name: string;
  program_code: ProgramCode;
  year_level: YearLevel;
  batch_section: string;
  status: StudentStatus;
  nfc_uid?: string | null;
  photo_url?: string | null;
  email?: string | null;
  contact_number?: string | null;
}

export interface SessionPayload {
  session_date: string;
  schedule_days?: string[];
  program_code: ProgramCode;
  year_level: YearLevel;
  batch_section: string;
  subject_title: string;
  start_time?: string | null;
  end_time?: string | null;
  grace_minutes: number;
  duration_minutes?: number;
  instructor_id?: string | null;
  instructor_name: string;
}

const VALID_DAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

function normalizeProfile(
  raw: Partial<UserProfile>,
  assignedCourses?: ProgramCode[]
): UserProfile {
  const role = raw.role === 'admin' ? 'admin' : 'instructor';
  const approval: ApprovalStatus =
    raw.approval_status === 'approved' || raw.approval_status === 'rejected'
      ? raw.approval_status
      : role === 'admin'
      ? 'approved'
      : 'pending';
  return {
    id: raw.id ?? '',
    email: raw.email ?? '',
    full_name: raw.full_name ?? 'Staff User',
    role,
    approval_status: approval,
    is_active: raw.is_active !== false,
    assigned_courses: Array.isArray(assignedCourses)
      ? assignedCourses
      : Array.isArray(raw.assigned_courses)
      ? raw.assigned_courses
      : [],
    department: raw.department,
    photo_url: raw.photo_url ?? null,
    created_at: raw.created_at,
  };
}

function normalizeSession(raw: Record<string, unknown>): ClassSession {
  const days = Array.isArray(raw.schedule_days)
    ? (raw.schedule_days as string[])
    : typeof raw.schedule_days === 'string' && raw.schedule_days.trim() !== ''
    ? raw.schedule_days.split(',').map((d) => d.trim()).filter(Boolean)
    : [];
  return {
    id: String(raw.id),
    session_date: String(raw.session_date),
    schedule_days: days,
    program_code: raw.program_code as ProgramCode,
    year_level: raw.year_level as YearLevel,
    batch_section: String(raw.batch_section),
    subject_title: String(raw.subject_title),
    start_time: (raw.start_time as string | null) ?? null,
    end_time: (raw.end_time as string | null) ?? null,
    grace_minutes: Number(raw.grace_minutes ?? 15),
    duration_minutes: Number(raw.duration_minutes ?? DEFAULT_SESSION_DURATION_MINUTES),
    instructor_id: (raw.instructor_id as string | null) ?? null,
    instructor_name: String(raw.instructor_name ?? ''),
    status: raw.status === 'finalized' ? 'finalized' : 'open',
    finalized_at: (raw.finalized_at as string | null) ?? null,
    created_at: String(raw.created_at ?? ''),
    updated_at: String(raw.updated_at ?? ''),
  };
}

function cleanScheduleDays(days?: string[]): string[] {
  if (!Array.isArray(days)) return [];
  const out: string[] = [];
  for (const raw of days) {
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    const normalized =
      trimmed.slice(0, 1).toUpperCase() + trimmed.slice(1, 3).toLowerCase();
    if (VALID_DAYS.has(normalized) && !out.includes(normalized)) {
      out.push(normalized);
    }
  }
  return out;
}

function generateQrToken(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `KM100QR-${hex}`;
}

async function invokeEdgeFunction<T>(
  functionName: string,
  body: Record<string, unknown>
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(functionName, {
    body,
  });

  if (error) {
    let message = error.message || `Request to ${functionName} failed.`;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const parsed = (await ctx.json()) as { error?: string; message?: string };
        if (parsed?.error) message = parsed.error;
        else if (parsed?.message) message = parsed.message;
      } catch {
        // Keep default message if body is not JSON
      }
    }
    throw new Error(message);
  }

  return data as T;
}

async function loadProfileById(userId: string): Promise<UserProfile | null> {
  const [{ data: profileRow, error: profErr }, { data: courseRows }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('instructor_courses').select('program_code').eq('user_id', userId),
  ]);

  if (profErr || !profileRow) {
    return null;
  }

  const courses = (courseRows ?? []).map((r) => r.program_code as ProgramCode);
  return normalizeProfile(profileRow as Partial<UserProfile>, courses);
}

// ---------------------------------------------------------------------------
// AUTHENTICATION
// ---------------------------------------------------------------------------

export async function getCurrentUserProfile(): Promise<UserProfile | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) {
    return null;
  }
  return loadProfileById(session.user.id);
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error || !data.user) {
    throw new Error(error?.message || 'Invalid email or password.');
  }

  const profile = await loadProfileById(data.user.id);
  if (!profile) {
    await supabase.auth.signOut();
    throw new Error('Staff profile not found. Please contact an Administrator.');
  }

  return profile;
}

export async function requestInstructorAccount(
  payload: InstructorRequestPayload
): Promise<InstructorRequestResult> {
  const fullName = payload.fullName.trim();
  const cleanEmail = payload.email.trim().toLowerCase();
  const password = payload.password;
  const assignedCourses = payload.assignedCourses;

  if (!fullName) throw new Error('Full name is required.');
  if (!cleanEmail) throw new Error('Email address is required.');
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');
  if (assignedCourses.length === 0) {
    throw new Error('Select at least one assigned diploma program.');
  }

  const res = await invokeEdgeFunction<{
    profile: UserProfile;
    requiresEmailConfirmation: boolean;
  }>('public-auth', {
    action: 'register-instructor',
    fullName,
    email: cleanEmail,
    password,
    assignedCourses,
  });

  await supabase.auth.signInWithPassword({ email: cleanEmail, password });

  return {
    profile: res.profile ? normalizeProfile(res.profile) : null,
    requiresEmailConfirmation: Boolean(res.requiresEmailConfirmation),
  };
}

export async function signOutUser(): Promise<void> {
  await supabase.auth.signOut();
}

export async function checkHasApprovedAdmin(): Promise<boolean> {
  try {
    const res = await invokeEdgeFunction<{
      hasAdmin?: boolean;
      hasApprovedAdmin?: boolean;
    }>('public-auth', { action: 'bootstrap-status' });
    return Boolean(res.hasApprovedAdmin ?? res.hasAdmin);
  } catch {
    return true;
  }
}

export async function createInitialAdminAccount(
  payload: AdminAccountPayload
): Promise<AdminCreationResult> {
  const fullName = payload.fullName.trim();
  const cleanEmail = payload.email.trim().toLowerCase();
  const password = payload.password;

  if (!fullName) throw new Error('Full name is required.');
  if (!cleanEmail) throw new Error('Email address is required.');
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');

  const res = await invokeEdgeFunction<{
    profile: UserProfile;
    requiresEmailConfirmation: boolean;
  }>('public-auth', {
    action: 'bootstrap-admin',
    fullName,
    email: cleanEmail,
    password,
  });

  await supabase.auth.signInWithPassword({ email: cleanEmail, password });

  return {
    profile: res.profile ? normalizeProfile(res.profile) : null,
    requiresEmailConfirmation: Boolean(res.requiresEmailConfirmation),
  };
}

export async function createAdminAccountByAdmin(
  payload: AdminAccountPayload,
  actor: UserProfile
): Promise<AdminCreationResult> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can create Admin accounts.');
  }

  const fullName = payload.fullName.trim();
  const cleanEmail = payload.email.trim().toLowerCase();
  const password = payload.password;

  if (!fullName) throw new Error('Full name is required.');
  if (!cleanEmail) throw new Error('Email address is required.');
  if (password.length < 6) {
    throw new Error('Temporary password must be at least 6 characters.');
  }

  const res = await invokeEdgeFunction<{
    profile: UserProfile;
    requiresEmailConfirmation: boolean;
  }>('admin-staff', {
    action: 'create-admin',
    fullName,
    email: cleanEmail,
    password,
  });

  return {
    profile: normalizeProfile(res.profile),
    requiresEmailConfirmation: Boolean(res.requiresEmailConfirmation),
  };
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Please enter your email address.');
  }
  const redirectTo =
    typeof window !== 'undefined' ? window.location.origin : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    ...(redirectTo ? { redirectTo } : {}),
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function completePasswordReset(
  _token: string,
  newPassword: string
): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateOwnProfile(payload: {
  fullName?: string;
  photoUrl?: string | null;
}): Promise<UserProfile> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('You must be signed in to update your profile.');

  const updates: Record<string, unknown> = {};
  if (payload.fullName !== undefined) {
    const clean = payload.fullName.trim();
    if (!clean) throw new Error('Full name is required.');
    updates.full_name = clean;
  }
  if (payload.photoUrl !== undefined) {
    updates.photo_url = payload.photoUrl;
  }

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id);
    if (error) throw new Error(error.message);
  }

  const updated = await loadProfileById(user.id);
  if (!updated) throw new Error('Failed to reload updated profile.');
  return updated;
}

export async function updateUserPassword(
  newPassword: string,
  _demoEmail?: string | null,
  currentPassword?: string
): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  if (currentPassword !== undefined) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) {
      throw new Error('You must be signed in to change your password.');
    }
    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (verifyErr) {
      throw new Error('Current password is incorrect.');
    }
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(error.message);
  }
}

// ---------------------------------------------------------------------------
// DATA FETCHING & SUPABASE REALTIME UPDATES
// ---------------------------------------------------------------------------

export async function autoFinalizeExpiredSessions(): Promise<number> {
  try {
    const { data, error } = await supabase.rpc('auto_finalize_expired_sessions');
    if (error) return 0;
    return typeof data === 'number' ? data : 0;
  } catch {
    return 0;
  }
}

export async function fetchAppData(actor?: UserProfile | null): Promise<AppDataBundle> {
  const currentActor = actor ?? (await getCurrentUserProfile());
  if (!currentActor) {
    return {
      students: [],
      sessions: [],
      attendance: [],
      batches: [...DEFAULT_BATCH_SECTIONS],
      profiles: [],
    };
  }

  await autoFinalizeExpiredSessions();

  const isAdmin = currentActor.role === 'admin';

  const [studentsRes, sessionsRes, attendanceRes, batchesRes, profilesRes, coursesRes] =
    await Promise.all([
      supabase.from('students').select('*').order('student_code', { ascending: true }),
      supabase
        .from('class_sessions')
        .select('*')
        .order('session_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('session_attendance')
        .select('*')
        .order('updated_at', { ascending: false }),
      supabase.from('batches').select('name').order('name', { ascending: true }),
      isAdmin
        ? supabase.from('profiles').select('*').order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      isAdmin
        ? supabase.from('instructor_courses').select('user_id, program_code')
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (studentsRes.error) throw new Error(studentsRes.error.message);
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (attendanceRes.error) throw new Error(attendanceRes.error.message);
  if (batchesRes.error) throw new Error(batchesRes.error.message);
  if (profilesRes.error) throw new Error(profilesRes.error.message);
  if (coursesRes.error) throw new Error(coursesRes.error.message);

  const students = (studentsRes.data ?? []) as Student[];
  const sessions = (sessionsRes.data ?? []).map((r) =>
    normalizeSession(r as Record<string, unknown>)
  );
  const attendance = (attendanceRes.data ?? []) as SessionAttendance[];

  const courseMap = new Map<string, ProgramCode[]>();
  for (const row of (coursesRes.data ?? []) as Array<{
    user_id: string;
    program_code: ProgramCode;
  }>) {
    const list = courseMap.get(row.user_id) ?? [];
    list.push(row.program_code);
    courseMap.set(row.user_id, list);
  }

  const profiles = (profilesRes.data ?? []).map((row) =>
    normalizeProfile(
      row as Partial<UserProfile>,
      courseMap.get(String((row as { id: string }).id)) ?? []
    )
  );

  const batchSet = new Set<string>(
    (batchesRes.data ?? []).map((b) => String((b as { name: string }).name))
  );
  for (const s of students) batchSet.add(s.batch_section);
  for (const sess of sessions) batchSet.add(sess.batch_section);
  const batches =
    batchSet.size > 0 ? Array.from(batchSet).sort() : [...DEFAULT_BATCH_SECTIONS];

  return {
    students,
    sessions,
    attendance,
    batches,
    profiles,
  };
}

export async function updateInstructorProfile(
  params: {
    targetId: string;
    approval_status?: ApprovalStatus;
    assigned_courses?: ProgramCode[];
    is_active?: boolean;
  },
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can review instructor requests.');
  }
  if (params.targetId === actor.id && params.is_active === false) {
    throw new Error('You cannot deactivate your own currently signed-in account.');
  }

  const updates: Record<string, unknown> = {};
  if (params.approval_status !== undefined) {
    updates.approval_status = params.approval_status;
  }
  if (params.is_active !== undefined) {
    updates.is_active = params.is_active;
  }

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', params.targetId);
    if (error) throw new Error(error.message);
  }

  if (params.assigned_courses !== undefined) {
    const { error: delErr } = await supabase
      .from('instructor_courses')
      .delete()
      .eq('user_id', params.targetId);
    if (delErr) throw new Error(delErr.message);

    const uniqueCourses = Array.from(new Set(params.assigned_courses));
    if (uniqueCourses.length > 0) {
      const { error: insErr } = await supabase.from('instructor_courses').insert(
        uniqueCourses.map((program_code) => ({
          user_id: params.targetId,
          program_code,
        }))
      );
      if (insErr) throw new Error(insErr.message);
    }
  }
}

export async function deleteInstructorAccount(
  targetId: string,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can delete instructor accounts.');
  }
  if (targetId === actor.id) {
    throw new Error('You cannot delete your own currently signed-in account.');
  }
  await invokeEdgeFunction<{ ok: boolean }>('admin-staff', {
    action: 'delete-staff',
    targetId,
  });
}

export async function deleteAdminAccount(
  targetId: string,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only the Primary (first) Admin account can delete Admin accounts.');
  }
  if (targetId === actor.id) {
    throw new Error('You cannot delete your own currently signed-in Admin account.');
  }
  await invokeEdgeFunction<{ ok: boolean }>('admin-staff', {
    action: 'delete-staff',
    targetId,
  });
}

export async function adminResetStaffPassword(
  targetId: string,
  newPassword: string,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can reset staff passwords.');
  }
  if (newPassword.length < 6) {
    throw new Error('Temporary password must be at least 6 characters.');
  }
  await invokeEdgeFunction<{ ok: boolean }>('admin-staff', {
    action: 'reset-password',
    targetId,
    newPassword,
  });
}

export function subscribeToRealtimeUpdates(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onChange();
    }, 250);
  };

  const channel = supabase
    .channel('km100-live-updates')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'students' }, trigger)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'class_sessions' }, trigger)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'session_attendance' },
      trigger
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'batches' }, trigger)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, trigger)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'instructor_courses' },
      trigger
    )
    .subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    void supabase.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// STUDENT MUTATIONS (ADMIN ONLY)
// ---------------------------------------------------------------------------

export async function createStudent(
  payload: StudentPayload,
  actor: UserProfile
): Promise<Student> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can register students.');
  }

  const fullName = payload.full_name.trim();
  const batchSection = payload.batch_section.trim();
  if (!fullName) throw new Error('Student full name is required.');
  if (!batchSection) throw new Error('Batch / Section is required.');

  const nfcUid = payload.nfc_uid?.trim() ? payload.nfc_uid.trim().toUpperCase() : null;
  const email = payload.email?.trim() || null;
  const contact = payload.contact_number?.trim() || null;

  const { data, error } = await supabase
    .from('students')
    .insert({
      full_name: fullName,
      program_code: payload.program_code,
      year_level: payload.year_level,
      batch_section: batchSection,
      status: payload.status,
      nfc_uid: nfcUid,
      photo_url: payload.photo_url ?? null,
      email,
      contact_number: contact,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505' && error.message.includes('nfc_uid')) {
      throw new Error('This NFC Card UID is already assigned to another student.');
    }
    throw new Error(error.message);
  }

  await supabase
    .from('batches')
    .upsert({ name: batchSection }, { onConflict: 'name', ignoreDuplicates: true });
  return data as Student;
}

export async function updateStudent(
  studentId: string,
  updates: Partial<StudentPayload>,
  actor: UserProfile
): Promise<Student> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can edit student profiles.');
  }

  const body: Record<string, unknown> = {};
  if (updates.full_name !== undefined) body.full_name = updates.full_name.trim();
  if (updates.program_code !== undefined) body.program_code = updates.program_code;
  if (updates.year_level !== undefined) body.year_level = updates.year_level;
  if (updates.batch_section !== undefined) body.batch_section = updates.batch_section.trim();
  if (updates.status !== undefined) body.status = updates.status;
  if (updates.photo_url !== undefined) body.photo_url = updates.photo_url;
  if (updates.nfc_uid !== undefined) {
    body.nfc_uid = updates.nfc_uid?.trim() ? updates.nfc_uid.trim().toUpperCase() : null;
  }
  if (updates.email !== undefined) body.email = updates.email?.trim() || null;
  if (updates.contact_number !== undefined) {
    body.contact_number = updates.contact_number?.trim() || null;
  }

  const { data, error } = await supabase
    .from('students')
    .update(body)
    .eq('id', studentId)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505' && error.message.includes('nfc_uid')) {
      throw new Error('This NFC Card UID is already assigned to another student.');
    }
    throw new Error(error.message);
  }

  if (typeof body.batch_section === 'string' && body.batch_section) {
    await supabase
      .from('batches')
      .upsert(
        { name: body.batch_section },
        { onConflict: 'name', ignoreDuplicates: true }
      );
  }

  return data as Student;
}

export async function regenerateStudentQrToken(
  studentId: string,
  actor: UserProfile
): Promise<Student> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can reissue QR tokens.');
  }

  const { data, error } = await supabase
    .from('students')
    .update({ qr_token: generateQrToken() })
    .eq('id', studentId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Student;
}

export async function deleteStudentCascade(
  studentId: string,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can delete students.');
  }
  const { error } = await supabase.from('students').delete().eq('id', studentId);
  if (error) throw new Error(error.message);
}

export async function addBatchSection(
  batchName: string,
  actor: UserProfile
): Promise<string[]> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can manage batches.');
  }
  const clean = batchName.trim();
  if (clean) {
    const { error } = await supabase
      .from('batches')
      .upsert({ name: clean }, { onConflict: 'name', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  const { data, error } = await supabase
    .from('batches')
    .select('name')
    .order('name', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((b) => String(b.name));
}

export async function renameBatchSection(
  oldName: string,
  newName: string,
  actor: UserProfile
): Promise<string[]> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can manage batches.');
  }
  const { error } = await supabase.rpc('rename_batch_section', {
    old_name: oldName.trim(),
    new_name: newName.trim(),
  });
  if (error) throw new Error(error.message);

  const { data, error: listErr } = await supabase
    .from('batches')
    .select('name')
    .order('name', { ascending: true });
  if (listErr) throw new Error(listErr.message);
  return (data ?? []).map((b) => String(b.name));
}

export async function removeBatchSection(
  batchName: string,
  actor: UserProfile
): Promise<string[]> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can manage batches.');
  }
  const clean = batchName.trim();
  if (clean) {
    const { error } = await supabase.from('batches').delete().eq('name', clean);
    if (error) throw new Error(error.message);
  }
  const { data, error } = await supabase
    .from('batches')
    .select('name')
    .order('name', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((b) => String(b.name));
}

// ---------------------------------------------------------------------------
// CLASS SESSION & ROLL CALL MUTATIONS (ADMIN + INSTRUCTOR)
// ---------------------------------------------------------------------------

export async function createClassSession(
  payload: SessionPayload
): Promise<ClassSession> {
  const durationMinutes =
    payload.duration_minutes && payload.duration_minutes > 0
      ? payload.duration_minutes
      : computeSessionDurationMinutes(
          payload.start_time,
          payload.end_time,
          DEFAULT_SESSION_DURATION_MINUTES
        );

  const batchSection = payload.batch_section.trim();
  let instructorId = payload.instructor_id ?? null;
  if (!instructorId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    instructorId = user?.id ?? null;
  }
  const { data, error } = await supabase
    .from('class_sessions')
    .insert({
      session_date: payload.session_date,
      schedule_days: cleanScheduleDays(payload.schedule_days),
      program_code: payload.program_code,
      year_level: payload.year_level,
      batch_section: batchSection,
      subject_title: payload.subject_title.trim(),
      start_time: payload.start_time || null,
      end_time: payload.end_time || null,
      grace_minutes: Math.max(0, Number(payload.grace_minutes ?? 15)),
      duration_minutes: durationMinutes,
      instructor_id: instructorId,
      instructor_name: payload.instructor_name.trim(),
      status: 'open',
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);

  if (batchSection) {
    await supabase
      .from('batches')
      .upsert({ name: batchSection }, { onConflict: 'name', ignoreDuplicates: true });
  }

  return normalizeSession(data as Record<string, unknown>);
}

export async function upsertAttendanceRecord(params: {
  session: ClassSession;
  studentId: string;
  status: AttendanceStatus;
  scanMethod: ScanMethod;
  scannedAt?: string | null;
  remarks?: string;
  recordedBy?: string | null;
}): Promise<SessionAttendance> {
  const { session, studentId, status, scanMethod, scannedAt, remarks = '', recordedBy } =
    params;
  const earnedMinutes =
    status === 'Present' || status === 'Late' ? session.duration_minutes : 0;

  const { data, error } = await supabase
    .from('session_attendance')
    .upsert(
      {
        session_id: session.id,
        student_id: studentId,
        status,
        scan_method: scanMethod,
        scanned_at: scannedAt ?? null,
        remarks,
        training_minutes: earnedMinutes,
        recorded_by: recordedBy ?? null,
      },
      { onConflict: 'session_id,student_id' }
    )
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as SessionAttendance;
}

export async function finalizeOrReopenSession(
  session: ClassSession,
  action: 'finalized' | 'open',
  actor: UserProfile,
  pendingStudentIdsToMarkAbsent: string[] = []
): Promise<void> {
  if (action === 'finalized' && pendingStudentIdsToMarkAbsent.length > 0) {
    const rows = pendingStudentIdsToMarkAbsent.map((studentId) => ({
      session_id: session.id,
      student_id: studentId,
      status: 'Absent' as AttendanceStatus,
      scan_method: 'roll_call' as ScanMethod,
      scanned_at: null,
      remarks: 'Marked absent upon session finalization',
      training_minutes: 0,
      recorded_by: actor.id,
    }));
    const { error: attErr } = await supabase
      .from('session_attendance')
      .upsert(rows, { onConflict: 'session_id,student_id', ignoreDuplicates: true });
    if (attErr) throw new Error(attErr.message);
  }

  const { error } = await supabase
    .from('class_sessions')
    .update({
      status: action,
      finalized_at: action === 'finalized' ? new Date().toISOString() : null,
    })
    .eq('id', session.id);

  if (error) throw new Error(error.message);
}

export async function scanStudentAttendance(params: {
  session_id: string;
  qr_token?: string;
  nfc_uid?: string;
  student_code?: string;
  student_id?: string;
  scan_method?: ScanMethod;
  remarks?: string;
}): Promise<{ duplicate: boolean; attendance: SessionAttendance; student: Student }> {
  const { data: sessionRow, error: sessErr } = await supabase
    .from('class_sessions')
    .select('*')
    .eq('id', params.session_id)
    .maybeSingle();

  if (sessErr) throw new Error(sessErr.message);
  if (!sessionRow) throw new Error('Class session not found.');
  const session = normalizeSession(sessionRow as Record<string, unknown>);
  if (session.status === 'finalized') {
    throw new Error('This class session is finalized. Reopen it to record scans.');
  }

  let student: Student | null = null;
  if (params.nfc_uid?.trim()) {
    const { data } = await supabase
      .from('students')
      .select('*')
      .ilike('nfc_uid', params.nfc_uid.trim())
      .maybeSingle();
    student = (data as Student | null) ?? null;
  } else if (params.qr_token?.trim()) {
    const q = params.qr_token.trim();
    const { data } = await supabase
      .from('students')
      .select('*')
      .or(`qr_token.eq.${q},nfc_uid.ilike.${q}`)
      .maybeSingle();
    student = (data as Student | null) ?? null;
  } else if (params.student_code?.trim()) {
    const c = params.student_code.trim();
    const { data } = await supabase
      .from('students')
      .select('*')
      .or(`student_code.ilike.${c},nfc_uid.ilike.${c}`)
      .maybeSingle();
    student = (data as Student | null) ?? null;
  } else if (params.student_id?.trim()) {
    const { data } = await supabase
      .from('students')
      .select('*')
      .eq('id', params.student_id.trim())
      .maybeSingle();
    student = (data as Student | null) ?? null;
  } else {
    throw new Error('Provide nfc_uid, qr_token, student_code, or student_id.');
  }

  if (!student) throw new Error('Student QR badge or code not recognized.');
  if (student.status !== 'Active') {
    throw new Error('Student is marked Inactive and cannot scan in.');
  }

  const { data: existing } = await supabase
    .from('session_attendance')
    .select('*')
    .eq('session_id', session.id)
    .eq('student_id', student.id)
    .maybeSingle();

  if (
    existing &&
    (existing.status === 'Present' || existing.status === 'Late')
  ) {
    return {
      duplicate: true,
      attendance: existing as SessionAttendance,
      student,
    };
  }

  // Asia/Manila Late detection
  let computedStatus: AttendanceStatus = 'Present';
  if (session.start_time && /^\d{2}:\d{2}/.test(session.start_time)) {
    const [hh, mm] = session.start_time.split(':').map(Number);
    const startUtc = new Date(`${session.session_date}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+08:00`);
    const cutoffMs = startUtc.getTime() + session.grace_minutes * 60_000;
    if (Date.now() > cutoffMs) {
      computedStatus = 'Late';
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const attendance = await upsertAttendanceRecord({
    session,
    studentId: student.id,
    status: computedStatus,
    scanMethod: params.scan_method ?? 'qr',
    scannedAt: new Date().toISOString(),
    remarks: params.remarks ?? '',
    recordedBy: user?.id ?? null,
  });

  return {
    duplicate: false,
    attendance,
    student,
  };
}

export async function updateClassSession(
  sessionId: string,
  payload: {
    subject_title?: string;
    schedule_days?: string[];
    start_time?: string | null;
    end_time?: string | null;
    grace_minutes?: number;
  }
): Promise<ClassSession> {
  const { data: current, error: curErr } = await supabase
    .from('class_sessions')
    .select('*')
    .eq('id', sessionId)
    .single();
  if (curErr || !current) throw new Error(curErr?.message || 'Class session not found.');

  const updates: Record<string, unknown> = {};
  if (payload.subject_title !== undefined) {
    const title = payload.subject_title.trim();
    if (!title) throw new Error('Subject title cannot be empty.');
    updates.subject_title = title;
  }
  if (payload.schedule_days !== undefined) {
    updates.schedule_days = cleanScheduleDays(payload.schedule_days);
  }

  const nextStart =
    payload.start_time !== undefined
      ? payload.start_time || null
      : (current.start_time as string | null);
  const nextEnd =
    payload.end_time !== undefined
      ? payload.end_time || null
      : (current.end_time as string | null);

  if (payload.start_time !== undefined) updates.start_time = nextStart;
  if (payload.end_time !== undefined) {
    updates.end_time = nextEnd;
    updates.auto_absent_processed = false;
  }
  if (payload.start_time !== undefined || payload.end_time !== undefined) {
    updates.duration_minutes = computeSessionDurationMinutes(
      nextStart,
      nextEnd,
      Number(current.duration_minutes ?? DEFAULT_SESSION_DURATION_MINUTES)
    );
  }
  if (payload.grace_minutes !== undefined) {
    updates.grace_minutes = Math.max(0, Number(payload.grace_minutes));
  }

  const { data, error } = await supabase
    .from('class_sessions')
    .update(updates)
    .eq('id', sessionId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return normalizeSession(data as Record<string, unknown>);
}

export async function deleteClassSession(
  sessionId: string,
  _actor: UserProfile
): Promise<void> {
  const { error } = await supabase.from('class_sessions').delete().eq('id', sessionId);
  if (error) throw new Error(error.message);
}

export async function resetDemoDatabase(_actor: UserProfile): Promise<AppDataBundle> {
  throw new Error('Demo reset is disabled when connected to the Supabase backend.');
}

// ---------------------------------------------------------------------------
// DRILL-DOWN QUERIES (TODAY'S SCHEDULE & FULL SEMESTER AGGREGATION)
// ---------------------------------------------------------------------------

export interface StudentTodayClassItem {
  session: ClassSession;
  record: SessionAttendance | null;
}

export async function fetchStudentTodaySchedule(
  student: Student,
  dateYmd: string
): Promise<StudentTodayClassItem[]> {
  await autoFinalizeExpiredSessions();

  const [{ data: attRows, error: attErr }, { data: cohortSessions, error: sessErr }] =
    await Promise.all([
      supabase.from('session_attendance').select('*').eq('student_id', student.id),
      supabase
        .from('class_sessions')
        .select('*')
        .eq('session_date', dateYmd)
        .order('start_time', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true }),
    ]);

  if (attErr) throw new Error(attErr.message);
  if (sessErr) throw new Error(sessErr.message);

  const attBySession = new Map<string, SessionAttendance>();
  for (const row of (attRows ?? []) as SessionAttendance[]) {
    attBySession.set(row.session_id, row);
  }

  const items: StudentTodayClassItem[] = [];
  for (const raw of cohortSessions ?? []) {
    const sess = normalizeSession(raw as Record<string, unknown>);
    const matchesCohort =
      sess.program_code === student.program_code &&
      sess.year_level === student.year_level &&
      sess.batch_section === student.batch_section;
    const record = attBySession.get(sess.id) ?? null;
    if (matchesCohort || record) {
      items.push({ session: sess, record });
    }
  }

  return items;
}

export interface InstructorSubjectItem {
  id: string;
  subject_title: string;
  program_code: ProgramCode;
  year_level: YearLevel;
  batch_section: string;
  session_date: string;
  schedule_days?: string[];
  day_name: string;
  day_short: string;
  start_time?: string | null;
  end_time?: string | null;
  duration_minutes: number;
  status: 'open' | 'finalized';
  enrolled_count: number;
}

function getManilaDayLabels(ymd: string): { dayName: string; dayShort: string } {
  if (!ymd) return { dayName: '', dayShort: '' };
  const dt = new Date(`${ymd}T12:00:00+08:00`);
  if (Number.isNaN(dt.getTime())) return { dayName: '', dayShort: '' };
  return {
    dayName: new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      timeZone: 'Asia/Manila',
    }).format(dt),
    dayShort: new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      timeZone: 'Asia/Manila',
    }).format(dt),
  };
}

export async function fetchInstructorSubjects(
  instructorId: string
): Promise<InstructorSubjectItem[]> {
  const [{ data: targetUser, error: userErr }, { data: allSessions, error: sessErr }, { data: activeStudents, error: stuErr }] =
    await Promise.all([
      supabase.from('profiles').select('id, full_name').eq('id', instructorId).maybeSingle(),
      supabase
        .from('class_sessions')
        .select('*')
        .order('session_date', { ascending: false })
        .order('start_time', { ascending: true, nullsFirst: false }),
      supabase
        .from('students')
        .select('program_code, year_level, batch_section')
        .eq('status', 'Active'),
    ]);

  if (userErr) throw new Error(userErr.message);
  if (!targetUser) throw new Error('Staff account not found.');
  if (sessErr) throw new Error(sessErr.message);
  if (stuErr) throw new Error(stuErr.message);

  const targetName = String(targetUser.full_name ?? '').trim().toLowerCase();
  const cohortCounts = new Map<string, number>();
  for (const st of activeStudents ?? []) {
    const key = `${st.program_code}|${st.year_level}|${st.batch_section}`;
    cohortCounts.set(key, (cohortCounts.get(key) ?? 0) + 1);
  }

  const grouped = new Map<string, InstructorSubjectItem>();
  for (const raw of allSessions ?? []) {
    const s = normalizeSession(raw as Record<string, unknown>);
    const matchesInstructor =
      s.instructor_id === instructorId ||
      (!s.instructor_id && s.instructor_name.trim().toLowerCase() === targetName);
    if (!matchesInstructor) continue;

    const subjKey = `${s.program_code}|${s.year_level}|${s.batch_section}|${s.subject_title.trim().toLowerCase()}`;
    const existing = grouped.get(subjKey);
    if (existing) {
      if ((existing.schedule_days?.length ?? 0) === 0 && (s.schedule_days?.length ?? 0) > 0) {
        existing.schedule_days = s.schedule_days;
      }
      if (s.session_date < existing.session_date) {
        existing.session_date = s.session_date;
        const { dayName, dayShort } = getManilaDayLabels(s.session_date);
        existing.day_name = dayName;
        existing.day_short = dayShort;
      }
      continue;
    }

    const { dayName, dayShort } = getManilaDayLabels(s.session_date);
    const cKey = `${s.program_code}|${s.year_level}|${s.batch_section}`;
    grouped.set(subjKey, {
      id: s.id,
      subject_title: s.subject_title,
      program_code: s.program_code,
      year_level: s.year_level,
      batch_section: s.batch_section,
      session_date: s.session_date,
      schedule_days: s.schedule_days ?? [],
      day_name: dayName,
      day_short: dayShort,
      start_time: s.start_time ?? null,
      end_time: s.end_time ?? null,
      duration_minutes: s.duration_minutes,
      status: s.status,
      enrolled_count: cohortCounts.get(cKey) ?? 0,
    });
  }

  return Array.from(grouped.values());
}

export async function fetchSemesterAttendanceData(params: {
  startDate: string;
  endDate: string;
  programFilter?: ProgramCode | 'ALL';
  studentId?: string | 'ALL';
}): Promise<{ sessions: ClassSession[]; attendance: SessionAttendance[] }> {
  let sessQuery = supabase
    .from('class_sessions')
    .select('*')
    .gte('session_date', params.startDate)
    .lte('session_date', params.endDate)
    .order('session_date', { ascending: false })
    .order('start_time', { ascending: true, nullsFirst: false });

  if (params.programFilter && params.programFilter !== 'ALL') {
    sessQuery = sessQuery.eq('program_code', params.programFilter);
  }

  const { data: sessRows, error: sessErr } = await sessQuery;
  if (sessErr) throw new Error(sessErr.message);

  const sessions = (sessRows ?? []).map((r) =>
    normalizeSession(r as Record<string, unknown>)
  );
  if (sessions.length === 0) {
    return { sessions: [], attendance: [] };
  }

  const sessionIds = sessions.map((s) => s.id);
  let attQuery = supabase
    .from('session_attendance')
    .select('*')
    .in('session_id', sessionIds);

  if (params.studentId && params.studentId !== 'ALL') {
    attQuery = attQuery.eq('student_id', params.studentId);
  }

  const { data: attRows, error: attErr } = await attQuery;
  if (attErr) throw new Error(attErr.message);

  return {
    sessions,
    attendance: (attRows ?? []) as SessionAttendance[],
  };
}
