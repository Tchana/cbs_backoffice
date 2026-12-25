import { useCallback, useEffect, useState } from "react";
import { PAYMENT_METHODS } from "../../services/PaymentManagement";
import {
  countAttended,
  formatMoney,
  getBalances,
  getCourses,
  getProgress,
  getReceipt,
  getSessions,
  getStudentPayments,
  recordFeePayment,
  setReceiverPhone,
  saveProgress,
  today,
  unregisterStudent,
  voidPayment,
} from "../../services/RegistrarManagement";
import { downloadReceipt } from "../../lib/receipt";
import { ErrorText, Field, cardClass, headClass, inputClass, primaryButton, secondaryButton, tableWrap } from "./ui";

const FEE_NAMES = { registration_fee: "Registration", school_fee: "School fees", student_course_fee: "School fees" };

const PaymentForm = ({ studentId, year, busy, onSubmit }) => {
  const dues = [
    { key: "registration_fee", balance: year.registration_balance },
    { key: "school_fee", balance: year.school_balance },
  ].filter((d) => d.balance > 0);
  const [feeType, setFeeType] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(today());
  // The receiving number rarely changes, so the last one used is offered again.
  const [receiverPhone, setReceiverPhone] = useState(() => localStorage.getItem("receiverPhone") || "");

  const due = dues.find((d) => d.key === feeType) || dues[0];
  if (!due) return <p className="text-sm text-green-300">Fully paid.</p>;

  const submit = async (event) => {
    event.preventDefault();
    const done = await onSubmit({
      studentId,
      yearId: year.academic_year_id,
      feeType: due.key,
      amount: Number(amount),
      method,
      reference,
      date,
      receiverPhone: receiverPhone.trim(),
    });
    if (done) {
      localStorage.setItem("receiverPhone", receiverPhone.trim());
      setAmount("");
      setReference("");
    }
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Field label="Payment for">
        <select className={inputClass} value={due.key} onChange={(e) => setFeeType(e.target.value)}>
          {dues.map((d) => (
            <option key={d.key} value={d.key}>
              {FEE_NAMES[d.key]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={`Amount (max ${formatMoney(due.balance)})`}>
        <input
          type="number"
          required
          min="1"
          max={due.balance}
          step="1"
          className={inputClass}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Field>
      <Field label="Date received">
        <input type="date" required max={today()} className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Method">
        <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Reference (optional)">
        <input className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} />
      </Field>
      <Field label="Receiver phone number">
        <input type="tel" className={inputClass} value={receiverPhone} onChange={(e) => setReceiverPhone(e.target.value)} />
      </Field>
      <div className="flex items-end gap-2">
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? "Saving..." : "Record payment"}
        </button>
        <button type="button" className={secondaryButton} onClick={() => setAmount(String(due.balance))}>
          Full
        </button>
      </div>
    </form>
  );
};

export const FeesPanel = ({ studentId, onChanged }) => {
  const [years, setYears] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [balances, rows] = await Promise.all([getBalances({ studentId }), getStudentPayments(studentId)]);
    setYears(balances);
    setPayments(rows);
  }, [studentId]);

  useEffect(() => {
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [load]);

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
      onChanged?.();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const print = async (paymentId) => downloadReceipt(await getReceipt(paymentId));

  // A new payment downloads its receipt straight away.
  const pay = (payment) =>
    run(async () => {
      const id = await recordFeePayment(payment);
      if (payment.receiverPhone) {
        await setReceiverPhone(id, payment.receiverPhone).catch(() =>
          setError("Payment saved, but the receiver phone number was not stored.")
        );
      }
      await print(id).catch(() => setError("Payment saved, but the receipt could not be created. Use Receipt below."));
    });

  const cancel = (p) => {
    const reason = window.prompt(`Cancel receipt ${p.receipt_number}? Type the reason:`);
    if (reason?.trim()) run(() => voidPayment(p.id, reason));
  };

  const remove = (year) => {
    if (window.confirm(`Remove the ${year.year_name} registration?`)) run(() => unregisterStudent(year.registration_id));
  };

  if (loading) return <p className="text-sm text-gray-500">Loading fees...</p>;

  return (
    <div className="space-y-4">
      <ErrorText>{error}</ErrorText>
      {years.length === 0 && !error && (
        <p className="text-sm text-gray-400">Not registered for any academic year yet. Register the student on the Students & Fees page.</p>
      )}
      {years.map((year) => (
        <div key={year.registration_id} className={`${cardClass} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{year.year_name}</h3>
            <span className={year.balance > 0 ? "text-sm text-amber-300" : "text-sm text-green-300"}>
              Remaining: {formatMoney(year.balance)}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-1 text-sm text-gray-300 sm:grid-cols-2">
            <p>Registration: {formatMoney(year.registration_paid)} of {formatMoney(year.registration_fee)}</p>
            <p>School fees: {formatMoney(year.school_paid)} of {formatMoney(year.school_fee)}</p>
          </div>
          <PaymentForm studentId={studentId} year={year} busy={busy} onSubmit={pay} />
          {year.registration_paid + year.school_paid === 0 && (
            <button type="button" className="text-xs text-red-400 hover:underline" onClick={() => remove(year)}>
              Remove registration
            </button>
          )}
        </div>
      ))}

      {payments.length > 0 && (
        <div className={tableWrap}>
          <table className="min-w-full text-sm">
            <thead className={headClass}>
              <tr>
                {["Receipt", "Date", "For", "Amount", ""].map((h, i) => (
                  <th key={i} className="px-3 py-2">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {payments.map((p) => (
                <tr key={p.id} className={p.voided_at ? "text-gray-500 line-through" : "text-gray-200"}>
                  <td className="whitespace-nowrap px-3 py-2">{p.receipt_number}</td>
                  <td className="px-3 py-2">{new Date(p.operation_date).toLocaleDateString()}</td>
                  <td className="px-3 py-2">{FEE_NAMES[p.payment_type]}</td>
                  <td className="whitespace-nowrap px-3 py-2">{formatMoney(p.amount)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button type="button" className="text-indigo-300 hover:underline" onClick={() => run(() => print(p.id))}>
                      Receipt
                    </button>
                    {!p.voided_at && (
                      <button type="button" className="ml-3 text-red-400 hover:underline" onClick={() => cancel(p)}>
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const STATUSES = [
  { value: "not_started", label: "To be done" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Done" },
];

export const CoursesPanel = ({ studentId }) => {
  const [courses, setCourses] = useState([]);
  const [progress, setProgress] = useState({});
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([getCourses(), getProgress({ studentId }), getSessions()])
      .then(([courseRows, progressRows, sessionRows]) => {
        setCourses(courseRows);
        setProgress(Object.fromEntries(progressRows.map((p) => [p.course_id, p])));
        setSessions(sessionRows);
      })
      .catch((e) => setError(e.message));
  }, [studentId]);

  const update = async (courseId, change) => {
    const previous = progress[courseId];
    const row = {
      student_id: studentId,
      course_id: courseId,
      status: "not_started",
      extra_sessions_attended: 0,
      completed_on: null,
      ...previous,
      ...change,
    };
    if (change.status) row.completed_on = change.status === "completed" ? today() : null;
    setProgress((all) => ({ ...all, [courseId]: row }));
    setError("");
    try {
      await saveProgress(row);
    } catch (e) {
      setProgress((all) => ({ ...all, [courseId]: previous }));
      setError(e.message);
    }
  };

  const doneCount = courses.filter((c) => progress[c.id]?.status === "completed").length;

  return (
    <div className="space-y-3">
      <ErrorText>{error}</ErrorText>
      <p className="text-sm text-gray-400">
        {doneCount} of {courses.length} courses done, {courses.length - doneCount} remaining.
      </p>
      <div className={tableWrap}>
        <table className="min-w-full text-sm">
          <thead className={headClass}>
            <tr>
              <th className="px-3 py-2">Course</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Classes attended</th>
              <th className="px-3 py-2">Extra classes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700">
            {courses.map((course) => {
              const row = progress[course.id];
              const own = sessions.filter((s) => s.course_id === course.id);
              const attended = countAttended(own, studentId);
              const extra = row?.extra_sessions_attended || 0;
              return (
                <tr key={course.id}>
                  <td className="px-3 py-2 text-gray-100">{course.title}</td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Status of ${course.title}`}
                      className={inputClass}
                      value={row?.status || "not_started"}
                      onChange={(e) => update(course.id, { status: e.target.value })}
                    >
                      {STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-gray-300">
                    {attended + extra} ({attended} of {own.length} recorded)
                  </td>
                  <td className="px-3 py-2">
                    <input
                      key={extra}
                      type="number"
                      min="0"
                      step="1"
                      aria-label={`Extra classes for ${course.title}`}
                      className={`${inputClass} w-20`}
                      defaultValue={extra}
                      onBlur={(e) => {
                        const value = Math.max(0, Math.floor(Number(e.target.value) || 0));
                        if (value !== extra) update(course.id, { extra_sessions_attended: value });
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
