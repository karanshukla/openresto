import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { fetchRestaurants, RestaurantDto } from "@/api/restaurants";
import { useEffect, useState, useRef, useCallback } from "react";
import {
  AccessibilityInfo,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from "react-native";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Stack, useFocusEffect } from "expo-router";
import RestaurantCard from "@/components/restaurant/RestaurantCard";
import RestaurantCardSkeleton from "@/components/restaurant/RestaurantCardSkeleton";
import { useHighlights } from "@/context/BrandContext";
import { useAppTheme } from "@/hooks/use-app-theme";
import ScrollToTopFab from "@/components/common/ScrollToTopFab";
import Footer from "@/components/layout/Footer";
import { useScrollToTopFab } from "@/hooks/use-scroll-to-top-fab";
import { useTabBarClearance } from "@/hooks/use-tab-bar-clearance";
import { CONTENT_PADDING_H, isMobileWidth } from "@/constants/breakpoints";
import { useTranslation } from "react-i18next";
import { styles } from "@/styles/user/index.styles";
import { hexToRgb } from "@/utils/colors";
import { resolveServerUrl } from "@/utils/serverUrl";
import {
  DEFAULT_PARTY_SIZE,
  GRID_GAP,
  HERO_SETTINGS_ROW,
  HERO_TOP_GAP,
  MAX_GRID_COLUMNS,
  PHONE_BODY_PADDING_H,
  bloomRingAlpha,
  columnWidth,
  gridColumns,
  heroBlooms,
} from "@/components/home/homeLayout";
import { HeroWash } from "@/components/home/HeroWash";
import { LocationCardReveal } from "@/components/home/LocationCardReveal";
import { HighlightsSection } from "@/components/home/HighlightsSection";

export { bloomRingAlpha, columnWidth, gridColumns, heroBlooms };

/**
 * Hooks for the scroll-driven large-title collapse in global.css. `dataSet` is
 * react-native-web's data-attribute escape hatch and isn't in React Native's own prop
 * types, so it is spread through a cast the way web-only style properties are elsewhere.
 */
const HOME_SCROLL_TIMELINE = { dataSet: { scrollTimeline: "home" } };
const HERO_COLLAPSE_BOX = { dataSet: { heroCollapse: "box" } };
const HERO_COLLAPSE_TITLE = { dataSet: { heroCollapse: "title" } };
const HERO_COLLAPSE_SUB = { dataSet: { heroCollapse: "sub" } };
/** Marks a location card for the scroll-driven fade in global.css. */
const CARD_REVEAL = { dataSet: { cardReveal: "card" } };

// Module-level cache so data survives route changes — prevents hero layout shift on back-navigation.
let _cachedRestaurants: RestaurantDto[] | null = null;

export function resetHomeCache() {
  _cachedRestaurants = null;
}

export default function HomeScreen() {
  const [restaurants, setRestaurants] = useState<RestaurantDto[]>(_cachedRestaurants ?? []);
  const highlights = useHighlights();
  const [loading, setLoading] = useState(_cachedRestaurants === null);
  const [refreshing, setRefreshing] = useState(false);
  /**
   * Bumped by a pull-to-refresh and folded into each card's key: a card asks for today's
   * times once, at mount, so a refreshed list with the same cards still on it would show the
   * availability it had before the pull.
   *
   * @see [index.test.tsx](<../../../tests/app/(user)/index.test.tsx>) — pins that a pull
   * reloads both the list and the cards' availability.
   */
  const [generation, setGeneration] = useState(0);
  const [motionAllowed, setMotionAllowed] = useState(false);
  const [focused, setFocused] = useState(false);
  const { width } = useWindowDimensions();
  const { brand, colors, primaryColor, isDark } = useAppTheme();
  const { t } = useTranslation();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const fab = useScrollToTopFab();
  const insets = useSafeAreaInsets();
  const tabBarClearance = useTabBarClearance();

  const isMobile = isMobileWidth(width);

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);

  const load = useCallback(
    () =>
      fetchRestaurants().then((restaurantData) => {
        _cachedRestaurants = restaurantData;
        setRestaurants(restaurantData);
        setLoading(false);
      }),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    load()
      .then(() => setGeneration((g) => g + 1))
      .catch(() => {})
      .finally(() => setRefreshing(false));
  }, [load]);

  // The screen stays mounted under whatever is pushed over it, so the status-bar style below
  // has to know whether it is the one on screen rather than merely the one in the tree.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  useEffect(() => {
    if (Platform.OS === "web") return;
    let listening = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (listening) setMotionAllowed(!reduced);
    });
    return () => {
      listening = false;
    };
  }, []);

  const mutedColor = colors.muted;
  const hasHero = !!brand.headerImageUrl;
  const accentRgb = hexToRgb(primaryColor);
  const accentSoft = `rgba(${accentRgb.r},${accentRgb.g},${accentRgb.b},0.18)`;

  const heroSubtitle = brand.subtitle?.trim() || t("restaurant.home.heroSubtitle");
  const highlightsHeading =
    brand.highlightsHeading?.trim() || t("restaurant.home.highlightsHeading");
  const highlightsSubheading =
    brand.highlightsSubheading?.trim() || t("restaurant.home.highlightsSubheading");

  // "Contain" shows the whole image (avoids aggressive cropping on mobile); anything else
  // (null unset, or "Cover") keeps today's cover behaviour — no visual regression.
  const heroContain = brand.headerImageFit?.toLowerCase() === "contain";
  const heroObjectFit = heroContain ? "contain" : "cover";
  const heroObjectPosition = heroContain ? "center top" : "center";

  const bodyInset = isMobile ? PHONE_BODY_PADDING_H : CONTENT_PADDING_H;
  const numColumns = gridColumns(width, bodyInset, GRID_GAP, MAX_GRID_COLUMNS);
  const cardWrapperStyle = [
    styles.cardWrapper,
    numColumns > 1 && { width: columnWidth(width, bodyInset, GRID_GAP, numColumns) },
  ];
  // One row's worth, except on a phone: a single card reads as the whole list having
  // loaded and found one location.
  const skeletonCount = numColumns === 1 ? 2 : numColumns;
  const revealCards = Platform.OS !== "web" && motionAllowed;

  return (
    <ThemedView style={styles.root}>
      {Platform.OS !== "web" && <Stack.Screen options={{ title: brand.appName }} />}
      {/*
        The header photo runs under the status bar with a dark wash over it, so the bar's
        icons read only in light — whatever the theme. The root layout's theme-driven bar takes
        back over the moment another screen is on top or the photo is gone.

        @see [index.test.tsx](<../../../tests/app/(user)/index.test.tsx>) — pins that the light
        bar is tied to the photo and to this screen being the one in front.
      */}
      {Platform.OS !== "web" && hasHero && focused && <StatusBar style="light" />}

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarClearance }]}
        showsVerticalScrollIndicator={false}
        onScroll={fab.trackScroll}
        scrollEventThrottle={16}
        refreshControl={
          Platform.OS === "web" ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={hasHero ? "#fff" : primaryColor}
              colors={[primaryColor]}
            />
          )
        }
        {...(HOME_SCROLL_TIMELINE as object)}
      >
        <View style={{ flex: 1 }}>
          <View
            style={[
              styles.hero,
              {
                backgroundColor: colors.card,
                borderBottomColor: colors.border,
                ...(!hasHero &&
                  Platform.OS === "web" &&
                  ({
                    background: isDark
                      ? `radial-gradient(80% 90% at 90% 10%, ${accentSoft}, transparent 60%), radial-gradient(60% 80% at 10% 100%, rgba(${accentRgb.r},${accentRgb.g},${accentRgb.b},0.12), transparent 60%), linear-gradient(180deg, ${colors.card} 0%, ${colors.page} 100%)`
                      : `radial-gradient(80% 90% at 90% 10%, ${accentSoft}, transparent 60%), linear-gradient(180deg, ${colors.card} 0%, ${colors.page} 100%)`,
                  } as object)),
              },
            ]}
          >
            {!hasHero && Platform.OS !== "web" && (
              <HeroWash accent={accentRgb} pageColor={colors.page} isDark={isDark} width={width} />
            )}
            {hasHero && (
              <>
                {Platform.OS === "web" ? (
                  <img
                    src={brand.headerImageUrl!}
                    aria-hidden
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: heroObjectFit,
                      objectPosition: heroObjectPosition,
                      pointerEvents: "none",
                    }}
                  />
                ) : (
                  <Image
                    source={{ uri: resolveServerUrl(brand.headerImageUrl!) }}
                    style={StyleSheet.absoluteFill}
                    contentFit={heroObjectFit}
                    contentPosition={heroContain ? "top center" : "center"}
                    accessible={false}
                  />
                )}
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    Platform.OS === "web"
                      ? ({
                          background: `linear-gradient(160deg, rgba(${accentRgb.r},${accentRgb.g},${accentRgb.b},0.30) 0%, rgba(0,0,0,0.40) 100%)`,
                        } as object)
                      : { backgroundColor: "rgba(0,0,0,0.35)" },
                  ]}
                  pointerEvents="none"
                />
              </>
            )}
            <View
              style={[
                styles.heroInner,
                isMobile && { paddingHorizontal: 20 },
                // This screen draws with no header (`tabRoot()` in GuestTabStack), so
                // nothing above it has reserved the status bar
                // and the hero starts at the top of the display. `paddingTop` alone is a web
                // constant sized for the navbar, and lands a few points short of a notch.
                Platform.OS !== "web" && {
                  paddingTop: insets.top + HERO_SETTINGS_ROW + HERO_TOP_GAP,
                },
              ]}
            >
              <View
                {...(HERO_COLLAPSE_BOX as object)}
                style={[
                  styles.heroTextPill,
                  hasHero && {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderRadius: 12,
                    borderWidth: 1,
                    padding: 16,
                  },
                ]}
              >
                <ThemedText
                  {...(HERO_COLLAPSE_TITLE as object)}
                  style={[styles.heroTitle, isMobile && { fontSize: 40, lineHeight: 44 }]}
                >
                  {brand.appName}
                </ThemedText>
                <ThemedText
                  {...(HERO_COLLAPSE_SUB as object)}
                  style={[styles.heroSub, { color: mutedColor }]}
                >
                  {heroSubtitle}
                </ThemedText>
              </View>
            </View>

            <HighlightsSection
              highlights={highlights}
              heading={highlightsHeading}
              subheading={highlightsSubheading}
              hasHero={hasHero}
              width={width}
              isMobile={isMobile}
              cardBg={colors.card}
              borderColor={colors.border}
              mutedColor={mutedColor}
              primaryColor={primaryColor}
              accentRgb={accentRgb}
            />
          </View>

          <View style={[styles.body, isMobile && { paddingHorizontal: 16 }]}>
            <View style={styles.sectionHead}>
              <ThemedText style={styles.sectionTitle}>
                {t("restaurant.home.locationsHeading")}
              </ThemedText>
            </View>

            <View
              testID={loading ? "loading-screen" : undefined}
              aria-busy={loading}
              accessibilityLabel={loading ? t("restaurant.home.loadingLocations") : undefined}
              style={[styles.grid, numColumns > 1 && styles.rowWrap]}
            >
              {loading
                ? Array.from({ length: skeletonCount }, (_, i) => (
                    <View key={i} style={cardWrapperStyle}>
                      <RestaurantCardSkeleton />
                    </View>
                  ))
                : restaurants.map((r, i) =>
                    revealCards ? (
                      <LocationCardReveal
                        key={`${r.id}:${generation}`}
                        index={i}
                        style={cardWrapperStyle}
                      >
                        <RestaurantCard restaurant={r} party={DEFAULT_PARTY_SIZE} />
                      </LocationCardReveal>
                    ) : (
                      <View
                        key={`${r.id}:${generation}`}
                        style={cardWrapperStyle}
                        {...(CARD_REVEAL as object)}
                      >
                        <RestaurantCard restaurant={r} party={DEFAULT_PARTY_SIZE} />
                      </View>
                    )
                  )}
            </View>
          </View>
        </View>

        <ScrollToTopFab visible={fab.visible} onPress={scrollToTop} />
        <Footer />
      </ScrollView>
    </ThemedView>
  );
}
