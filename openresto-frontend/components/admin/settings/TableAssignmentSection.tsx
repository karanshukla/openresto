import { View } from "react-native";
import { useTranslation } from "react-i18next";
import Select from "@/components/common/Select";
import { GridField } from "./GridField";
import { SettingsCard } from "./SettingsCard";
import {
  GUESTS_CHOOSE_SECTION,
  GUESTS_CHOOSE_TABLE,
  OVERSIZE_OFF,
  getGuestsChooseOptions,
  getOversizeOptions,
} from "./restaurantInfoHelpers";
import { styles } from "./RestaurantInfoForm.styles";

/** How an online booking ends up on a table: who picks it, and how much bigger it may be. */
export function TableAssignmentSection({
  guestsChooseTable,
  onChangeGuestsChooseTable,
  maxTableOversizeSeats,
  onChangeMaxTableOversizeSeats,
}: {
  guestsChooseTable: boolean;
  onChangeGuestsChooseTable: (value: boolean) => void;
  maxTableOversizeSeats: number | null;
  onChangeMaxTableOversizeSeats: (value: number | null) => void;
}) {
  const { t } = useTranslation();

  return (
    <SettingsCard
      icon="shuffle-outline"
      title={t("admin.settings.restaurantInfo.tableAssignmentTitle")}
      subtitle={t("admin.settings.restaurantInfo.tableAssignmentSubtitle")}
      storageKey="locations:tableAssignment:expanded"
    >
      <View style={styles.fieldGrid}>
        <GridField
          label={t("admin.settings.restaurantInfo.guestsChooseLabel")}
          hint={t("admin.settings.restaurantInfo.guestsChooseHint")}
        >
          <Select
            accessibilityLabel={t("admin.settings.restaurantInfo.guestsChooseLabel")}
            options={getGuestsChooseOptions(t)}
            selectedValue={guestsChooseTable ? GUESTS_CHOOSE_TABLE : GUESTS_CHOOSE_SECTION}
            onSelect={(value) => onChangeGuestsChooseTable(value === GUESTS_CHOOSE_TABLE)}
          />
        </GridField>
        <GridField
          label={t("admin.settings.restaurantInfo.oversizeLabel")}
          hint={t("admin.settings.restaurantInfo.oversizeHint")}
        >
          <Select
            accessibilityLabel={t("admin.settings.restaurantInfo.oversizeLabel")}
            options={getOversizeOptions(t)}
            selectedValue={maxTableOversizeSeats ?? OVERSIZE_OFF}
            onSelect={(value) =>
              onChangeMaxTableOversizeSeats(value === OVERSIZE_OFF ? null : Number(value))
            }
          />
        </GridField>
      </View>
    </SettingsCard>
  );
}
