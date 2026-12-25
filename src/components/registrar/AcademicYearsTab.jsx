import { useState } from "react";
import { formatMoney, saveAcademicYear, setCurrentAcademicYear } from "../../services/RegistrarManagement";
import { ErrorText, Field, cardClass, headClass, inputClass, primaryButton, secondaryButton, tableWrap } from "./ui";

const emptyYear = { id: null, name: "", registrationFee: "5000", schoolFee: "90000" };

const AcademicYearsTab = ({ years, onChanged }) => {
  const [form, setForm] = useState(emptyYear);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
      await onChanged();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    const saved = await run(async () => {
      const year = await saveAcademicYear({
        id: form.id,
        name: form.name.trim(),
        registrationFee: Number(form.registrationFee),
        schoolFee: Number(form.schoolFee),
      });
      if (!years.some((y) => y.is_current)) await setCurrentAcademicYear(year.id);
    });
    if (saved) setForm(emptyYear);
  };

  const input = (key, label, props) => (
    <Field label={label}>
      <input required className={inputClass} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </Field>
  );

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className={`${cardClass} grid grid-cols-1 items-end gap-3 sm:grid-cols-4`}>
        {input("name", "Academic year", { placeholder: "2026-2027" })}
        {input("registrationFee", "Registration fee (FCFA)", { type: "number", min: 0, step: 1 })}
        {input("schoolFee", "School fees (FCFA)", { type: "number", min: 0, step: 1 })}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={primaryButton}>
            {form.id ? "Save" : "Add year"}
          </button>
          {form.id && (
            <button type="button" className={secondaryButton} onClick={() => setForm(emptyYear)}>
              Cancel
            </button>
          )}
        </div>
      </form>
      <p className="text-xs text-gray-500">Changing a fee applies to new registrations only. Students already registered keep their price.</p>
      <ErrorText>{error}</ErrorText>
      <div className={tableWrap}>
        <table className="min-w-full text-sm">
          <thead className={headClass}>
            <tr>
              {["Year", "Registration", "School fees", ""].map((h, i) => (
                <th key={i} className="px-3 py-2">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700">
            {years.map((y) => (
              <tr key={y.id}>
                <td className="px-3 py-2 text-gray-100">
                  {y.name} {y.is_current && <span className="ml-2 rounded-full bg-green-900/50 px-2 py-0.5 text-xs text-green-300">Current</span>}
                </td>
                <td className="px-3 py-2 text-gray-300">{formatMoney(y.registration_fee)}</td>
                <td className="px-3 py-2 text-gray-300">{formatMoney(y.school_fee)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button
                    type="button"
                    className="text-indigo-300 hover:underline"
                    onClick={() => setForm({ id: y.id, name: y.name, registrationFee: String(y.registration_fee), schoolFee: String(y.school_fee) })}
                  >
                    Edit
                  </button>
                  {!y.is_current && (
                    <button type="button" className="ml-3 text-indigo-300 hover:underline" onClick={() => run(() => setCurrentAcademicYear(y.id))}>
                      Make current
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default AcademicYearsTab;
