import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { getTheme, setTheme } from "../../theme";

const ThemeToggle = ({ className = "" }) => {
  const [theme, setCurrent] = useState(getTheme);
  const next = theme === "dark" ? "light" : "dark";
  const Icon = theme === "dark" ? Sun : Moon;

  return (
    <button
      type="button"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={() => {
        setTheme(next);
        setCurrent(next);
      }}
      className={`rounded-lg p-2 text-indigo-400 transition-colors hover:bg-gray-700 ${className}`}
    >
      <Icon size={20} />
    </button>
  );
};

export default ThemeToggle;
