import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { sessionSnapshot } from "@/api";
import { canAccessPath, homeFor } from "@/lib/rules/roles";
import { AdminShell } from "@/components/admin/AdminShell";

export const Route = createFileRoute("/admin")({
  // Session lives in browser storage, so the gate runs client-side only.
  ssr: false,
  beforeLoad: ({ location }) => {
    const s = sessionSnapshot();
    if (!s) throw redirect({ to: "/admin/login", search: { redirect: location.href } });
    if (!canAccessPath(s.roles, location.pathname, s.access)) throw redirect({ to: homeFor(s.roles, s.access) as "/admin" });
  },
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <AdminShell>
      <Outlet />
    </AdminShell>
  );
}
