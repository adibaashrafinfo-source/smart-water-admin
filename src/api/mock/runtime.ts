// Runtime switches for the mock modules. In the browser demo everything keeps its defaults.
// The Node server (server/) flips them: no artificial latency, hashed passwords, a real HTML sanitiser, and a
// MySQL-backed database cache instead of localStorage.
export interface MockRuntime {
  /** True when the mock modules run inside the cPanel Node server. */
  server: boolean;
  /** Public website address used in sitemap.xml (server only). */
  origin: string;
  /** Skip the simulated 150-400 ms latency. */
  noDelay: boolean;
  hashPassword: (plain: string) => Promise<string>;
  verifyPassword: (stored: string, supplied: string) => Promise<boolean>;
}

export const runtime: MockRuntime = {
  server: false,
  origin: "",
  noDelay: false,
  hashPassword: async (plain) => plain,
  verifyPassword: async (stored, supplied) => stored === supplied,
};

export function configureRuntime(patch: Partial<MockRuntime>) {
  Object.assign(runtime, patch);
}
