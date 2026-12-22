// Used instead of mock-entry.ts in the cPanel build (VITE_API_MODE=http): no demo data in the browser bundle.
import type { AppRole } from "./types";
export const mockApi = null as unknown as import("./mock-entry").MockApi;
export const mockSessionSnapshot = (): { user_id: string; roles: AppRole[] } | null => null;
export type MockApi = import("./mock-entry").MockApi;
