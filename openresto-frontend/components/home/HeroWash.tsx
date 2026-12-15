import { StyleSheet, View } from "react-native";
import { styles } from "@/styles/user/index.styles";
import {
  HERO_BLOOM_RINGS,
  HERO_BLOOM_SPAN,
  HERO_FADE_STEPS,
  bloomRingAlpha,
  heroBlooms,
} from "./homeLayout";

/**
 * The header-less hero's background off web. The web branch paints two radial gradients over
 * a linear one; React Native has no gradient primitive and `expo-linear-gradient` is not a
 * dependency of this app, so the same depth is layered out of plain views — a stepped settle
 * from the card colour to the page, under concentric translucent accent discs per bloom.
 *
 * @see [index.test.tsx](<../../tests/app/(user)/index.test.tsx>) — pins that the native hero
 * carries this wash while the web hero keeps its CSS gradient instead.
 */
export function HeroWash({
  accent,
  pageColor,
  isDark,
  width,
}: {
  accent: { r: number; g: number; b: number };
  pageColor: string;
  isDark: boolean;
  width: number;
}) {
  const span = width * HERO_BLOOM_SPAN;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="hero-wash">
      <View style={StyleSheet.absoluteFill}>
        {Array.from({ length: HERO_FADE_STEPS }, (_, step) => (
          <View
            key={step}
            style={[
              styles.heroFadeStep,
              { backgroundColor: pageColor, opacity: (step + 0.5) / HERO_FADE_STEPS },
            ]}
          />
        ))}
      </View>
      {heroBlooms(isDark).map((bloom) => {
        const alpha = bloomRingAlpha(bloom.peak, HERO_BLOOM_RINGS.length);
        return (
          <View key={bloom.key} style={[styles.heroBloom, { left: bloom.left, top: bloom.top }]}>
            {HERO_BLOOM_RINGS.map((ring) => {
              const size = Math.round(span * ring);
              return (
                <View
                  key={ring}
                  style={[
                    styles.heroBloomRing,
                    {
                      width: size,
                      height: size,
                      borderRadius: size / 2,
                      marginLeft: -size / 2,
                      marginTop: -size / 2,
                      backgroundColor: `rgba(${accent.r},${accent.g},${accent.b},${alpha})`,
                    },
                  ]}
                />
              );
            })}
          </View>
        );
      })}
    </View>
  );
}
