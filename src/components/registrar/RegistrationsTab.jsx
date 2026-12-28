import { useCallback, useEffect, useState } from "react";
import EmailLanguageSelect from "../common/EmailLanguageSelect";
import { createUserAsAdmin } from "../../services/AuthenticationManagement";
import { formatMoney, getBalances, getStudents, registerStudent, today } from "../../services/RegistrarManagement";
import { CoursesPanel, FeesPanel } from "./StudentRecord";
import { ErrorText, Field, Modal, cardClass, headClass, inputClass, primaryButton, secondaryButton, tableWrap } from "./ui";

const emptyStudent = { firstName: "", lastName: "", email: "", phone: "", language: "fr" };

const RegisterModal = ({ year, students, registeredIds, onClose, onDone }) => {
  const available = students.filter((s) => !registeredIds.has(s.id));
  const [isNew, setIsNew] = useState(available.length === 0);
  const [studentId, setStudentId] = useState("");
  const [student, setStudent] = useState(emptyStudent);
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    let id = studentId;
    try {
      if (isNew) {
        const created = await createUserAsAdmin({
          email: student.email.trim(),
          firstName: student.firstName.trim(),
          lastName: student.lastName.trim(),
          role: "student",
          language: student.language,
          phone: student.phone.trim(),
        });
        id = created.id;
      }
      await registerStudent({ studentId: id, yearId: year.id, registeredAt: date });
      onDone(id);
    } catch (e) {
      // If only the registration failed, the account exists: switch to it so a retry does not create it again.
      if (isNew && id) {
        setIsNew(false);
        setStudentId(id);
        setError(`The account was created but not registered: ${e.message}. Press Register again.`);
      } else {
        setError(e.message);
      }
      setBusy(false);
    }
  };

  const input = (key, label, props = {}) => (
    <Field label={label}>
      <input
        required
        className={inputClass}
        value={student[key]}
        onChange={(e) => setStudent({ ...student, [key]: e.target.value })}
        {...props}
      />
    </Field>
  );

  return (
    <Modal title={`Register for ${year.name}`} onClose={onClose}>
      <div className="flex gap-2">
        <button type="button" className={isNew ? primaryButton : secondaryButton} onClick={() => setIsNew(true)}>
          New student
        </button>
        <button type="button" className={isNew ? secondaryButton : primaryButton} onClick={() => setIsNew(false)}>
          Existing student
        </button>
      </div>
      <form onSubmit={submit} className="space-y-3">
        {isNew ? (
          <>
            {input("firstName", "First name")}
            {input("lastName", "Last name")}
            {input("email", "Email", { type: "email" })}
            {input("phone", "Phone", { required: false })}
            <Field label="Email language">
              <EmailLanguageSelect
                className={inputClass}
                value={student.language}
                onChange={(language) => setStudent({ ...student, language })}
              />
            </Field>
          </>
        ) : (
          <Field label="Student">
            <select required className={inputClass} value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">Choose a student</option>
              {students
                .filter((s) => !registeredIds.has(s.id) || s.id === studentId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.email})
                  </option>
                ))}
            </select>
          </Field>
        )}
        <Field label="Registration date">
          <input type="date" required className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <p className="text-xs text-gray-400">
          Registration {formatMoney(year.registration_fee)} (first registration only), school fees {formatMoney(year.school_fee)}.
        </p>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? "Registering..." : "Register"}
        </button>
      </form>
    </Modal>
  );
};

const RegistrationsTab = ({ years }) => {
  const [yearId, setYearId] = useState((years.find((y) => y.is_current) || years[0])?.id || "");
  const [rows, setRows] = useState([]);
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState("");
  const [registering, setRegistering] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [recordTab, setRecordTab] = useState("fees");
  const [error, setError] = useState("");
  const year = years.find((y) => y.id === yearId);

  const load = useCallback(async () => {
    if (!yearId) return;
    try {
      const [balances, all] = await Promise.all([getBalances({ yearId }), getStudents()]);
      setRows(balances);
      setStudents(all);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, [yearId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!year) return <p className="text-sm text-gray-400">Create an academic year and its fees first (Academic years tab).</p>;

  const byId = Object.fromEntries(students.map((s) => [s.id, s]));
  const visible = rows
    .map((r) => ({ ...r, name: byId[r.student_id]?.name || "" }))
    .filter((r) => r.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const total = (key) => rows.reduce((sum, r) => sum + r[key], 0);
  const open = (id, tab = "fees") => {
    setRecordTab(tab);
    setOpenId(id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Academic year" className={`${inputClass} w-auto`} value={yearId} onChange={(e) => setYearId(e.target.value)}>
          {years.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}
              {y.is_current ? " (current)" : ""}
            </option>
          ))}
        </select>
        <input className={`${inputClass} w-56`} placeholder="Search a student" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button type="button" className={`${primaryButton} ml-auto`} onClick={() => setRegistering(true)}>
          Register student
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Registered", rows.length],
          ["Collected", formatMoney(total("registration_paid") + total("school_paid"))],
          ["Outstanding", formatMoney(total("balance"))],
          ["Fully paid", rows.filter((r) => r.balance === 0).length],
        ].map(([label, value]) => (
          <div key={label} className={cardClass}>
            <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
            <p className="mt-1 font-semibold">{value}</p>
          </div>
        ))}
      </div>

      <ErrorText>{error}</ErrorText>

      <div className={tableWrap}>
        <table className="min-w-full text-sm">
          <thead className={headClass}>
            <tr>
              {["Student", "Registered on", "Registration", "School fees paid", "Remaining", ""].map((h, i) => (
                <th key={i} className="px-3 py-2">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700">
            {visible.map((r) => (
              <tr key={r.registration_id}>
                <td className="px-3 py-2 text-gray-100">{r.name}</td>
                <td className="px-3 py-2 text-gray-300">{new Date(r.registered_at).toLocaleDateString()}</td>
                <td className="px-3 py-2 text-gray-300">
                  {r.registration_fee === 0 ? "Paid earlier" : r.registration_balance === 0 ? "Paid" : "Not paid"}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-gray-300">
                  {formatMoney(r.school_paid)} / {formatMoney(r.school_fee)}
                </td>
                <td className={`whitespace-nowrap px-3 py-2 ${r.balance > 0 ? "text-amber-300" : "text-green-300"}`}>
                  {formatMoney(r.balance)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button type="button" className="text-indigo-300 hover:underline" onClick={() => open(r.student_id)}>
                    Payments
                  </button>
                  <button type="button" className="ml-3 text-indigo-300 hover:underline" onClick={() => open(r.student_id, "courses")}>
                    Courses
                  </button>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-gray-500">No registrations to show.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {registering && (
        <RegisterModal
          year={year}
          students={students}
          registeredIds={new Set(rows.map((r) => r.student_id))}
          onClose={() => {
            setRegistering(false);
            load();
          }}
          onDone={async (id) => {
            setRegistering(false);
            await load();
            open(id);
          }}
        />
      )}

      {openId && (
        <Modal wide title={byId[openId]?.name || "Student"} onClose={() => setOpenId(null)}>
          <div className="flex gap-2">
            {[["fees", "Fees & receipts"], ["courses", "Courses"]].map(([key, label]) => (
              <button key={key} type="button" className={recordTab === key ? primaryButton : secondaryButton} onClick={() => setRecordTab(key)}>
                {label}
              </button>
            ))}
          </div>
          {recordTab === "fees" ? <FeesPanel studentId={openId} onChanged={load} /> : <CoursesPanel studentId={openId} />}
        </Modal>
      )}
    </div>
  );
};

export default RegistrationsTab;
