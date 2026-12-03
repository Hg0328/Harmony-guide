import type { Melody } from "@/lib/types";
import { frereJacques } from "./frere-jacques";
import { maryHadALittleLamb } from "./mary-had-a-little-lamb";
import { odeToJoy } from "./ode-to-joy";
import { rowYourBoat } from "./row-your-boat";
import { twinkleTwinkle } from "./twinkle-twinkle";

/** Public-domain songs only (docs/ARCHITECTURE.md). */
export const songLibrary: readonly Melody[] = [
  twinkleTwinkle,
  odeToJoy,
  frereJacques,
  rowYourBoat,
  maryHadALittleLamb,
];
