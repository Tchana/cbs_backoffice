import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApiLoader } from "../contexts/ApiLoaderContext";
import { sendPasswordResetOtp } from "../services/AuthenticationManagement";
import AuthLayout from "../components/authentication/AuthLayout";
import { authButton, authError, authInput, authLink } from "../components/authentication/authStyles";

const ForgotPasswordPage = () => {
  const navigate = useNavigate();
  const runWithLoader = useApiLoader().runWithLoader;
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await runWithLoader(() => sendPasswordResetOtp(email));
      navigate(`/forgot-password/verify?email=${encodeURIComponent(email)}`);
    } catch (err) {
      setError(err.message || "Unable to continue password reset");
    }
  };

  return (
    <AuthLayout title="Forgot password" subtitle="Enter your email to receive a 6-digit code.">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <div className={authError}>{error}</div>}
        <input
          type="email"
          id="email"
          autoComplete="username"
          placeholder="Email"
          aria-label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={authInput}
          required
        />
        <button type="submit" className={authButton}>Send code</button>
        <button type="button" className={authLink} onClick={() => navigate("/login")}>
          Back to login
        </button>
      </form>
    </AuthLayout>
  );
};

export default ForgotPasswordPage;
