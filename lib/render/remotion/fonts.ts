import { loadFont as anton } from "@remotion/google-fonts/Anton";
import { loadFont as bebas } from "@remotion/google-fonts/BebasNeue";
import { loadFont as inter } from "@remotion/google-fonts/Inter";
import { loadFont as montserrat } from "@remotion/google-fonts/Montserrat";
import { loadFont as poppins } from "@remotion/google-fonts/Poppins";

/** Caption fonts we support. Unknown names fall back to Montserrat. */
const FONTS: Record<string, () => { fontFamily: string; weight: string }> = {
  montserrat: () => ({ fontFamily: montserrat("normal", { weights: ["800"], subsets: ["latin"] }).fontFamily, weight: "800" }),
  inter: () => ({ fontFamily: inter("normal", { weights: ["800"], subsets: ["latin"] }).fontFamily, weight: "800" }),
  poppins: () => ({ fontFamily: poppins("normal", { weights: ["800"], subsets: ["latin"] }).fontFamily, weight: "800" }),
  "bebas neue": () => ({ fontFamily: bebas("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily, weight: "400" }),
  anton: () => ({ fontFamily: anton("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily, weight: "400" }),
};

const loaded = new Map<string, { fontFamily: string; weight: string }>();

export function useCaptionFont(name: string) {
  const key = FONTS[name.toLowerCase()] ? name.toLowerCase() : "montserrat";
  if (!loaded.has(key)) loaded.set(key, FONTS[key]());
  return loaded.get(key)!;
}

export const SUPPORTED_FONTS = ["Montserrat", "Inter", "Poppins", "Bebas Neue", "Anton"];
