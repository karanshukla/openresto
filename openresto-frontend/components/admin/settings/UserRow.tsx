import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { RowTextButton } from "@/components/common/RowTextButton";
import { ASSIGNABLE_ROLES, roleDisplayLabel, type AssignableRole } from "@/constants/roles";
import type { AdminUserDto } from "@/api/users";
import { theme } from "@/theme/theme";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./UsersCard.styles";

export function UserRow({
  user,
  isSelf,
  showsRoleBadge,
  busy,
  resetOpen,
  resetPassword,
  onChangeResetPassword,
  onToggleReset,
  onCancelReset,
  onSubmitReset,
  onRoleChange,
  onActiveToggle,
  borderColor,
  mutedColor,
  primaryColor,
  surface2,
}: {
  user: AdminUserDto;
  isSelf: boolean;
  showsRoleBadge: boolean;
  busy: boolean;
  resetOpen: boolean;
  resetPassword: string;
  onChangeResetPassword: (value: string) => void;
  onToggleReset: () => void;
  onCancelReset: () => void;
  onSubmitReset: () => void;
  onRoleChange: (role: AssignableRole) => void;
  onActiveToggle: () => void;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  surface2: string;
}) {
  const { t } = useTranslation();

  return (
    <View>
      <View
        style={[
          settingsStyles.tile,
          styles.userTile,
          { backgroundColor: surface2, borderColor },
          !user.isActive && styles.inactiveRow,
        ]}
        testID={`user-row-${user.id}`}
      >
        <View style={settingsStyles.tileCopy}>
          <ThemedText style={settingsStyles.tileTitle}>{user.displayName ?? user.email}</ThemedText>
          {user.displayName && (
            <ThemedText style={[settingsStyles.tileSub, { color: mutedColor }]}>
              {user.email}
            </ThemedText>
          )}
          {(showsRoleBadge || !user.isActive) && (
            <View style={styles.rowMeta}>
              {showsRoleBadge && (
                <View style={[styles.badge, { backgroundColor: `${primaryColor}14` }]}>
                  <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                    {roleDisplayLabel(user.role, t)}
                  </ThemedText>
                </View>
              )}
              {!user.isActive && (
                <View style={[styles.badge, { backgroundColor: `${theme.colors.error}22` }]}>
                  <ThemedText style={[styles.badgeText, { color: theme.colors.error }]}>
                    {t("admin.settings.users.deactivatedBadge")}
                  </ThemedText>
                </View>
              )}
            </View>
          )}
          {isSelf && (
            <ThemedText style={[styles.selfNote, { color: mutedColor }]}>
              {t("admin.settings.users.selfNote")}
            </ThemedText>
          )}
          {/* Your own role is shown as the badge above but not offered as a
              control: the server refuses a self-role-change for the same reason
              it refuses a self-deactivation. */}
          {!isSelf && (
            <View style={styles.roleField}>
              <ThemedText style={[styles.roleFieldLabel, { color: mutedColor }]}>
                {t("admin.settings.users.roleFieldLabel")}
              </ThemedText>
              <View style={styles.roleChoices}>
                {ASSIGNABLE_ROLES.map((role) => {
                  const selected = user.role.toLowerCase() === role.toLowerCase();
                  return (
                    <Pressable
                      key={role}
                      disabled={busy || selected}
                      onPress={() => onRoleChange(role)}
                      accessibilityRole="radio"
                      accessibilityLabel={t("admin.settings.users.makeRoleLabel", {
                        email: user.email,
                        role: roleDisplayLabel(role, t),
                      })}
                      accessibilityState={{ checked: selected, disabled: busy }}
                      style={[
                        styles.roleChoice,
                        { borderColor: selected ? primaryColor : borderColor },
                      ]}
                    >
                      <ThemedText
                        style={[
                          styles.roleChoiceText,
                          { color: selected ? primaryColor : mutedColor },
                        ]}
                      >
                        {roleDisplayLabel(role, t)}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </View>
        <View style={styles.actions}>
          <RowTextButton
            label={t("admin.settings.users.resetPassword")}
            icon="key-outline"
            color={mutedColor}
            accessibilityLabel={t("admin.settings.users.resetPasswordLabel", {
              email: user.email,
            })}
            onPress={onToggleReset}
          />
          {!isSelf && (
            <RowTextButton
              label={
                user.isActive
                  ? t("admin.settings.users.deactivate")
                  : t("admin.settings.users.reactivate")
              }
              icon={user.isActive ? "ban-outline" : "checkmark-circle-outline"}
              color={user.isActive ? theme.colors.error : primaryColor}
              disabled={busy}
              accessibilityLabel={
                user.isActive
                  ? t("admin.settings.users.deactivateLabel", { email: user.email })
                  : t("admin.settings.users.reactivateLabel", { email: user.email })
              }
              onPress={onActiveToggle}
            />
          )}
        </View>
      </View>

      {resetOpen && (
        <View style={settingsStyles.addForm}>
          <View style={settingsStyles.field}>
            <ThemedText style={settingsStyles.fieldLabel}>
              {t("admin.settings.users.newPasswordLabel")}
            </ThemedText>
            <Input
              value={resetPassword}
              onChangeText={onChangeResetPassword}
              secureTextEntry
              placeholder="••••••••"
            />
            <ThemedText style={[settingsStyles.fieldHint, { color: mutedColor }]}>
              {t("admin.settings.users.resetPasswordHint", { email: user.email })}
            </ThemedText>
          </View>
          <ButtonRow style={settingsStyles.formActions}>
            <Button variant="secondary" tone="neutral" size="md" onPress={onCancelReset}>
              {t("common.actions.cancel")}
            </Button>
            <Button size="md" onPress={onSubmitReset} loading={busy}>
              {t("admin.settings.users.setPassword")}
            </Button>
          </ButtonRow>
        </View>
      )}
    </View>
  );
}
