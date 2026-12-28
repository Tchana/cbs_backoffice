import { useState } from "react";
import { PASSWORD_HINT } from "../../lib/auth";
import { setUserPassword } from "../../services/AuthenticationManagement";

/** An admin sets a temporary password and passes it on to the person. */
const PasswordPanel = ({ userId }) => {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setDone(false);
    try {
      await setUserPassword(userId, password);
      setPassword("");
      setDone(true);
    } catch (err) {
      setError(err.message || "The password could not be changed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          required
          autoComplete="off"
          aria-label="New password"
          placeholder="New password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="flex-1 rounded-lg bg-gray-700 px-3 py-2 text-strong focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
        >
          {busy ? "Saving..." : "Set password"}
        </button>
      </div>
      <p className="text-xs text-gray-400">{PASSWORD_HINT}</p>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {done && <p className="text-sm text-green-400">Password changed. Give it to the person; they will choose their own at the next sign-in.</p>}
    </form>
  );
};

export default PasswordPanel;
