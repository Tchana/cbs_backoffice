/**
 * Shared auth/role helpers. Admins must be able to perform all CRUD in the app;
 * use isAdmin() to gate Add/Edit/Delete and admin-only pages.
 */

export function getStoredRole() {
  try {
    const raw = localStorage.getItem("role");
    const role = raw ? JSON.parse(raw) : null;
    return typeof role === "string" ? role.toLowerCase() : role;
  } catch {
    return null;
  }
}

export function isAdmin() {
  return getStoredRole() === "admin";
}

/** While true, the session opened by the emailed code does not log the person in. */
export const passwordReset = { active: false };

export const PASSWORD_HINT =
  "At least 8 characters, with an uppercase letter, a lowercase letter, a digit and a symbol (@ $ # ! % * ? & _).";

/** The installed mobile app refuses to sign in with a password that does not follow this rule. */
export function isValidPassword(password) {
  return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$#!%*?&_])[A-Za-z\d@#$!%*?&_].{7,}$/.test(password ?? "")
    && password === password.trim();
}

/** Only these roles may use the backoffice. */
export function isStaffRole(role) {
  return ["admin", "teacher"].includes(String(role ?? "").trim().toLowerCase());
}

/** Teachers change only the content of their own courses. The database enforces it; this hides the buttons. */
export function canManageCourse(course) {
  return isAdmin() || (Boolean(course?.teacher_id) && course.teacher_id === localStorage.getItem("userId"));
}
