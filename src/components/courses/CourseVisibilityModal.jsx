import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { getCourseStudents, getStudents, saveCourseVisibility } from "../../services/CourseManagement";

const CHOICES = [
  { value: "hidden", label: "Locked", help: "Students see the course page and file titles, but cannot open anything." },
  { value: "all", label: "All students", help: "Every student can open it." },
  { value: "selected", label: "Chosen students", help: "Only the students you tick below can open it. It stays locked for the others." },
];

const fullName = (s) => `${s.firstName} ${s.lastName}`.trim() || s.email;

const CourseVisibilityModal = ({ course, onClose, onSaved }) => {
  const [visibility, setVisibility] = useState(course.visibility);
  const [students, setStudents] = useState(null);
  const [saved, setSaved] = useState([]);
  const [chosen, setChosen] = useState(new Set());
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([getStudents(), getCourseStudents(course.id)])
      .then(([all, ids]) => {
        if (cancelled) return;
        setStudents(all);
        setSaved(ids);
        setChosen(new Set(ids));
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [course.id]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (students ?? []).filter((s) => `${fullName(s)} ${s.email}`.toLowerCase().includes(q));
  }, [students, search]);

  const toggle = (id) =>
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const setAllShown = (ticked) =>
    setChosen((current) => {
      const next = new Set(current);
      shown.forEach((s) => (ticked ? next.add(s.id) : next.delete(s.id)));
      return next;
    });

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await saveCourseVisibility(course.id, visibility, saved, [...chosen]);
      await onSaved();
      onClose();
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black bg-opacity-50 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-label="Who can open this course"
        className="relative bg-gray-800 rounded-lg p-6 w-full max-w-lg shadow-2xl max-h-[90vh] flex flex-col"
      >
        <div className="flex justify-between items-start mb-4">
          <div>
            <h2 className="text-xl font-semibold text-strong">Who can open this course</h2>
            <p className="text-sm text-gray-400">{course.title}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-200 p-1">
            <X size={22} />
          </button>
        </div>

        <div className="space-y-2">
          {CHOICES.map((choice) => (
            <label key={choice.value} className="flex items-start gap-3 cursor-pointer">
              <input
                type="radio"
                name="visibility"
                className="mt-1"
                checked={visibility === choice.value}
                onChange={() => setVisibility(choice.value)}
              />
              <span>
                <span className="block text-strong font-medium">{choice.label}</span>
                <span className="block text-sm text-gray-400">{choice.help}</span>
              </span>
            </label>
          ))}
        </div>

        <p className="text-sm text-gray-400 mt-3">
          A student who already started, completed or handed work in for this course always keeps it.
          {!course.active && " This course is inactive, so no new student sees it at all until you activate it."}
        </p>

        {visibility === "selected" && (
          <div className="mt-4 flex flex-col min-h-0 flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 text-gray-400" size={18} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search students..."
                className="w-full bg-gray-700 text-strong rounded-lg pl-10 pr-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex justify-between text-sm my-2">
              <span className="text-gray-300">{chosen.size} chosen</span>
              <span className="space-x-3">
                <button type="button" onClick={() => setAllShown(true)} className="text-indigo-400 hover:text-indigo-300">
                  Tick all
                </button>
                <button type="button" onClick={() => setAllShown(false)} className="text-indigo-400 hover:text-indigo-300">
                  Untick all
                </button>
              </span>
            </div>
            <div className="overflow-y-auto border border-gray-700 rounded-lg min-h-[8rem] max-h-64">
              {students === null && !error && <p className="p-3 text-sm text-gray-400">Loading students...</p>}
              {students !== null && shown.length === 0 && <p className="p-3 text-sm text-gray-400">No student found.</p>}
              {shown.map((s) => (
                <label key={s.id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-gray-700">
                  <input type="checkbox" checked={chosen.has(s.id)} onChange={() => toggle(s.id)} />
                  <span className="min-w-0">
                    <span className="block text-sm text-strong truncate">{fullName(s)}</span>
                    <span className="block text-xs text-gray-400 truncate">{s.email}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {error && <p className="text-sm text-red-400 mt-3">{error}</p>}

        <div className="flex justify-end gap-3 mt-5">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-gray-700 text-strong">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || (visibility === "selected" && students === null)}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CourseVisibilityModal;
