import { useCallback, useEffect, useState } from "react";
import { isAdmin } from "../../lib/auth";
import {
  countAttended,
  createSession,
  deleteSession,
  getCourses,
  getCurrentUserId,
  getProgress,
  getSessions,
  getStudents,
  saveAttendance,
  today,
} from "../../services/RegistrarManagement";
import { ErrorText, Field, cardClass, headClass, inputClass, primaryButton, secondaryButton, tableWrap } from "./ui";

const AttendanceTab = () => {
  const [courses, setCourses] = useState([]);
  const [students, setStudents] = useState([]);
  const [courseId, setCourseId] = useState("");
  const [sessions, setSessions] = useState([]);
  const [extra, setExtra] = useState({});
  const [sessionId, setSessionId] = useState("");
  const [present, setPresent] = useState({});
  const [date, setDate] = useState(today());
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([getCourses(), getStudents(), getCurrentUserId()])
      .then(([courseRows, studentRows, userId]) => {
        setCourses(isAdmin() ? courseRows : courseRows.filter((c) => c.teacher_id === userId));
        setStudents(studentRows);
      })
      .catch((e) => setError(e.message));
  }, []);

  const load = useCallback(async (id) => {
    if (!id) return [];
    const [rows, progress] = await Promise.all([getSessions(id), getProgress({ courseId: id })]);
    setSessions(rows);
    setExtra(Object.fromEntries(progress.map((p) => [p.student_id, p.extra_sessions_attended])));
    return rows;
  }, []);

  const run = async (action) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const chooseCourse = (id) => {
    setCourseId(id);
    setSessionId("");
    setSessions([]);
    run(() => load(id));
  };

  const openSession = (session) => {
    setMessage("");
    setSessionId(session.id);
    setPresent(Object.fromEntries(session.session_attendance.map((a) => [a.student_id, a.present])));
  };

  const addSession = (event) => {
    event.preventDefault();
    run(async () => {
      const created = await createSession({ courseId, date, title: title.trim() });
      setTitle("");
      await load(courseId);
      openSession({ id: created.id, session_attendance: [] });
    });
  };

  const save = () =>
    run(async () => {
      await saveAttendance(sessionId, Object.fromEntries(students.map((s) => [s.id, Boolean(present[s.id])])));
      await load(courseId);
      setMessage("Attendance saved.");
    });

  const remove = (session) => {
    if (!window.confirm(`Delete the class of ${new Date(session.session_date).toLocaleDateString()} and its attendance?`)) return;
    run(async () => {
      await deleteSession(session.id);
      if (session.id === sessionId) setSessionId("");
      await load(courseId);
    });
  };

  const session = sessions.find((s) => s.id === sessionId);

  return (
    <div className="space-y-4">
      <Field label="Course">
        <select className={`${inputClass} max-w-md`} value={courseId} onChange={(e) => chooseCourse(e.target.value)}>
          <option value="">Choose a course</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </Field>
      <ErrorText>{error}</ErrorText>
      {message && <p className="text-sm text-green-300">{message}</p>}

      {courseId && (
        <>
          <form onSubmit={addSession} className={`${cardClass} flex flex-wrap items-end gap-3`}>
            <Field label="Class date">
              <input type="date" required className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Topic (optional)">
              <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <button type="submit" disabled={busy} className={primaryButton}>
              Add class
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {sessions.map((s) => (
              <button key={s.id} type="button" className={s.id === sessionId ? primaryButton : secondaryButton} onClick={() => openSession(s)}>
                {new Date(s.session_date).toLocaleDateString()}
                {s.title ? ` · ${s.title}` : ""} ({s.session_attendance.filter((a) => a.present).length})
              </button>
            ))}
            {sessions.length === 0 && <p className="text-sm text-gray-500">No classes yet for this course.</p>}
          </div>

          <div className={tableWrap}>
            <table className="min-w-full text-sm">
              <thead className={headClass}>
                <tr>
                  {session && <th className="px-3 py-2">Present</th>}
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Classes attended</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-700">
                {students.map((s) => (
                  <tr key={s.id}>
                    {session && (
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={`${s.name} present`}
                          className="h-5 w-5"
                          checked={Boolean(present[s.id])}
                          onChange={(e) => setPresent({ ...present, [s.id]: e.target.checked })}
                        />
                      </td>
                    )}
                    <td className="px-3 py-2 text-gray-100">{s.name}</td>
                    <td className="px-3 py-2 text-gray-300">
                      {countAttended(sessions, s.id) + (extra[s.id] || 0)} of {sessions.length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {session && (
            <div className="flex gap-3">
              <button type="button" disabled={busy} className={primaryButton} onClick={save}>
                Save attendance
              </button>
              <button type="button" className="text-sm text-red-400 hover:underline" onClick={() => remove(session)}>
                Delete this class
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AttendanceTab;
