import { Redirect, useLocalSearchParams, type Href } from "expo-router";

/**
 * Public booking entry point. An explicit restaurantId keeps the existing deep link;
 * otherwise the Locations screen opens the booking form for a single bookable location.
 */
export default function BookQueryRedirect() {
  const { restaurantId } = useLocalSearchParams<{ restaurantId?: string }>();
  if (restaurantId) {
    return <Redirect href={`/(user)/locations/${restaurantId}` as Href} />;
  }
  return <Redirect href="/locations" />;
}
