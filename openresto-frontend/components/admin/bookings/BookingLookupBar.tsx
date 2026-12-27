import { useEffect, useRef } from "react";
import { TextInput, View, type TextInputInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { registerFocusTarget, unregisterFocusTarget } from "@/utils/focusRegistry";
import { theme } from "@/theme/theme";

export type LookupStatus = "idle" | "not_found" | "multiple";

export interface BookingLookupBarProps {
  query: string;
  loading: boolean;
  status: LookupStatus;
  onQueryChange: (text: string) => void;
  onSubmit: () => void;
  borderColor: string;
  inputBg: string;
  textColor: string;
  placeholderColor: string;
  primaryColor: string;
}

/**
 * Email/reference lookup input + Find button + status messages. Owns the admin's
 * `admin-lookup` focus target, which the "/" shortcut routes here to reach.
 */
export function BookingLookupBar({
  query,
  loading,
  status,
  onQueryChange,
  onSubmit,
  borderColor,
  inputBg,
  textColor,
  placeholderColor,
  primaryColor,
}: BookingLookupBarProps) {
  const { t } = useTranslation();
  const inputRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    registerFocusTarget("admin-lookup", inputRef);
    return () => unregisterFocusTarget("admin-lookup");
  }, []);

  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <TextInput
          ref={inputRef}
          style={[
            {
              height: theme.formSizes.inputSmHeight,
              paddingHorizontal: theme.formSizes.inputPaddingH,
              fontSize: 13,
              borderRadius: theme.formSizes.inputBorderRadius,
              borderWidth: 1,
              borderColor,
              backgroundColor: inputBg,
              color: textColor,
              flex: 1,
              minWidth: 180,
            },
          ]}
          placeholder={t("admin.bookings.lookup.placeholder")}
          placeholderTextColor={placeholderColor}
          value={query}
          onChangeText={onQueryChange}
          autoCapitalize="none"
          returnKeyType="search"
          onSubmitEditing={onSubmit}
        />
        <Button
          size="md"
          icon="search-outline"
          onPress={onSubmit}
          disabled={loading || !query.trim()}
          loading={loading}
          accessibilityLabel={t("admin.bookings.lookup.findLabel")}
        >
          {t("admin.bookings.lookup.find")}
        </Button>
      </View>

      {status === "not_found" && (
        <ThemedText style={{ fontSize: 12, color: theme.colors.error, marginTop: -4 }}>
          {t("admin.bookings.lookup.notFound")}
        </ThemedText>
      )}
      {status === "multiple" && (
        <ThemedText style={{ fontSize: 12, color: primaryColor, marginTop: -4 }}>
          {t("admin.bookings.lookup.showingAllMatches")}
        </ThemedText>
      )}
    </>
  );
}
