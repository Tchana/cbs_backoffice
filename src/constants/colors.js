// The school's colours: logo brown, gold and cream, in a dark and a light version.
// tailwind.config.js turns these into CSS variables, so screens only use class
// names (bg-gray-800, text-strong...) and follow the theme by themselves.

/** Buttons, links and focus rings. In dark mode 300-400 read as text, 500+ carry white text. */
export const GOLD = {
  50: "#FEF8E7",
  100: "#FCEDC0",
  200: "#F9DF8F",
  300: "#F5D06A",
  400: "#F0C040",
  500: "#A87612",
  600: "#8F620F",
  700: "#764F0C",
  800: "#5A3D0C",
  900: "#3D2908",
  950: "#241804",
};

/**
 * Turns a scale over for a light page: pale fills become deep ones and the other
 * way round. 500-700 stay put because solid buttons with white text use them.
 */
export const forLightPage = (s) => ({
  50: s[950], 100: s[900], 200: s[800], 300: s[700], 400: s[600],
  500: s[500], 600: s[600], 700: s[700],
  800: s[200], 900: s[100], 950: s[50],
});

export const DARK = {
  // Warm browns in place of Tailwind's greys (page, cards, borders, text).
  gray: {
    50: "#FBF8F4", 100: "#F5EFE6", 200: "#EADFD0", 300: "#D9CAB6", 400: "#B39F87",
    500: "#8A765F", 600: "#5E4A36", 700: "#433120", 800: "#2C1E12", 900: "#1C120A",
    950: "#120B05",
  },
  // The logo brown: sidebar, page header and summary cards.
  primary: {
    50: "#F5EFE6", 100: "#EADFD0", 200: "#D2BDA0", 300: "#A98B65", 400: "#7A5730",
    500: "#4A2C0A", 600: "#5C3A14", 700: "#311D07", 800: "#241505", 900: "#180E03",
  },
  gold: GOLD,
  strong: "#FFFFFF",
  chart: ["#F0C040", "#C9762B", "#E9DCC3", "#8FA65A", "#C2604A"],
  scrollbar: ["#1C120A", "#5E4A36", "#8A765F"],
};

export const LIGHT = {
  gray: {
    50: "#160E06", 100: "#241709", 200: "#34271A", 300: "#4A3A28", 400: "#6B5841",
    500: "#7F6B54", 600: "#D3C3AC", 700: "#EDE3D5", 800: "#FFFFFF", 900: "#FAF5EE",
    950: "#F3EADC",
  },
  primary: {
    50: "#2A1608", 100: "#3D2408", 200: "#4A2C0A", 300: "#6B5841", 400: "#A98B65",
    500: "#FFFFFF", 600: "#E5D9C8", 700: "#D3C3AC", 800: "#C4B096", 900: "#E5D9C8",
  },
  gold: forLightPage(GOLD),
  strong: "#241709",
  chart: ["#A87612", "#C9762B", "#5C3A14", "#6B8A3A", "#B04A36"],
  scrollbar: ["#F3EADC", "#D3C3AC", "#B39F87"],
};

/** A theme colour for places that need a value rather than a class (charts). */
export const themeColor = (name, alpha = 1) => `rgb(var(--${name}) / ${alpha})`;

/** Series colours that stay apart from one another in both themes. */
export const CHART_COLORS = [1, 2, 3, 4, 5].map((n) => themeColor(`chart-${n}`));
