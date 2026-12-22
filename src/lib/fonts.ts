/**
 * Every typeface on the site. This file only makes them available; src/styles/type.css
 * decides which set is in use (<html data-font>) and how each role is set.
 *
 * preload is off for all of them on purpose: Next preloads per page, not per person, so it
 * would send the default set to a student who picked another. Without it the browser fetches
 * only the faces the page really uses.
 */
import {
  Andika,
  Atkinson_Hyperlegible_Mono,
  Atkinson_Hyperlegible_Next,
  B612,
  Boogaloo,
  Caveat,
  Quattrocento,
  Source_Sans_3,
} from "next/font/google";
import localFont from "next/font/local";

// BOOKISH, the default: Roman capitals as if carved in stone, over a plain sans with equal-width figures.
const quattrocento = Quattrocento({ weight: "700", variable: "--font-quattrocento", preload: false });
const source = Source_Sans_3({ variable: "--font-source", preload: false });
// ENGINEERED: squared instrument letters with a contrast axis; B612 was drawn for Airbus cockpit screens.
const science = localFont({
  src: "../fonts/science-gothic.woff2",
  weight: "400 900",
  declarations: [{ prop: "font-stretch", value: "80% 150%" }],
  variable: "--font-science",
  preload: false,
});
const b612 = B612({ weight: ["400", "700"], variable: "--font-b612", preload: false });
// FRIENDLY: brush lettering from 1960s record sleeves, over a face drawn for people learning to read.
const boogaloo = Boogaloo({ weight: "400", variable: "--font-boogaloo", preload: false });
const andika = Andika({ weight: ["400", "700"], variable: "--font-andika", preload: false });
// READABLE: drawn by the Braille Institute so look-alike characters can't be confused.
const atkinson = Atkinson_Hyperlegible_Next({ variable: "--font-atkinson", preload: false });
// Code, in every set. (B612 Mono was tried: its round brackets look like square ones.)
const atkinsonMono = Atkinson_Hyperlegible_Mono({ variable: "--font-atkinson-mono", preload: false });
// Handwriting, only inside drawn illustrations.
const caveat = Caveat({ variable: "--font-caveat", preload: false });

/** For <html className>: defines one --font-* variable per face. */
export const fontVariables = [quattrocento, source, science, b612, boogaloo, andika, atkinson, atkinsonMono, caveat]
  .map((f) => f.variable)
  .join(" ");
