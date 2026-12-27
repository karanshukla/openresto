import { useWindowDimensions } from "react-native";
import { BREAKPOINTS } from "@/constants/breakpoints";

/** Whether the admin is showing its phone layout: a tab bar, and only the screens a shift needs. */
export function useAdminPhone(): boolean {
  return useWindowDimensions().width < BREAKPOINTS.adminPhone;
}
