// Dark is the default; the choice is remembered on this computer.
const KEY = "cbs-theme";

export const getTheme = () => (localStorage.getItem(KEY) === "light" ? "light" : "dark");

export const setTheme = (theme) => {
  localStorage.setItem(KEY, theme);
  document.documentElement.dataset.theme = theme;
};
