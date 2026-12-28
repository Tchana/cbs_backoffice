import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useApiLoader } from "../contexts/ApiLoaderContext";
import {
  resetPasswordWithOtp,
  verifyPasswordResetOtp,
} from "../services/AuthenticationManagement";
import AuthLayout from "../components/authentication/AuthLayout";
import { authButton, authError, authInput, authLink } from "../components/authentication/authStyles";
import { PASSWORD_HINT, isValidPassword } from "../lib/auth";

const ForgotPasswordVerifyPage = () => {
  const navigate = useNavigate();
  const runWithLoader = useApiLoader().runWithLoader;
  const [searchParams] = useSearchParams();
  const emailFromQuery = useMemo(() => searchParams.get("email") || "", [searchParams]);
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isVerified, setIsVerified] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");

    if (!emailFromQuery) {
      setError("Missing email. Start again from forgot password page.");
      return;
    }

    if (!isValidPassword(newPassword)) {
      setError(PASSWORD_HINT);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      // A code works once: after a refused password, only the password is sent again.
      if (!isVerified) {
        await runWithLoader(() => verifyPasswordResetOtp(emailFromQuery, otp));
        setIsVerified(true);
      }
      await runWithLoader(() => resetPasswordWithOtp(newPassword));
      setSuccessMessage("Password reset successful. You can now log in.");
      setTimeout(() => navigate("/login"), 1200);
    } catch (err) {
      setError(err.message || "Failed to verify OTP");
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle={`If ${emailFromQuery || "this email"} has an account, a 6-digit code was sent to it. It works for 10 minutes.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <div className={authError}>{error}</div>}
        {successMessage && <div className="text-sm text-green-700">{successMessage}</div>}
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          placeholder="6-digit code"
          aria-label="6-digit code"
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className={authInput}
          required
        />
        <input
          type="password"
          autoComplete="new-password"
          placeholder="New password"
          aria-label="New password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className={authInput}
          required
        />
        <input
          type="password"
          autoComplete="new-password"
          placeholder="Confirm new password"
          aria-label="Confirm new password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className={authInput}
          required
        />
        <button type="submit" className={authButton}>Reset Password</button>
        <button type="button" className={authLink} onClick={() => navigate("/forgot-password")}>
          Back
        </button>
      </form>
    </AuthLayout>
  );
};

export default ForgotPasswordVerifyPage;
