import { type ReactNode } from "react";
import { View } from "react-native";
import { ThemedText } from "@/components/themed-text";
import { useAppTheme } from "@/hooks/use-app-theme";
import { styles as sharedStyles } from "./settings.styles";
import { styles } from "./RestaurantInfoForm.styles";

/** One labelled control in a `fieldGrid`, with its hint underneath. */
export function GridField({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.gridField}>
      <ThemedText style={[sharedStyles.fieldLabel, { color: colors.muted }]}>{label}</ThemedText>
      {children}
      <ThemedText style={[styles.fieldHint, { color: colors.muted }]}>{hint}</ThemedText>
    </View>
  );
}
