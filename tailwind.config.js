import colors from "tailwindcss/colors";
import plugin from "tailwindcss/plugin";
import { DARK, LIGHT, forLightPage, themeColor } from "./src/constants/colors.js";

// Colours that mean something (error, done, warning...), from Tailwind's own scales.
const STATUS = ["red", "green", "amber", "emerald", "yellow", "sky"];
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const channels = (hex) => hex.match(/\w\w/g).map((h) => parseInt(h, 16)).join(" ");

const variables = (theme, light) => {
    const scales = { gray: theme.gray, primary: theme.primary, gold: theme.gold };
    // Status text in the 400 shade needs to be a step deeper than gold to read on white.
    for (const name of STATUS) scales[name] = light ? { ...forLightPage(colors[name]), 400: colors[name][700] } : colors[name];

    const out = { "color-scheme": light ? "light" : "dark", "--strong": channels(theme.strong) };
    for (const [name, scale] of Object.entries(scales))
        for (const shade of SHADES)
            if (scale[shade]) out[`--${name}-${shade}`] = channels(scale[shade]);
    theme.chart.forEach((hex, i) => (out[`--chart-${i + 1}`] = channels(hex)));
    const [track, thumb, hover] = theme.scrollbar.map(channels);
    Object.assign(out, {
        "--scrollbar-track": `rgb(${track})`,
        "--scrollbar-thumb": `rgb(${thumb})`,
        "--scrollbar-thumb-hover": `rgb(${hover})`,
    });
    return out;
};

const scale = (name) =>
    Object.fromEntries(SHADES.map((shade) => [shade, themeColor(`${name}-${shade}`, "<alpha-value>")]));

/** @type {import('tailwindcss').Config} */
const themes = {
    content: [
        "./src/**/*.{js,jsx,ts,tsx}",
    ],
    theme: {
        extend: {
            fontFamily: {
                sans: ['Poppins'],
                serif: ['Poppins'],
                mono: ['Poppins'],
            },
            colors: {
                // The names the screens already use now mean theme colours.
                gray: scale("gray"),
                primary: scale("primary"),
                indigo: scale("gold"),
                blue: scale("gold"),
                purple: scale("gold"),
                ...Object.fromEntries(STATUS.map((name) => [name, scale(name)])),
                // Headings and values: white in dark mode, dark brown in light mode.
                strong: themeColor("strong", "<alpha-value>"),
                secondary: {
                    50: '#F5F4F4',
                    100: '#EBE9E9',
                    200: '#D7D3D3',
                    300: '#C3BDBC',
                    400: '#AFA7A6',
                    500: '#291F1E',
                    600: '#211918',
                    700: '#191312',
                    800: '#110D0C',
                    900: '#090706',
                },
                accent: {
                    50: '#F5F7F3',
                    100: '#EBEFE7',
                    200: '#D7DFCF',
                    300: '#C3CFB7',
                    400: '#AFBF9F',
                    500: '#C4D6B0',
                    600: '#B0C69C',
                    700: '#9CB688',
                    800: '#88A674',
                    900: '#749660',
                },
            },
        },
    },
    plugins: [
        plugin(({ addBase, addVariant }) => {
            // .theme-dark keeps a part of a light page dark (the sidebar).
            addBase({
                ":root, .theme-dark": variables(DARK, false),
                ':root[data-theme="light"]': variables(LIGHT, true),
            });
            addVariant("light", ':root[data-theme="light"] &');
        }),
    ],
}

// The font-family for the entire project is controlled by the FONT_FAMILY variable in src/constants/font.js
// To change the font globally, update that variable and ensure this config matches.

export default themes
