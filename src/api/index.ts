// The only data entry point for the UI.
//   VITE_API_MODE=mock (default): demo data in this browser (Lovable preview, offline demo)
//   VITE_API_MODE=http          : real server. Every call goes to /api/rpc on the cPanel Node app (MySQL).
// Screens never know the difference.
import { mockApi, mockSessionSnapshot, type MockApi } from "./mock-entry";
import { httpApi, httpSessionSnapshot } from "./http";

export const API_MODE = (import.meta.env.VITE_API_MODE) ?? "mock";

export const api: MockApi = API_MODE === "http" ? (httpApi as unknown as MockApi) : mockApi;

/** Synchronous session read for route guards (browser only). In http mode this is a UI hint; the server decides. */
export function sessionSnapshot(): { user_id: string; roles: import("./types").AppRole[]; access: import("./mock/model").AuthResult["access"] } | null {
  return API_MODE === "http" ? httpSessionSnapshot() : mockSessionSnapshot();
}
export type Api = MockApi;
export { ApiError } from "./mock/model";
export type * from "./mock/model";
