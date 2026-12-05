import { useQuery } from "@tanstack/react-query";
import { getDemoBalance } from "@/lib/demo/store";

/**
 * Demo wallet balance — served from the demo store, invalidated together
 * with the other query keys after every demo mutation.
 */
export function useDemoBalance(enabled: boolean) {
  return useQuery({
    queryKey: ["wallet", "demo"],
    queryFn: async () => getDemoBalance(),
    enabled,
    staleTime: 0,
  });
}
