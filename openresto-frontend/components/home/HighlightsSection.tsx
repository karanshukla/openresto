import type { ReactNode } from "react";
import { Linking, Platform, Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import HorizontalScroller from "@/components/common/HorizontalScroller";
import { Icon, type IconName } from "@/components/common/Icon";
import { CONTENT_PADDING_H } from "@/constants/breakpoints";
import type { HighlightDto } from "@/api/highlights";
import { styles } from "@/styles/user/index.styles";
import {
  HIGHLIGHT_GAP,
  PHONE_RAIL_CARD_FRACTION,
  PHONE_RAIL_CARD_MAX,
  PHONE_SECTION_PADDING_H,
  RAIL_CARD_OF_COLUMN,
  columnWidth,
} from "./homeLayout";

export function HighlightsSection({
  highlights,
  heading,
  subheading,
  hasHero,
  width,
  isMobile,
  cardBg,
  borderColor,
  mutedColor,
  primaryColor,
  accentRgb,
}: {
  highlights: HighlightDto[];
  heading: string;
  subheading: string;
  hasHero: boolean;
  width: number;
  isMobile: boolean;
  cardBg: string;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  accentRgb: { r: number; g: number; b: number };
}) {
  const { t } = useTranslation();

  if (highlights.length === 0) return null;

  const heroOverlayTextShadow =
    Platform.OS === "web"
      ? ({ textShadow: "0 1px 3px rgba(0,0,0,0.55), 0 2px 14px rgba(0,0,0,0.35)" } as object)
      : styles.heroOverlayTextShadow;

  const numHighlightCols = width < 600 ? 1 : width < 900 ? 2 : 4;

  /**
   * Highlights stay one row. Past the column count they scroll sideways instead of
   * wrapping, so a fifth highlight doesn't open a second row with three empty slots in it.
   *
   * @see [index.test.tsx](<../../tests/app/(user)/index.test.tsx>) — pins the boundary: four
   * highlights across four columns stay a grid, a fifth becomes a rail.
   */
  const useHighlightRail = numHighlightCols === 1 || highlights.length > numHighlightCols;
  const railInset = isMobile ? PHONE_SECTION_PADDING_H : CONTENT_PADDING_H;
  const highlightColumnWidth = columnWidth(width, railInset, HIGHLIGHT_GAP, numHighlightCols);
  // The card is deliberately narrower than the room it has: the sliver of the next one is
  // what says "this scrolls" without a scrollbar to say it.
  const railCardWidth =
    numHighlightCols === 1
      ? Math.min(PHONE_RAIL_CARD_MAX, Math.round(width * PHONE_RAIL_CARD_FRACTION))
      : Math.round(highlightColumnWidth * RAIL_CARD_OF_COLUMN);

  const wrapHighlights = (cards: ReactNode) =>
    useHighlightRail ? (
      <HorizontalScroller
        testID="highlights-rail"
        label={heading}
        // The cards are only focusable when they carry a link, so without a stop of its
        // own a keyboard could reach the third highlight only by luck.
        keyboardFocusable
        // A pointer has no swipe. Past phone widths the row needs a control to say it
        // scrolls; on a phone the gesture is already the one the visitor reaches for.
        scrollButtons={!isMobile}
        snapToInterval={railCardWidth + HIGHLIGHT_GAP}
        decelerationRate="fast"
        style={[
          // The rail runs edge to edge while its cards stay lined up with the section's own
          // padding: the negative margin cancels the inset the highlights block carries, and
          // the content padding puts it back inside the scroller.
          { marginHorizontal: -railInset },
          Platform.OS === "web" &&
            // Without the scroll padding, mandatory snapping pulls the first card flush to
            // the viewport edge on load: the rail's own left inset reads as scrolled-past
            // content, so the browser snaps it away and the row starts out of line with the
            // heading above it.
            ({ scrollSnapType: "x mandatory", scrollPaddingLeft: railInset } as object),
        ]}
        contentContainerStyle={{ ...styles.highlightsRailContent, paddingHorizontal: railInset }}
      >
        {cards}
      </HorizontalScroller>
    ) : (
      <View style={[styles.highlightsGrid, styles.rowWrap]}>{cards}</View>
    );

  return (
    <View style={[styles.highlights, isMobile && { paddingHorizontal: 20 }]}>
      <View style={styles.highlightsHead}>
        <ThemedText
          style={[
            styles.highlightsLabel,
            { color: hasHero ? "rgba(255,255,255,0.92)" : mutedColor },
            hasHero && heroOverlayTextShadow,
          ]}
        >
          {heading}
        </ThemedText>
        <ThemedText
          style={[
            styles.highlightsBy,
            { color: hasHero ? "rgba(255,255,255,0.82)" : mutedColor },
            hasHero && heroOverlayTextShadow,
          ]}
        >
          {subheading}
        </ThemedText>
      </View>
      {wrapHighlights(
        highlights.map((h) => {
          const cardStyle = [
            styles.highlightCard,
            { backgroundColor: cardBg, borderColor },
            numHighlightCols > 1 && {
              width: highlightColumnWidth,
              minWidth: 200,
            },
            useHighlightRail && {
              width: railCardWidth,
              ...(Platform.OS === "web" ? ({ scrollSnapAlign: "start" } as object) : null),
            },
            // A linked card reads as interactive: lift it slightly.
            h.link && { cursor: "pointer" as const },
          ];
          const cardContent = (
            <>
              <View style={styles.highlightHeader}>
                <View
                  style={[
                    styles.highlightIconBox,
                    {
                      backgroundColor: `rgba(${accentRgb.r},${accentRgb.g},${accentRgb.b},0.18)`,
                    },
                  ]}
                >
                  <Icon name={h.iconKey as IconName} size="md" color={primaryColor} />
                </View>
                <ThemedText style={styles.highlightTitle}>{h.title}</ThemedText>
                {h.link ? (
                  <Icon
                    name="open-outline"
                    size={13}
                    color={mutedColor}
                    style={{ marginLeft: "auto" }}
                  />
                ) : null}
              </View>
              <ThemedText style={[styles.highlightBody, { color: mutedColor }]}>
                {h.body}
              </ThemedText>
            </>
          );
          return h.link ? (
            <Pressable
              key={h.id}
              accessibilityRole="link"
              accessibilityLabel={`${h.title}. ${h.body}`}
              // A tab is a browser idea; on a phone the link hands off to the
              // browser or whichever app claims it.
              accessibilityHint={t(
                Platform.OS === "web"
                  ? "restaurant.home.opensInNewTab"
                  : "restaurant.home.opensExternally"
              )}
              onPress={() => Linking.openURL(h.link!)}
              style={cardStyle}
            >
              {cardContent}
            </Pressable>
          ) : (
            <View key={h.id} style={cardStyle}>
              {cardContent}
            </View>
          );
        })
      )}
    </View>
  );
}
