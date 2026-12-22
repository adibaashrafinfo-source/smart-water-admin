import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type MockUserPublic } from "@/api";
import type { AppRole } from "@/api/types";
import type { Access } from "@/lib/rules/roles";
import { canSeeCost as canSeeCostRule, hasAny as hasAnyRule, hasRole as hasRoleRule } from "@/lib/rules/roles";

interface AuthCtx {
  ready: boolean;
  user: MockUserPublic | null;
  roles: AppRole[];
  /** What this user may open, per section (permission matrix). */
  access: Access;
  login: (email: string, password: string, remember: boolean) => Promise<AppRole[]>;
  logout: () => Promise<void>;
  setAvatar: (dataUrl: string | null) => Promise<void>;
  hasRole: (r: AppRole) => boolean;
  hasAny: (r: AppRole[]) => boolean;
  canSeeCost: () => boolean;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<MockUserPublic | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [access, setAccess] = useState<Access>({});

  useEffect(() => {
    let alive = true;
    api.auth
      .me()
      .then((me) => {
        if (!alive) return;
        setUser(me?.profile ?? null);
        setRoles(me?.roles ?? []);
        setAccess((me?.access as Access | undefined) ?? {});
      })
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    const res = await api.auth.login({ email, password, remember });
    setUser(res.user);
    setRoles(res.roles);
    setAccess(res.access as Access);
    setReady(true);
    return res.roles;
  }, []);

  const logout = useCallback(async () => {
    await qc.cancelQueries();
    qc.clear();
    await api.auth.logout();
    setUser(null);
    setRoles([]);
    setAccess({});
  }, [qc]);

  const setAvatar = useCallback(async (dataUrl: string | null) => {
    const profile = await api.auth.updateAvatar({ dataUrl });
    setUser(profile);
    await qc.invalidateQueries({ queryKey: ["settings"] });
  }, [qc]);

  const value = useMemo<AuthCtx>(
    () => ({
      ready,
      user,
      roles,
      access,
      login,
      logout,
      setAvatar,
      hasRole: (r) => hasRoleRule(roles, r),
      hasAny: (r) => hasAnyRule(roles, r),
      canSeeCost: () => canSeeCostRule(roles),
    }),
    [ready, user, roles, access, login, logout, setAvatar],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used inside AuthProvider");
  return c;
}
