import { useState, useEffect, useRef } from "react";
import { Route, Routes, Navigate } from "react-router-dom";

import { supabase } from "./lib/supabase";
import { isStaffRole, passwordReset } from "./lib/auth";
import Sidebar from "./components/common/Sidebar";
import OverviewPage from "./pages/OverviewPage";
import CoursesPage from "./pages/CoursesPage";
import UsersPage from "./pages/UserPage";
import AdminPage from "./pages/AdminPage";
import TeacherPage from "./pages/TeacherPage";
import BooksPage from "./pages/BooksPage";
import BlogsPage from "./pages/BlogsPage";
import AnnouncementsPage from "./pages/AnnouncementsPage";
import ForumPage from "./pages/ForumPage";
import LessonsPage from "./pages/LessonsPage";
import FinancePage from "./pages/FinancePage";
import RegistrarPage from "./pages/RegistrarPage";
import AdminRoute from "./components/common/AdminRoute";
import AuthPage from "./components/authentication/LoginSignup";
import AccountInfoPage from "./pages/AccountInfoPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ForgotPasswordVerifyPage from "./pages/ForgotPasswordVerifyPage";
import ChangePasswordPage from "./pages/ChangePasswordPage";

// Layout component for authenticated routes
const AuthenticatedLayout = () => (
  <div className="flex h-screen bg-gray-900 text-gray-100 overflow-hidden">
    <div className="fixed inset-0 z-0">
      <div className="absolute inset-0 bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 opacity-80" />
      <div className="absolute inset-0 backdrop-blur-sm" />
    </div>
    <Sidebar />
    <div className="flex-1 overflow-auto relative z-10">
      
      <Routes>
        <Route path="/overview" element={<OverviewPage />} />
        <Route path="/admin" element={<AdminRoute><AdminPage /></AdminRoute>} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/students" element={<Navigate to="/users" replace />} />
        <Route path="/teachers" element={<TeacherPage />} />
        <Route path="/registrar" element={<RegistrarPage />} />
        <Route path="/course" element={<CoursesPage />} />
        <Route path="/lessons" element={<LessonsPage />} />
        <Route path="/books" element={<BooksPage />} />
        <Route path="/blogs" element={<BlogsPage />} />
        <Route path="/announcements" element={<AnnouncementsPage />} />
        <Route path="/forum" element={<ForumPage />} />
        <Route
          path="/finance"
          element={
            <AdminRoute>
              <FinancePage />
            </AdminRoute>
          }
        />
        <Route path="/account-info" element={<AccountInfoPage />} />
      </Routes>
    </div>
  </div>
);

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const staffUserId = useRef(null);

  useEffect(() => {
    let active = true;

    const clearAuth = () => {
      staffUserId.current = null;
      localStorage.removeItem("authToken");
      localStorage.removeItem("role");
      localStorage.removeItem("userId");
      localStorage.setItem("auth", "false");
      setIsAuthenticated(false);
    };

    // Students and library users have valid sessions too, so the role is checked before letting anyone in.
    const applySession = async (session) => {
      if (!session) {
        clearAuth();
        return;
      }

      if (staffUserId.current !== session.user.id) {
        const { data: profile, error } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", session.user.id)
          .maybeSingle();
        if (!active) return;

        if (error || !isStaffRole(profile?.role)) {
          clearAuth();
          if (!error) await supabase.auth.signOut({ scope: "local" });
          return;
        }

        staffUserId.current = session.user.id;
        localStorage.setItem("role", JSON.stringify(profile.role));
        localStorage.setItem("userId", session.user.id);
      }

      localStorage.setItem("authToken", session.access_token);
      localStorage.setItem("auth", "true");
      setMustChangePassword(session.user.user_metadata?.must_change_password === true);
      setIsAuthenticated(true);
    };

    const checkAuth = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();

        await applySession(error ? null : session);
      } catch (err) {
        console.error("Auth check failed:", err);
        clearAuth();
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();

    let subscription;
    try {
      const { data } = supabase.auth.onAuthStateChange(
        (_event, session) => {
          // Supabase calls must not run inside this callback: they would wait for each other.
          setTimeout(() => {
            if (!active || passwordReset.active) return;
            applySession(session).catch((err) => {
              console.error("Auth check failed:", err);
              clearAuth();
            });
          }, 0);
        }
      );
      subscription = data.subscription;
    } catch (_) {
      subscription = null;
    }

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  if (isLoading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-6 bg-[#4A2C0A]">
        <img src="/cbs-logo.png" alt="Center for Biblical Studies" className="w-64 max-w-[70%] animate-pulse" />
        <div className="text-sm text-[#F0C040]">Loading...</div>
      </div>
    );
  }

  if (isAuthenticated && mustChangePassword) return <ChangePasswordPage />;

  return (
    <Routes>
      <Route
        path="/login"
        element={
          !isAuthenticated ? <AuthPage /> : <Navigate to="/overview" replace />
        }
      />
      <Route
        path="/forgot-password"
        element={
          !isAuthenticated ? <ForgotPasswordPage /> : <Navigate to="/overview" replace />
        }
      />
      <Route
        path="/forgot-password/verify"
        element={
          !isAuthenticated ? <ForgotPasswordVerifyPage /> : <Navigate to="/overview" replace />
        }
      />

      {/* Protected Routes */}
      {isAuthenticated ? (
        <>
          <Route path="/*" element={<AuthenticatedLayout />} />
          <Route path="/" element={<Navigate to="/overview" replace />} />
        </>
      ) : (
        <Route path="*" element={<Navigate to="/login" replace />} />
      )}
    </Routes>
  );
}

export default App;
