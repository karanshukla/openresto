import type { ReactNode } from "react";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { BookingProtectionCard } from "@/components/admin/settings/BookingProtectionCard";
import { BrandDraftProvider } from "@/components/admin/settings/BrandDraftContext";
import { BrandPreview } from "@/components/admin/settings/BrandPreview";
import { BrandSettingsCard } from "@/components/admin/settings/BrandSettingsCard";
import { ContactSettingsCard } from "@/components/admin/settings/ContactSettingsCard";
import { FooterSettingsCard } from "@/components/admin/settings/FooterSettingsCard";
import { HeaderImageCard } from "@/components/admin/settings/HeaderImageCard";
import { HighlightsCard } from "@/components/admin/settings/HighlightsCard";
import { SettingsPage, useSettingsPalette } from "@/components/admin/settings/SettingsPage";
import {
  SettingsTabBar,
  SettingsTabPanel,
  type SettingsTab,
} from "@/components/admin/settings/SettingsTabs";
import { useSettingsTab } from "@/hooks/use-settings-tab";

const BRAND_TABS = ["look", "content", "contact", "protection"] as const;
type BrandTab = (typeof BRAND_TABS)[number];

export default function BrandSettingsScreen() {
  const { t } = useTranslation();
  const palette = useSettingsPalette();
  const { tab: requestedTab } = useLocalSearchParams<{ tab?: string }>();
  const [tab, selectTab] = useSettingsTab("brand:tab", BRAND_TABS, requestedTab);

  const tabs: SettingsTab<BrandTab>[] = [
    { id: "look", label: t("admin.settings.brandRoute.tabs.look"), icon: "brush-outline" },
    {
      id: "content",
      label: t("admin.settings.brandRoute.tabs.content"),
      icon: "document-text-outline",
    },
    { id: "contact", label: t("admin.settings.brandRoute.tabs.contact"), icon: "call-outline" },
    {
      id: "protection",
      label: t("admin.settings.brandRoute.tabs.protection"),
      icon: "shield-checkmark-outline",
    },
  ];
  const cards: Record<BrandTab, ReactNode> = {
    look: (
      <>
        <BrandSettingsCard {...palette} />
        <HeaderImageCard {...palette} />
      </>
    ),
    content: (
      <>
        <HighlightsCard {...palette} />
        <FooterSettingsCard {...palette} />
      </>
    ),
    contact: <ContactSettingsCard {...palette} />,
    protection: <BookingProtectionCard {...palette} />,
  };

  return (
    <BrandDraftProvider>
      <SettingsPage
        title={t("admin.settings.brandRoute.title")}
        subtitle={t("admin.settings.brandRoute.subtitle")}
        tabs={
          <SettingsTabBar
            label={t("admin.settings.brandRoute.tabs.label")}
            tabs={tabs}
            active={tab}
            onSelect={selectTab}
            testIDPrefix="brand"
          />
        }
        aside={<BrandPreview {...palette} />}
      >
        {tabs.map(({ id, label }) => (
          <SettingsTabPanel key={id} label={label} active={tab === id} testID={`brand-panel-${id}`}>
            {cards[id]}
          </SettingsTabPanel>
        ))}
      </SettingsPage>
    </BrandDraftProvider>
  );
}
