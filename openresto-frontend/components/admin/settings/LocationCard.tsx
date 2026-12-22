import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import {
  RestaurantDto,
  TableDto,
  addSection,
  uploadLocationImage,
  deleteLocationImage,
} from "@/api/restaurants";
import { reorderSections } from "@/api/admin";
import { theme } from "@/theme/theme";
import { RestaurantInfoForm } from "./RestaurantInfoForm";
import { SectionBlock } from "./SectionBlock";
import { AddRow } from "./AddRow";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useDragReorder } from "@/hooks/use-drag-reorder";
import Button from "@/components/common/Button";
import { SettingsCard } from "./SettingsCard";
import type { LocationTab } from "./locationTabs";
import { styles, domStyles } from "./LocationCard.styles";
import { Icon } from "@/components/common/Icon";

export function LocationCard({
  restaurant,
  onSaved,
  onDragSpacerChange,
  upcomingBookingsCount = 0,
  isDark,
  borderColor,
  mutedColor,
  tab,
  onSelectTab,
  scheduleNotice,
  archiveCard,
}: {
  restaurant: RestaurantDto;
  onSaved: (patch: Partial<RestaurantDto>) => void;
  onDragSpacerChange?: (height: number) => void;
  /** Forwarded to the timezone warning; 0 keeps it hidden. */
  upcomingBookingsCount?: number;
  isDark: boolean;
  borderColor: string;
  mutedColor: string;
  tab: LocationTab;
  onSelectTab: (tab: LocationTab) => void;
  /** Forwarded to the Hours tab. */
  scheduleNotice?: ReactNode;
  /** Forwarded to the foot of the Details tab. */
  archiveCard?: ReactNode;
}) {
  const { t } = useTranslation();
  const { primaryColor } = useAppTheme();

  const [imgUploading, setImgUploading] = useState(false);
  const [imgMsg, setImgMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [reordering, setReordering] = useState(false);

  const handlePickImage = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        setImgMsg({ text: t("admin.settings.locationCard.imageTooLarge"), ok: false });
        return;
      }
      setImgUploading(true);
      setImgMsg(null);
      const url = await uploadLocationImage(restaurant.id, file);
      setImgUploading(false);
      if (url) {
        onSaved({ imageUrl: url });
        setImgMsg({ text: t("admin.settings.locationCard.imageUploaded"), ok: true });
      } else {
        setImgMsg({ text: t("admin.settings.locationCard.imageUploadFailed"), ok: false });
      }
    };
    input.click();
  };

  const handleDeleteImage = async () => {
    setImgUploading(true);
    const ok = await deleteLocationImage(restaurant.id);
    setImgUploading(false);
    if (ok) {
      onSaved({ imageUrl: null });
      setImgMsg({ text: t("admin.settings.locationCard.imageRemoved"), ok: true });
    } else {
      setImgMsg({ text: t("admin.settings.locationCard.imageRemoveFailed"), ok: false });
    }
  };

  const handleSectionsReorder = async (reordered: RestaurantDto["sections"]) => {
    if (reordering) return;
    const previous = restaurant.sections;
    onSaved({ sections: reordered });
    setReordering(true);
    const success = await reorderSections(
      restaurant.id,
      reordered.map((s) => s.id)
    );
    setReordering(false);
    if (!success) {
      onSaved({ sections: previous });
    }
  };

  const sectionDrag = useDragReorder({
    items: restaurant.sections,
    disabled: reordering || restaurant.sections.length < 2,
    gap: 14,
    onReorder: handleSectionsReorder,
    onSpacerChange: onDragSpacerChange,
  });

  const tableCount = restaurant.sections.reduce((acc, s) => acc + s.tables.length, 0);
  const seatCount = restaurant.sections.reduce(
    (acc, s) => acc + s.tables.reduce((a, t) => a + t.seats, 0),
    0
  );
  const sectionCount = restaurant.sections.length;
  const sectionsSubtitle =
    sectionCount === 0
      ? t("admin.settings.locationCard.noSectionsSubtitle")
      : t("admin.settings.locationCard.sectionsSubtitle", {
          sections: t("admin.settings.locationCard.sectionsCount", { count: sectionCount }),
          tables: t("admin.settings.locationCard.tablesCount", { count: tableCount }),
          seats: t("admin.settings.tableRow.seatsCount", { count: seatCount }),
        });

  const imageCard = (
    <SettingsCard
      icon="image-outline"
      title={t("admin.settings.locationCard.imageTitle")}
      subtitle={
        restaurant.imageUrl
          ? t("admin.settings.locationCard.imageSet")
          : t("admin.settings.locationCard.noImageSet")
      }
      storageKey="locations:image:expanded"
    >
      <View style={styles.imageRow}>
        <View
          style={[
            styles.imageFrame,
            { borderStyle: restaurant.imageUrl ? "solid" : "dashed", borderColor },
          ]}
        >
          {restaurant.imageUrl ? (
            <img
              src={restaurant.imageUrl}
              alt={t("admin.settings.locationCard.imageAlt")}
              style={domStyles.image}
            />
          ) : (
            <Icon name="image-outline" size="xl" color={mutedColor} />
          )}
        </View>

        <View style={styles.imageCopy}>
          <ThemedText style={[styles.imageHint, { color: mutedColor }]}>
            {t("admin.settings.locationCard.imageHint")}
          </ThemedText>
          <View style={styles.imageActions}>
            <Button
              variant="secondary"
              size="md"
              icon="cloud-upload-outline"
              onPress={handlePickImage}
              disabled={imgUploading}
              loading={imgUploading}
              accessibilityLabel={
                restaurant.imageUrl
                  ? t("admin.settings.locationCard.changeImageLabel", {
                      name: restaurant.name,
                    })
                  : t("admin.settings.locationCard.uploadImageLabel", {
                      name: restaurant.name,
                    })
              }
            >
              {imgUploading
                ? t("admin.settings.locationCard.uploading")
                : restaurant.imageUrl
                  ? t("admin.settings.locationCard.changeImage")
                  : t("admin.settings.locationCard.uploadImage")}
            </Button>
            {restaurant.imageUrl && (
              <Button
                variant="secondary"
                tone="danger"
                size="md"
                icon="trash-outline"
                onPress={handleDeleteImage}
                disabled={imgUploading}
                accessibilityLabel={t("admin.settings.locationCard.removeImageLabel", {
                  name: restaurant.name,
                })}
              >
                {t("admin.settings.locationCard.remove")}
              </Button>
            )}
            {imgMsg && (
              <ThemedText
                style={[
                  styles.imageMsg,
                  { color: imgMsg.ok ? theme.colors.success : theme.colors.error },
                ]}
              >
                {imgMsg.text}
              </ThemedText>
            )}
          </View>
        </View>
      </View>
    </SettingsCard>
  );

  const sectionsCard = (
    <SettingsCard
      icon="grid-outline"
      title={t("admin.settings.locationCard.sectionsTablesTitle")}
      subtitle={sectionsSubtitle}
      storageKey="locations:sections:expanded"
    >
      <ThemedText style={[styles.sectionsSub, { color: mutedColor }]}>
        {t("admin.settings.locationCard.sectionsHint")}
      </ThemedText>

      <View ref={sectionDrag.containerRef} style={styles.sectionsList}>
        {restaurant.sections.map((section, index) => {
          const isSectionDragging = sectionDrag.draggingIndex === index;
          const offsetY = sectionDrag.getItemOffsetY(index);
          return (
            <View
              key={section.id}
              ref={sectionDrag.registerItemRef(index)}
              style={[
                {
                  transform: [{ translateY: offsetY }],
                },
                isSectionDragging && {
                  zIndex: 20,
                  opacity: 0.94,
                },
              ]}
            >
              <SectionBlock
                section={section}
                restaurantId={restaurant.id}
                isDark={isDark}
                borderColor={isSectionDragging ? primaryColor : borderColor}
                mutedColor={mutedColor}
                groups={restaurant.groups ?? []}
                moveDisabled={reordering || restaurant.sections.length < 2}
                dragging={isSectionDragging}
                collapsedForDrag={sectionDrag.isDragging}
                onDragStart={(clientY) => sectionDrag.startDrag(index, clientY)}
                onMoveByKeyboard={(delta) => sectionDrag.moveByKeyboard(index, delta)}
                onToggleKeyboardDrag={() => sectionDrag.toggleKeyboardDrag(index)}
                onCancelKeyboardDrag={sectionDrag.cancelDrag}
                onSectionRenamed={(name) =>
                  onSaved({
                    sections: restaurant.sections.map((s) =>
                      s.id === section.id ? { ...s, name } : s
                    ),
                  })
                }
                onSectionDeleted={() =>
                  onSaved({
                    sections: restaurant.sections.filter((s) => s.id !== section.id),
                  })
                }
                onTableAdded={(t: TableDto) =>
                  onSaved({
                    sections: restaurant.sections.map((s) =>
                      s.id === section.id ? { ...s, tables: [...s.tables, t] } : s
                    ),
                  })
                }
                onTablesReordered={(tables: TableDto[]) =>
                  onSaved({
                    sections: restaurant.sections.map((s) =>
                      s.id === section.id ? { ...s, tables } : s
                    ),
                  })
                }
                onTableUpdated={(t: TableDto) =>
                  onSaved({
                    sections: restaurant.sections.map((s) =>
                      s.id === section.id
                        ? { ...s, tables: s.tables.map((x) => (x.id === t.id ? t : x)) }
                        : s
                    ),
                  })
                }
                onTableDeleted={(id: number) =>
                  onSaved({
                    sections: restaurant.sections.map((s) =>
                      s.id === section.id
                        ? { ...s, tables: s.tables.filter((x) => x.id !== id) }
                        : s
                    ),
                  })
                }
                onGroupsChanged={(updatedGroups) => onSaved({ groups: updatedGroups })}
              />
            </View>
          );
        })}
        {restaurant.sections.length === 0 && (
          <ThemedText style={[styles.sectionsEmpty, { color: mutedColor }]}>
            {t("admin.settings.locationCard.noSectionsYet")}
          </ThemedText>
        )}
      </View>

      <View style={styles.addSectionRow}>
        <AddRow
          label={t("admin.settings.locationCard.addSection")}
          placeholder={t("admin.settings.locationCard.addSectionPlaceholder")}
          onAdd={async (name) => {
            const result = await addSection(restaurant.id, name);
            if (result)
              onSaved({
                sections: [...restaurant.sections, { ...result, tables: [] }],
              });
          }}
        />
      </View>
    </SettingsCard>
  );

  return (
    <RestaurantInfoForm
      restaurant={restaurant}
      onSaved={onSaved}
      upcomingBookingsCount={upcomingBookingsCount}
      tab={tab}
      onSelectTab={onSelectTab}
      imageCard={imageCard}
      archiveCard={archiveCard}
      scheduleNotice={scheduleNotice}
      sectionsCard={sectionsCard}
    />
  );
}
