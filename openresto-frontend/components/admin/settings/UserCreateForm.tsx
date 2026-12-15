import { useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { ASSIGNABLE_ROLES, ROLES, roleDisplayLabel, type AssignableRole } from "@/constants/roles";
import { isValidEmail } from "@/utils/validation";
import { adminCreateUser, type AdminUserDto } from "@/api/users";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./UsersCard.styles";

export const MIN_USER_PASSWORD_LENGTH = 6;

interface NewUserState {
  email: string;
  displayName: string;
  password: string;
  role: AssignableRole;
}

const emptyNewUser = (): NewUserState => ({
  email: "",
  displayName: "",
  password: "",
  role: ROLES.manager,
});

export function UserCreateForm({
  busy,
  onSetBusy,
  onError,
  onCreated,
  onCancel,
  borderColor,
  mutedColor,
  primaryColor,
}: {
  busy: boolean;
  onSetBusy: (busy: boolean) => void;
  onError: (message: string) => void;
  onCreated: (user: AdminUserDto) => void;
  onCancel: () => void;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
}) {
  const { t } = useTranslation();
  const [newUser, setNewUser] = useState<NewUserState>(emptyNewUser());

  const handleCreate = async () => {
    const email = newUser.email.trim();
    if (!isValidEmail(email)) {
      onError(t("admin.settings.users.invalidEmail"));
      return;
    }
    if (newUser.password.length < MIN_USER_PASSWORD_LENGTH) {
      onError(t("admin.settings.users.passwordTooShort", { min: MIN_USER_PASSWORD_LENGTH }));
      return;
    }

    onSetBusy(true);
    const result = await adminCreateUser({
      email,
      password: newUser.password,
      displayName: newUser.displayName.trim() || undefined,
      role: newUser.role,
    });
    onSetBusy(false);

    if (!result.ok) {
      onError(result.message);
      return;
    }
    setNewUser(emptyNewUser());
    onCreated(result.user);
  };

  return (
    <View style={settingsStyles.addForm}>
      <View style={settingsStyles.fieldRow}>
        <View style={[settingsStyles.field, settingsStyles.fieldFlex]}>
          <ThemedText style={settingsStyles.fieldLabel}>
            {t("admin.settings.users.emailLabel")}
          </ThemedText>
          <Input
            value={newUser.email}
            onChangeText={(email) => setNewUser((s) => ({ ...s, email }))}
            placeholder="colleague@restaurant.com"
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>
        <View style={[settingsStyles.field, settingsStyles.fieldFlex]}>
          <ThemedText style={settingsStyles.fieldLabel}>
            {t("admin.settings.users.displayNameLabel")}
          </ThemedText>
          <Input
            value={newUser.displayName}
            onChangeText={(displayName) => setNewUser((s) => ({ ...s, displayName }))}
            placeholder={t("admin.settings.users.displayNamePlaceholder")}
          />
        </View>
      </View>
      <View style={settingsStyles.field}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.users.temporaryPasswordLabel")}
        </ThemedText>
        <Input
          value={newUser.password}
          onChangeText={(password) => setNewUser((s) => ({ ...s, password }))}
          secureTextEntry
          placeholder="••••••••"
        />
      </View>
      <View style={settingsStyles.field}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.users.roleFieldLabel")}
        </ThemedText>
        <View style={styles.roleChoices}>
          {ASSIGNABLE_ROLES.map((role) => {
            const selected = newUser.role === role;
            return (
              <Pressable
                key={role}
                onPress={() => setNewUser((s) => ({ ...s, role }))}
                accessibilityRole="button"
                accessibilityLabel={t("admin.settings.users.newUserRoleLabel", {
                  role: roleDisplayLabel(role, t),
                })}
                accessibilityState={{ selected }}
                style={[styles.roleChoice, { borderColor: selected ? primaryColor : borderColor }]}
              >
                <ThemedText
                  style={[styles.roleChoiceText, { color: selected ? primaryColor : mutedColor }]}
                >
                  {roleDisplayLabel(role, t)}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>
      <ButtonRow style={settingsStyles.formActions}>
        <Button
          variant="secondary"
          tone="neutral"
          size="md"
          onPress={() => {
            setNewUser(emptyNewUser());
            onCancel();
          }}
        >
          {t("common.actions.cancel")}
        </Button>
        <Button
          size="md"
          icon="add"
          onPress={handleCreate}
          loading={busy}
          accessibilityLabel={t("admin.settings.users.addThisUserLabel")}
        >
          {busy ? t("common.status.adding") : t("admin.settings.users.add")}
        </Button>
      </ButtonRow>
    </View>
  );
}
