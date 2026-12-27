import { useEffect, useState } from "react";
import { usePathname } from "expo-router";
import { getUnreadCount } from "@/api/notifications";

/** Unread admin notifications, asked again on every navigation. */
export function useUnreadNotifications(): number {
  const pathname = usePathname();
  const [count, setCount] = useState(0);

  useEffect(() => {
    getUnreadCount().then(setCount);
  }, [pathname]);

  return count;
}
