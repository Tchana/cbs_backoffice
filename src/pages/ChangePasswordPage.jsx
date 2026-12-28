import { useState } from "react";
import { supabase } from "../lib/supabase";
import { PASSWORD_HINT, isValidPassword } from "../lib/auth";
import AuthLayout from "../components/authentication/AuthLayout";
import { authButton, authError, authInput, authLink } from "../components/authentication/authStyles";

/** Shown instead of the admin site until a temporary password has been replaced. */
const ChangePasswordPage = () => {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!isValidPassword(password)) return setError(PASSWORD_HINT);
    if (password !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    setError("");
    // The updated session reaches App, which then opens the admin site.
    const { error: failed } = await supabase.auth.updateUser({
      password,
      data: { must_change_password: false },
    });
    if (failed) {
      setError(
        failed.code === "same_password"
          ? "Choose a password that is different from the one you received."
          : failed.message
      );
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Choose your password" subtitle="Replace the password you received before you continue.">
      <form onSubmit={submit} className="space-y-4">
        {error && <div className={authError}>{error}</div>}
        <input
          type="password"
          autoComplete="new-password"
          placeholder="New password"
          aria-label="New password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={authInput}
          required
        />
        <input
          type="password"
          autoComplete="new-password"
          placeholder="Confirm the password"
          aria-label="Confirm the password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={authInput}
          required
        />
        <button type="submit" className={authButton} disabled={busy}>
          {busy ? "Saving..." : "Save and continue"}
        </button>
        <button type="button" className={authLink} onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </form>
    </AuthLayout>
  );
};

export default ChangePasswordPage;
