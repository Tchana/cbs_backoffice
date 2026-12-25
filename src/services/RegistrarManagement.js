import { supabase } from "../lib/supabase";

const unwrap = ({ data, error }) => {
  if (!error) return data;
  if (["42P01", "PGRST202", "PGRST205"].includes(error.code)) {
    throw new Error("The database is not up to date: run migration 008_registration_fees_attendance.sql in Supabase.");
  }
  throw new Error(error.message);
};

const fullName = (p) => `${p.first_name || ""} ${p.last_name || ""}`.trim() || p.email || "Unnamed";

export const formatMoney = (amount) =>
  `${String(Math.round(Number(amount || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} FCFA`;

export const today = () => new Date().toLocaleDateString("en-CA");

export const getStudents = async () =>
  unwrap(await supabase.from("profiles").select("id, first_name, last_name, email, phone").eq("role", "student"))
    .map((p) => ({ ...p, name: fullName(p) }))
    .sort((a, b) => a.name.localeCompare(b.name));

export const getCourses = async () =>
  unwrap(await supabase.from("courses").select("id, title, teacher_id").order("title"));

export const getCurrentUserId = async () => (await supabase.auth.getUser()).data.user?.id;

// Academic years -------------------------------------------------------------
export const getAcademicYears = async () =>
  unwrap(await supabase.from("academic_years").select("*").order("name", { ascending: false }));

export const saveAcademicYear = async ({ id, name, registrationFee, schoolFee }) => {
  const row = { name, registration_fee: registrationFee, school_fee: schoolFee };
  const table = supabase.from("academic_years");
  return unwrap(await (id ? table.update(row).eq("id", id) : table.insert(row)).select().single());
};

export const setCurrentAcademicYear = async (yearId) =>
  unwrap(await supabase.rpc("set_current_academic_year", { p_year_id: yearId }));

// Registrations and payments -------------------------------------------------
export const getBalances = async ({ yearId, studentId } = {}) => {
  let query = supabase.from("v_student_fee_balances").select("*");
  if (yearId) query = query.eq("academic_year_id", yearId);
  if (studentId) query = query.eq("student_id", studentId);
  return unwrap(await query.order("year_name", { ascending: false }));
};

export const registerStudent = async ({ studentId, yearId, registeredAt }) =>
  unwrap(await supabase.rpc("register_student", {
    p_student_id: studentId,
    p_year_id: yearId,
    p_registered_at: registeredAt,
  }));

export const unregisterStudent = async (registrationId) =>
  unwrap(await supabase.rpc("unregister_student", { p_registration_id: registrationId }));

export const getStudentPayments = async (studentId) =>
  unwrap(await supabase
    .from("student_course_payments")
    .select("id, academic_year_id, payment_type, amount, payment_method, reference, operation_date, receipt_number, voided_at, void_reason")
    .eq("student_id", studentId)
    .order("operation_date", { ascending: false }));

export const recordFeePayment = async ({ studentId, yearId, feeType, amount, method, reference, date }) =>
  unwrap(await supabase.rpc("record_student_fee_payment", {
    p_student_id: studentId,
    p_year_id: yearId,
    p_fee_type: feeType,
    p_amount: amount,
    p_payment_method: method,
    p_reference: reference || null,
    // Keep the time of day when the payment is dated today, so receipts stay in order.
    p_operation_date: date === today() ? new Date().toISOString() : `${date}T12:00:00`,
  }));

export const voidPayment = async (paymentId, reason) =>
  unwrap(await supabase.rpc("void_student_payment", { p_payment_id: paymentId, p_reason: reason }));

export const getReceipt = async (paymentId) => {
  const receipt = unwrap(await supabase.rpc("get_payment_receipt", { p_payment_id: paymentId }));
  const phones = unwrap(await supabase.rpc("get_payment_phones", { p_payment_id: paymentId }));
  return { ...receipt, ...phones };
};

export const setReceiverPhone = async (paymentId, phone) =>
  unwrap(await supabase.rpc("set_payment_receiver_phone", { p_payment_id: paymentId, p_phone: phone }));

// Course progress and attendance ----------------------------------------------
export const getProgress = async ({ studentId, courseId }) => {
  let query = supabase.from("student_course_progress").select("*");
  if (studentId) query = query.eq("student_id", studentId);
  if (courseId) query = query.eq("course_id", courseId);
  return unwrap(await query);
};

export const saveProgress = async (row) =>
  unwrap(await supabase
    .from("student_course_progress")
    .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "student_id,course_id" }));

export const getSessions = async (courseId) => {
  let query = supabase.from("course_sessions").select("id, course_id, session_date, title, session_attendance(student_id, present)");
  if (courseId) query = query.eq("course_id", courseId);
  return unwrap(await query.order("session_date", { ascending: false }).order("created_at", { ascending: false }));
};

export const createSession = async ({ courseId, date, title }) =>
  unwrap(await supabase
    .from("course_sessions")
    .insert({ course_id: courseId, session_date: date, title: title || null })
    .select()
    .single());

export const deleteSession = async (sessionId) =>
  unwrap(await supabase.from("course_sessions").delete().eq("id", sessionId));

export const saveAttendance = async (sessionId, presentByStudent) =>
  unwrap(await supabase.from("session_attendance").upsert(
    Object.entries(presentByStudent).map(([studentId, present]) => ({
      session_id: sessionId,
      student_id: studentId,
      present,
    })),
    { onConflict: "session_id,student_id" }
  ));

export const countAttended = (sessions, studentId) =>
  sessions.filter((s) => s.session_attendance.some((a) => a.student_id === studentId && a.present)).length;
