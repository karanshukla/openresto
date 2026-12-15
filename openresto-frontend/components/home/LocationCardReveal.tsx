import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, type StyleProp, type ViewStyle } from "react-native";

/** How far a location card rises into place as the list lands. */
const CARD_REVEAL_RISE = 14;
const CARD_REVEAL_MS = 260;
const CARD_REVEAL_STAGGER_MS = 55;
/** Cards past this share the last delay, so a long list doesn't land in slow motion. */
const CARD_REVEAL_MAX_STAGGER = 5;

/**
 * A location card's entrance off web, played once as the list lands rather than on every
 * scroll — web keeps the scroll-driven `CARD_REVEAL` rule in global.css. The whole animation
 * is one native-driven value, so nothing runs per frame in JS.
 *
 * @see [index.test.tsx](<../../tests/app/(user)/index.test.tsx>) — pins that the cards
 * animate off web and that reduce-motion renders them plain.
 */
export function LocationCardReveal({
  index,
  style,
  children,
}: {
  index: number;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const entrance = Animated.timing(progress, {
      toValue: 1,
      duration: CARD_REVEAL_MS,
      delay: Math.min(index, CARD_REVEAL_MAX_STAGGER) * CARD_REVEAL_STAGGER_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    entrance.start();
    return () => entrance.stop();
  }, [index, progress]);

  return (
    <Animated.View
      testID="location-card-reveal"
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [CARD_REVEAL_RISE, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
