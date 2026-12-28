import { BROWN, GOLD, LOGO_BROWN } from "./src/constants/colors.js";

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
                // The names the screens already use now mean brand colours.
                gray: BROWN,
                indigo: GOLD,
                blue: GOLD,
                purple: GOLD,
                primary: LOGO_BROWN,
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
    plugins: [],
}

// The font-family for the entire project is controlled by the FONT_FAMILY variable in src/constants/font.js
// To change the font globally, update that variable and ensure this config matches.

export default themes