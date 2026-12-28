import { supabase } from "../lib/supabase";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { showAccountResult } from "../components/common/showAccountResult";
import { PASSWORD_HINT, isStaffRole, isValidPassword, passwordReset } from "../lib/auth";

export const login = async (email, password) => {
  let data, error;
  try {
    const result = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    data = result.data;
    error = result.error;
  } catch (err) {
    const msg = err?.message || "";
    if (msg.toLowerCase().includes("fetch") || msg.toLowerCase().includes("network")) {
      const url = import.meta.env.VITE_SUPABASE_URL;
      throw new Error(
        "Cannot reach Supabase. Check: (1) .env has VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, " +
        "(2) URL is correct (e.g. https://xxxx.supabase.co), (3) restart dev server after changing .env. " +
        (url ? `Current URL: ${url}` : "No VITE_SUPABASE_URL set.")
      );
    }
    throw err;
  }

  if (error) {
    throw new Error(error.message || "Invalid email or password");
  }

  const session = data.session;
  if (!session) throw new Error("No session returned");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, email, first_name, last_name, role, avatar_url")
    .eq("id", session.user.id)
    .maybeSingle();

  const role = profile?.role;
  if (profileError || !isStaffRole(role)) {
    await supabase.auth.signOut({ scope: "local" });
    throw new Error(
      profileError
        ? "Your account could not be checked. Please try again."
        : "This space is for teachers and administrators. Please use the mobile app."
    );
  }

  return {
    token: session.access_token,
    user: session.user,
    role,
  };
};

/**
 * Create a new user (auth + profile). Only callable by an admin; use the create-user Edge Function.
 * When a profile is created, the DB trigger creates the profile row from auth user metadata.
 */
export const createUserAsAdmin = async ({
  email,
  firstName,
  lastName,
  role,
  language,
  avatar,
  phone,
  vocation,
  testimony,
  journey,
}) => {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) {
    throw new Error("You must be logged in to create users. Please log in again.");
  }

  // Use a fresh token so the gateway accepts the JWT (avoids 401 Invalid JWT)
  const { data: { session: freshSession }, error: refreshError } =
    await supabase.auth.refreshSession({ refresh_token: session.refresh_token });
  if (refreshError) {
    throw new Error("Session expired or invalid. Please log in again.");
  }
  const token = freshSession?.access_token ?? session.access_token;
  if (!token) {
    throw new Error("No session token. Please log in again.");
  }

  const { data, error } = await supabase.functions.invoke("create-user", {
    body: {
      email,
      first_name: firstName,
      last_name: lastName,
      role: role || "teacher",
      language: language || "fr",
      phone: phone || null,
      vocation: vocation || null,
      testimony: testimony || null,
      journey: journey || null,
    },
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (error) {
    // Parse response body from Edge Function (401/403/400 etc.)
    let body = {};
    if (error instanceof FunctionsHttpError && error.context && typeof error.context.json === "function") {
      try {
        body = await error.context.json();
      } catch {
        // ignore
      }
    }
    const msg = body.detail || body.error || error.message;
    const status = error.context?.status ?? 0;
    const is401 = status === 401;
    const hint = is401
      ? " Log out, log in again, then retry. If it persists: ensure .env (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) matches the project where the create-user Edge Function is deployed, and in Supabase Dashboard → Edge Functions → create-user → disable 'Verify JWT' so the function validates the token itself."
      : "";
    throw new Error((msg || "Failed to create user") + hint);
  }

  if (data?.error) {
    throw new Error(data.detail || data.error);
  }

  if (data?.id) showAccountResult(email, data);

  const userId = data?.id;
  // The database creates every new account as a student or library user; an admin grants other roles.
  if (userId) {
    const wanted = role || "teacher";
    const { data: saved, error: roleError } = await supabase
      .from("profiles")
      .update({ role: wanted })
      .eq("id", userId)
      .select("role")
      .maybeSingle();
    if (roleError || saved?.role !== wanted) {
      throw new Error(`Account created, but its role was not set: ${roleError?.message ?? "please edit the user"}`);
    }
  }
  if (userId && avatar && typeof avatar.name === "string") {
    const fileExt = avatar.name.split(".").pop();
    const fileName = `${userId}/avatar.${fileExt}`;
    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(fileName, avatar, { upsert: true });

    if (!uploadError) {
      const { data: urlData } = supabase.storage
        .from("avatars")
        .getPublicUrl(fileName);
      await supabase
        .from("profiles")
        .update({ avatar_url: urlData.publicUrl })
        .eq("id", userId);
    }
  }

  return data;
};

/** Sets a new password for someone else. Admin only: the Edge Function checks it. */
export const setUserPassword = async (userId, password) => {
  if (!isValidPassword(password)) throw new Error(`Password: ${PASSWORD_HINT}`);
  const { error } = await supabase.functions.invoke("set-user-password", {
    body: { user_id: userId, password },
  });
  if (error) {
    const body = error instanceof FunctionsHttpError ? await error.context.json().catch(() => ({})) : {};
    throw new Error(body.error || error.message);
  }
};

export const updatePassword = async (email, password) => {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);
};

export const sendPasswordResetOtp = async (email) => {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/forgot-password/verify`,
  });

  if (error?.status === 429) {
    throw new Error("A code was requested a moment ago. Please wait a minute and try again.");
  }

  // Never say whether the account exists: only connection and server problems are reported.
  if (error && (!error.status || error.status >= 500)) {
    throw new Error("The code could not be sent. Please try again later.");
  }
};

export const verifyPasswordResetOtp = async (email, token) => {
  passwordReset.active = true;
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.trim(),
    token: token.trim(),
    type: "recovery",
  });

  if (error) {
    passwordReset.active = false;
    throw new Error(error.message || "Invalid OTP");
  }

  if (!data?.session) {
    throw new Error("OTP verification failed. No session returned.");
  }

  // Checked only once the person has proved the mailbox is theirs.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.session.user.id)
    .maybeSingle();
  if (!isStaffRole(profile?.role)) {
    await supabase.auth.signOut({ scope: "local" });
    passwordReset.active = false;
    throw new Error("Students and library members reset their password in the app.");
  }
};

export const resetPasswordWithOtp = async (newPassword) => {
  // Choosing a password here also ends the "change it at first sign-in" requirement.
  const { error } = await supabase.auth.updateUser({
    password: newPassword,
    data: { must_change_password: false },
  });

  if (error) {
    throw new Error(error.message || "Failed to reset password");
  }

  await supabase.auth.signOut();
  passwordReset.active = false;
};
