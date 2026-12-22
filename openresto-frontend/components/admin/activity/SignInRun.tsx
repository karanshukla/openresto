import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { Icon } from "@/components/common/Icon";
import { roleDisplayLabel } from "@/constants/roles";
import type { AdminAuditEntryDto } from "@/api/audit";
import { actionIcon, actorName } from "@/utils/audit";
import { hexToRgba } from "@/utils/colors";
import { fmtTime } from "@/utils/formatters";
import { styles } from "./ActivityRow.styles";

/** Several sign-ins in a row by one person, as one line that opens to the entries themselves. */
export function SignInRun({
  entries,
  expanded,
  onToggle,
  isLast,
  borderColor,
  mutedColor,
  children,
}: {
  /** Newest first, at least two. */
  entries: AdminAuditEntryDto[];
  expanded: boolean;
  onToggle: () => void;
  isLast: boolean;
  borderColor: string;
  mutedColor: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const newest = entries[0];
  const oldest = entries[entries.length - 1];
  const title = t("admin.activity.signInRun", { count: entries.length });
  const meta = [
    actorName(newest),
    roleDisplayLabel(newest.actorRole, t),
    `${fmtTime(new Date(oldest.occurredAt))} – ${fmtTime(new Date(newest.occurredAt))}`,
  ].join(" · ");

  return (
    <View style={!isLast && { borderBottomWidth: 1, borderBottomColor: borderColor }}>
      <Pressable
        testID="activity-sign-in-run"
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${title}, ${meta}`}
        style={styles.row}
      >
        <View style={[styles.icon, { backgroundColor: hexToRgba(mutedColor, 0.1) }]}>
          <Icon name={actionIcon(newest.action)} size="lg" color={mutedColor} />
        </View>
        <View style={styles.body}>
          <ThemedText style={styles.primary}>{title}</ThemedText>
          <ThemedText style={[styles.meta, { color: mutedColor }]}>{meta}</ThemedText>
        </View>
        <Icon name={expanded ? "chevron-up" : "chevron-down"} size={15} color={mutedColor} />
      </Pressable>
      {expanded && (
        <View style={[styles.runEntries, { borderTopColor: borderColor }]}>{children}</View>
      )}
    </View>
  );
}
