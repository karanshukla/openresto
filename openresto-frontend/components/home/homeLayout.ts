import { CONTENT_MAX_WIDTH } from "@/constants/breakpoints";

export const DEFAULT_PARTY_SIZE = 2;

export const HIGHLIGHT_GAP = 12;
/** Phone rail card, as a fraction of the viewport. */
export const PHONE_RAIL_CARD_FRACTION = 0.78;
export const PHONE_RAIL_CARD_MAX = 300;
/** Wider rail card, as a fraction of the grid column it replaces. The remainder is the peek. */
export const RAIL_CARD_OF_COLUMN = 0.92;
export const PHONE_SECTION_PADDING_H = 20;
/** `styles.body`'s compact inset, which the locations grid measures its columns against. */
export const PHONE_BODY_PADDING_H = 16;
/** `styles.grid`'s gap. */
export const GRID_GAP = 18;
/** The most columns the locations grid ever opens, room permitting. */
export const MAX_GRID_COLUMNS = 3;
/**
 * Narrowest a location card stays readable at. The grid drops a column rather than lay one
 * out below this, because the count and the width have to agree: a `minWidth` floor on the
 * wrapper leaves them disagreeing, and flex-wrap settles that by fitting fewer cards per row
 * than the count asked for and leaving the rest of the row empty.
 */
export const MIN_CARD_WIDTH = 320;
/** Clearance between the status bar and the hero title where the screen has no header. */
export const HERO_TOP_GAP = 24;
/**
 * The band `GuestSettingsAnchor` pins the settings control in over the hero off web. The hero
 * title clears the whole band rather than sharing its line: at 40px the title can run a
 * phone's full width.
 */
export const HERO_SETTINGS_ROW = 40;
/** Bloom diameter as a fraction of the hero's width, matching the web gradient's extent. */
export const HERO_BLOOM_SPAN = 0.9;
/** Concentric discs standing in for one radial stop's falloff, as fractions of that span. */
export const HERO_BLOOM_RINGS = [1, 0.68, 0.42];
/** Where the web gradient centres each bloom, and the alpha it reaches there. */
export const HERO_BLOOMS = [
  { key: "corner", left: "90%", top: "10%", peak: 0.18, darkOnly: false },
  { key: "floor", left: "10%", top: "100%", peak: 0.12, darkOnly: true },
] as const;
/**
 * Steps in the hero's card → page settle. Ten keeps each step below one shade of the two
 * surfaces it runs between, which is what stops a stack of flat bands reading as banding.
 */
export const HERO_FADE_STEPS = 10;

/**
 * The per-ring alpha whose stack reaches `peak` at a bloom's centre. Translucent layers
 * compose as 1 − Π(1 − aᵢ), so an even split is the inverse nth root, not `peak / rings`.
 *
 * @see [index.test.tsx](<../../tests/app/(user)/index.test.tsx>) — pins that the rings
 * compose back to the peak rather than to an even division of it.
 */
export function bloomRingAlpha(peak: number, rings: number): number {
  return 1 - Math.pow(1 - peak, 1 / rings);
}

/**
 * The blooms the hero paints. The web gradient carries a second one up from the floor only in
 * the dark theme, where a light hero would otherwise have nothing to sit against.
 *
 * @see [index.test.tsx](<../../tests/app/(user)/index.test.tsx>) — pins that the floor bloom
 * is dark-theme only.
 */
export function heroBlooms(isDark: boolean) {
  return HERO_BLOOMS.filter((bloom) => isDark || !bloom.darkOnly);
}

/**
 * The width of one column in a centred, inset, gapped row.
 *
 * A percentage minus a gap share is a `calc()` expression, and React Native has no `calc`:
 * the string reached native untouched above 600dp, which is every tablet and a phone turned
 * sideways. Measuring against the same column the section is capped to gives one answer both
 * platforms can lay out.
 *
 * @see [index.test.tsx](<../../tests/app/(user)/index.test.tsx>) — pins that a two-column
 * grid gets a number, not a calc string.
 */
export function columnWidth(
  viewport: number,
  insetH: number,
  gap: number,
  columns: number
): number {
  const inner = Math.min(viewport, CONTENT_MAX_WIDTH) - insetH * 2;
  return (inner - gap * (columns - 1)) / columns;
}

/**
 * How many columns of at least `MIN_CARD_WIDTH` fit in that same row, up to `max`.
 *
 * Deriving the count from the room available is what keeps it in step with `columnWidth`.
 * Viewport thresholds picked by hand cannot: 3 columns from 1000dp asks for 302dp columns
 * on a landscape iPad, and 2 columns from 600dp asks for 275dp ones on a portrait Android
 * tablet — both under the floor, so both rows came out a card short with a gap beside them.
 *
 * @see [index.test.tsx](<../../tests/app/(user)/index.test.tsx>) — pins that every width
 * lays out a full row.
 */
export function gridColumns(viewport: number, insetH: number, gap: number, max: number): number {
  for (let columns = max; columns > 1; columns--) {
    if (columnWidth(viewport, insetH, gap, columns) >= MIN_CARD_WIDTH) return columns;
  }
  return 1;
}
