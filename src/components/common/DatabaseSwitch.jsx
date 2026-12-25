import { useEffect, useState } from "react";
import { DB_CHOICE_KEY, localDbAvailable, usingLocalDb } from "../../lib/supabase";

const reachable = async (url, key) => {
  try {
    const response = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, signal: AbortSignal.timeout(8000) });
    return response.ok;
  } catch {
    return false;
  }
};

const DatabaseSwitch = () => {
  const [online, setOnline] = useState(true);
  const [local, setLocal] = useState(true);

  useEffect(() => {
    if (!localDbAvailable) return;
    const env = import.meta.env;
    reachable(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY).then(setOnline);
    reachable(env.VITE_LOCAL_SUPABASE_URL, env.VITE_LOCAL_SUPABASE_ANON_KEY).then(setLocal);
  }, []);

  if (!localDbAvailable) return null;

  const choose = (choice) => {
    if ((choice === "local") === usingLocalDb) return;
    localStorage.setItem(DB_CHOICE_KEY, choice);
    // The other database has its own accounts, so the cached role must not carry over.
    ["auth", "authToken", "role", "course_list"].forEach((key) => localStorage.removeItem(key));
    window.location.assign("/login");
  };

  const option = (choice, label, up) => {
    const active = (choice === "local") === usingLocalDb;
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={() => choose(choice)}
        className={`rounded-full px-3 py-1 ${active ? "bg-indigo-600 text-white" : "text-gray-300 hover:text-white"}`}
      >
        {label}
        {!up && <span className="ml-1 text-red-300">(not responding)</span>}
      </button>
    );
  };

  return (
    <div className="fixed bottom-3 right-3 z-[100000] flex flex-col items-end gap-1 text-xs">
      {usingLocalDb && (
        <p className="rounded bg-amber-400 px-2 py-1 font-semibold text-gray-900">
          LOCAL DATABASE: changes here are not sent online
        </p>
      )}
      <div className="flex items-center gap-1 rounded-full border border-gray-600 bg-gray-900 p-1 shadow-lg">
        {option("online", "Online", online)}
        {option("local", "Local", local)}
      </div>
    </div>
  );
};

export default DatabaseSwitch;
