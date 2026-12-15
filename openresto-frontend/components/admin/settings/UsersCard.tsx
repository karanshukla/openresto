import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useAppTheme } from "@/hooks/use-app-theme";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { useAuth } from "@/context/AuthContext";
import { ASSIGNABLE_ROLES, roleDisplayLabel, type AssignableRole } from "@/constants/roles";
import {
  adminListUsers,
  adminResetUserPassword,
  adminSetUserActive,
  adminUpdateUserRole,
  type AdminUserDto,
  type UserMutationResult,
} from "@/api/users";
import { styles as settingsStyles } from "./settings.styles";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { UserRow } from "./UserRow";
import { MIN_USER_PASSWORD_LENGTH, UserCreateForm } from "./UserCreateForm";
import { styles } from "./UsersCard.styles";

/**
 * Owner-only management of the other admin accounts. Rendered behind `useCan("manage:users")`
 * so a Manager never sees a control the API would refuse — but the server is still the
 * authority, and every rejection it sends (last-Owner, duplicate email) is surfaced verbatim
 * rather than being second-guessed here.
 */
export function UsersCard({
  borderColor,
  mutedColor,
  cardBg,
}: {
  borderColor: string;
  mutedColor: string;
  cardBg: string;
}) {
  const { t } = useTranslation();
  const { isDark, primaryColor } = useAppTheme();
  const { user: currentUser } = useAuth();
  const surface2 = isDark ? "#252729" : "#f9fafb";

  const [users, setUsers] = useState<AdminUserDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = usePersistedState("settings:users:expanded", true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [resetForId, setResetForId] = useState<number | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    adminListUsers().then((list) => {
      // An empty list and a failed request both render as "no accounts", which is never true
      // — the caller is signed in — so say which one happened.
      if (list) setUsers(list);
      else setMsg({ text: t("admin.settings.users.loadFailed"), ok: false });
      setLoading(false);
    });
    // Runs once on mount only — `t`'s identity is stable across a locale switch, and
    // re-running this fetch on every language change would be a wasted round trip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Every mutation returns the updated row, so the list is patched in place rather than refetched.
  const applyResult = useCallback((result: UserMutationResult, successText: string): boolean => {
    if (!result.ok) {
      setMsg({ text: result.message, ok: false });
      return false;
    }
    setUsers((prev) => prev.map((u) => (u.id === result.user.id ? result.user : u)));
    setMsg({ text: successText, ok: true });
    return true;
  }, []);

  const handleRoleChange = async (target: AdminUserDto, role: AssignableRole) => {
    setBusy(true);
    const result = await adminUpdateUserRole(target.id, role);
    setBusy(false);
    applyResult(
      result,
      t("admin.settings.users.roleChangedMessage", {
        email: target.email,
        role: roleDisplayLabel(role, t),
      })
    );
  };

  const handleActiveToggle = async (target: AdminUserDto) => {
    setBusy(true);
    const result = await adminSetUserActive(target.id, !target.isActive);
    setBusy(false);
    applyResult(
      result,
      target.isActive
        ? t("admin.settings.users.deactivatedMessage", { email: target.email })
        : t("admin.settings.users.reactivatedMessage", { email: target.email })
    );
  };

  const handleResetPassword = async (target: AdminUserDto) => {
    if (resetPassword.length < MIN_USER_PASSWORD_LENGTH) {
      setMsg({
        text: t("admin.settings.users.passwordTooShort", { min: MIN_USER_PASSWORD_LENGTH }),
        ok: false,
      });
      return;
    }
    setBusy(true);
    const result = await adminResetUserPassword(target.id, resetPassword);
    setBusy(false);
    if (
      applyResult(result, t("admin.settings.users.passwordResetMessage", { email: target.email }))
    ) {
      setResetForId(null);
      setResetPassword("");
    }
  };

  const isSelf = (u: AdminUserDto) => currentUser?.id === u.id;

  /**
   * The role picker below the row already states the current role, so the badge is only
   * worth its space where no picker is offered: your own row, and the legacy `Admin` claim
   * that no picker option matches.
   */
  const showsRoleBadge = (u: AdminUserDto) =>
    isSelf(u) || !ASSIGNABLE_ROLES.some((r) => r.toLowerCase() === u.role.toLowerCase());

  return (
    <View
      style={[settingsStyles.secCard, { backgroundColor: cardBg, borderColor }]}
      testID="users-card"
    >
      <AccordionCardHeader
        icon="people-outline"
        title={t("admin.settings.users.title")}
        subtitle={
          loading
            ? t("common.status.loading")
            : t("admin.settings.users.subtitle", { count: users.length })
        }
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />

      <AnimatedAccordion expanded={expanded}>
        <View style={[settingsStyles.secForm, { borderTopColor: borderColor, gap: 12 }]}>
          {loading ? (
            <ActivityIndicator color={primaryColor} />
          ) : (
            <View style={styles.list}>
              {users.map((u) => (
                <UserRow
                  key={u.id}
                  user={u}
                  isSelf={isSelf(u)}
                  showsRoleBadge={showsRoleBadge(u)}
                  busy={busy}
                  resetOpen={resetForId === u.id}
                  resetPassword={resetPassword}
                  onChangeResetPassword={setResetPassword}
                  onToggleReset={() => {
                    setMsg(null);
                    setResetPassword("");
                    setResetForId((id) => (id === u.id ? null : u.id));
                  }}
                  onCancelReset={() => setResetForId(null)}
                  onSubmitReset={() => handleResetPassword(u)}
                  onRoleChange={(role) => handleRoleChange(u, role)}
                  onActiveToggle={() => handleActiveToggle(u)}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                  primaryColor={primaryColor}
                  surface2={surface2}
                />
              ))}

              {msg && (
                <ThemedText style={msg.ok ? settingsStyles.successText : settingsStyles.errorText}>
                  {msg.text}
                </ThemedText>
              )}

              {showAddForm ? (
                <UserCreateForm
                  busy={busy}
                  onSetBusy={setBusy}
                  onError={(text) => setMsg({ text, ok: false })}
                  onCreated={(user) => {
                    setUsers((prev) => [...prev, user]);
                    setMsg({
                      text: t("admin.settings.users.createdMessage", { email: user.email }),
                      ok: true,
                    });
                    setShowAddForm(false);
                  }}
                  onCancel={() => {
                    setShowAddForm(false);
                    setMsg(null);
                  }}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                  primaryColor={primaryColor}
                />
              ) : (
                <ButtonRow align="start">
                  <Button
                    size="md"
                    icon="add"
                    onPress={() => {
                      setShowAddForm(true);
                      setMsg(null);
                    }}
                  >
                    {t("admin.settings.users.addUser")}
                  </Button>
                </ButtonRow>
              )}
            </View>
          )}
        </View>
      </AnimatedAccordion>
    </View>
  );
}
