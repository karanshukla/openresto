import { type ReactNode } from "react";
import { View } from "react-native";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import type { IconName } from "@/components/common/Icon";
import { useAppTheme } from "@/hooks/use-app-theme";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { styles } from "./settings.styles";

/** A collapsible settings card that remembers, under `storageKey`, whether it was left open. */
export function SettingsCard({
  icon,
  title,
  subtitle,
  storageKey,
  children,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  storageKey: string;
  children: ReactNode;
}) {
  const { colors, primaryColor } = useAppTheme();
  const [expanded, setExpanded] = usePersistedState(storageKey, true);

  return (
    <View style={[styles.secCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <AccordionCardHeader
        icon={icon}
        title={title}
        subtitle={subtitle}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={colors.muted}
      />
      <AnimatedAccordion expanded={expanded}>
        <View style={[styles.secForm, { borderTopColor: colors.border }]}>{children}</View>
      </AnimatedAccordion>
    </View>
  );
}
