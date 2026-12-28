import ThemeToggle from "../common/ThemeToggle";

/** Sign-in and password screens: the school's logo beside (on phones, above) the form. */
const AuthLayout = ({ title, subtitle, children }) => (
  <div className="flex min-h-screen w-full flex-col bg-gray-900 md:flex-row">
    <aside className="flex flex-col items-center justify-center gap-5 rounded-b-3xl border-[#F0C040] bg-gradient-to-br from-[#4A2C0A] to-[#1C0F05] px-8 py-10 text-center md:w-1/2 md:rounded-none md:border-r-8">
      <img src="/cbs-logo.png" alt="Center for Biblical Studies" className="w-48 max-w-full md:w-96" />
      <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[#F0C040]">Administration</p>
    </aside>
    <main className="relative flex flex-1 items-center justify-center px-6 py-10">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-sm">
        <h1 className="text-3xl font-bold text-gray-100">{title}</h1>
        <div className="mt-3 h-1 w-14 rounded bg-indigo-400" />
        {subtitle && <p className="mt-4 text-sm text-gray-400">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  </div>
);

export default AuthLayout;
