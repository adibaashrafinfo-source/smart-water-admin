import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Menu, X, Bell, Boxes, Ship, Wallet, ChevronDown, LayoutDashboard, LogOut, Search, SlidersHorizontal, User, UserCircle } from "lucide-react";
import { api } from "@/api";
import { useAuth } from "@/hooks/useAuth";
import { canAccessPath, levelRank, moduleEntry, moduleOfPath, visibleModules, ROLE_LABELS, type AdminModule } from "@/lib/rules/roles";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import logoAsset from "@/assets/uh-logo.png.asset.json";
import { ProfileDialog } from "./ProfileDialog";
import { MODULE_FOOTER, MODULE_LABEL, NAV, type NavItem } from "./nav";

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts.map((p) => p[0]).join("") : name).slice(0, 2).toUpperCase();
}

const MODULE_ICON: Record<AdminModule, typeof User> = {
  crm: User,
  inventory: Boxes,
  procurement: Ship,
  accounts: Wallet,
  settings: SlidersHorizontal,
};

/** One sidebar for the whole system: every section the user may open is a dropdown that slides open under its title. */
function Sidebar({ mod, open: drawerOpen, onClose }: { mod: AdminModule; open: boolean; onClose: () => void }) {
  const { roles, access } = useAuth();
  const { pathname } = useLocation();
  const modules = visibleModules(roles, access);
  const [open, setOpen] = useState<Set<AdminModule>>(() => new Set([mod]));
  useEffect(() => { setOpen((o) => (o.has(mod) ? o : new Set(o).add(mod))); }, [mod]);

  const seen = new Set<string>();
  const sections = modules.map((m) => {
    const items: NavItem[] = [];
    for (const g of NAV[m]) for (const i of g.items) {
      const to = String(i.to);
      if (m === "crm" && to === "/admin") continue;                       // the dashboard has its own link
      if (m !== "settings" && to.startsWith("/admin/settings")) continue; // settings live in their own section
      const key = `${to}|${i.search?.tab ?? ""}`;
      if (seen.has(key) || !canAccessPath(roles, to, access)) continue;
      seen.add(key); items.push(i);
    }
    return { m, items };
  }).filter((x) => x.items.length);
  const [f1, f2] = MODULE_FOOTER[mod];
  // Someone with project work but no sales work sees that group as "Projects", not "CRM".
  const projectsOnly = !["leads", "customers", "quotations", "reports"].some((k) => levelRank(access[k]) > 0) && ["projects", "service"].some((k) => levelRank(access[k]) > 0);
  // Likewise, the Inventory group of someone who only sells at the counter is named "POS".
  const posOnly = levelRank(access["pos"]) > 0 && levelRank(access["inventory"]) === 0;
  const label = (m: AdminModule) => (m === "crm" && projectsOnly ? "Projects" : m === "inventory" && posOnly ? "POS" : MODULE_LABEL[m]);
  const toggle = (m: AdminModule) => setOpen((o) => { const n = new Set(o); if (n.has(m)) n.delete(m); else n.add(m); return n; });

  return (
    <aside className={`side${drawerOpen ? " drawer-open" : ""}`} id="admin-sidebar" aria-label="Menu">
      <button type="button" className="side-close" aria-label="Close menu" onClick={onClose}><X aria-hidden /></button>
      <div className="logo">
        <div className="logo-mark brand"><img src={logoAsset.url} alt="" width={44} height={44} /></div>
        <div>
          <b><span className="brand-uh">Smart Water</span> &amp; Technologies</b>
          <span>Today's Technology For Tomorrow's Environment</span>
        </div>
      </div>
      <nav className="nav nav-acc" aria-label="Main">
        {canAccessPath(roles, "/admin", access) && (
          <Link to="/admin" activeOptions={{ exact: true }} activeProps={{ className: "on" }} className="dash-link">
            <LayoutDashboard aria-hidden />
            Dashboard
          </Link>
        )}
        {sections.map(({ m, items }) => {
          const Ico = MODULE_ICON[m];
          const isOpen = open.has(m);
          return (
            <div key={m} className={`grp${isOpen ? " open" : ""}${m === mod ? " cur" : ""}`}>
              <button type="button" className="grp-head" aria-expanded={isOpen} aria-controls={`grp-${m}`} onClick={() => toggle(m)}>
                <span className="grp-ico"><Ico aria-hidden /></span>
                <span className="grp-name">{label(m)}</span>
                <ChevronDown className="grp-chev" aria-hidden />
              </button>
              <div className="grp-body" id={`grp-${m}`}>
                <div className="grp-inner">
                  {items.map((i, idx) => (
                    <Link
                      key={`${String(i.to)}${i.label}`}
                      to={i.to}
                      {...(i.search ? { search: i.search } : {})}
                      activeOptions={{ exact: !!i.exact, includeSearch: !!i.search }}
                      activeProps={{ className: "on" }}
                      style={{ ["--d" as string]: `${idx * 28}ms` }}
                      tabIndex={isOpen ? 0 : -1}
                    >
                      <i.icon aria-hidden />
                      {i.label === "Dashboard" ? "Overview" : i.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </nav>
      <div className="side-foot">
        {f1}
        <br />
        {f2}
      </div>
    </aside>
  );
}

function ScopeSelect({ mod }: { mod: AdminModule }) {
  const { user, hasRole } = useAuth();
  const { pathname } = useLocation();
  const { data } = useQuery({ queryKey: ["settings", "master"], queryFn: () => api.settings.master() });
  const isWarehouse = mod === "inventory";
  const options = isWarehouse ? data?.warehouses ?? [] : data?.branches ?? [];
  const locked = !hasRole("admin") || (isWarehouse && pathname.startsWith("/admin/inventory/pos") && hasRole("cashier"));
  const own = isWarehouse ? options.find((o) => o.id === user?.warehouse_id) ?? options.find((o) => (o as { branch_id?: string }).branch_id === user?.branch_id) : options.find((o) => o.id === user?.branch_id);
  const [picked, setPicked] = useState<string>("all");
  const allLabel = isWarehouse ? "All warehouses" : "All branches";
  const label = locked ? own?.name ?? allLabel : picked === "all" ? allLabel : options.find((o) => o.id === picked)?.name ?? allLabel;

  if (locked) {
    return <span className="sel" aria-label="Scope" style={{ cursor: "default" }}>{label}</span>;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="sel" type="button">
          {label} <ChevronDown className="i" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setPicked("all")}>{allLabel}</DropdownMenuItem>
        {options.map((o) => (
          <DropdownMenuItem key={o.id} onSelect={() => setPicked(o.id)}>{o.name}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Bell_() {
  const navigate = useNavigate();
  const { data = [] } = useQuery({ queryKey: ["notifications"], queryFn: () => api.notifications.list() });
  const unread = data.filter((n) => !n.is_read).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="ibtn" type="button" aria-label={`Notifications, ${unread} unread`}>
          <Bell className="i" />
          {unread > 0 && <span className="dot" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3 font-semibold">Notifications</div>
        {data.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">You are all caught up.</p>}
        <ul className="max-h-80 overflow-y-auto">
          {data.map((n) => (
            <li key={n.id}>
              <button type="button" className="flex w-full gap-3 px-4 py-3 text-left hover:bg-muted" onClick={() => n.link && navigate({ to: n.link })}>
                <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${n.is_read ? "bg-border" : "bg-primary"}`} />
                <span>
                  <b className="block text-sm">{n.title}</b>
                  <span className="text-xs text-muted-foreground">{n.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function Topbar({ mod, onMenu, menuOpen }: { mod: AdminModule; onMenu: () => void; menuOpen: boolean }) {
  const { user, roles, logout } = useAuth();
  const navigate = useNavigate();
  const placeholder = mod === "inventory" ? "Search products, invoices, parties…" : "Search leads, companies, quotations…";
  const [profile, setProfile] = useState(false);
  const sub = useMemo(() => user?.designation || (user?.roles ?? roles).map((r) => ROLE_LABELS[r]).join(", "), [user, roles]);

  return (
    <header className="top">
      <button type="button" className="menu-btn" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="admin-sidebar" onClick={onMenu}><Menu aria-hidden /></button>
      <label className="search">
        <Search className="i" />
        <input type="search" placeholder={placeholder} aria-label="Search" />
      </label>
      <ScopeSelect mod={mod} />
      <Bell_ />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="me" type="button" aria-label="Account menu">
            <div className="av r">{user?.avatar_url ? <img src={user.avatar_url} alt="" /> : initials(user?.full_name ?? "U")}</div>
            <div>
              <b>{user?.full_name}</b>
              <small>{sub}</small>
            </div>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <div className="text-sm font-semibold">{user?.full_name}</div>
            <div className="text-xs text-muted-foreground">{user?.email}</div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setProfile(true)}>
            <UserCircle className="mr-2 h-4 w-4" /> My profile &amp; photo
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={async () => {
              await logout();
              navigate({ to: "/admin/login", search: { redirect: undefined }, replace: true });
            }}
          >
            <LogOut className="mr-2 h-4 w-4" /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {profile && <ProfileDialog onClose={() => setProfile(false)} />}
    </header>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const mod = moduleOfPath(pathname);
  const [menu, setMenu] = useState(false);
  // On phones the menu is a drawer: it closes when a page is opened, on Esc, or when the overlay is tapped.
  useEffect(() => { setMenu(false); }, [pathname]);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", esc);
    document.body.classList.add("menu-lock");
    return () => { window.removeEventListener("keydown", esc); document.body.classList.remove("menu-lock"); };
  }, [menu]);
  return (
    <div className="app">
      <Sidebar mod={mod} open={menu} onClose={() => setMenu(false)} />
      <div className={`menu-overlay${menu ? " on" : ""}`} onClick={() => setMenu(false)} aria-hidden="true" />
      <div className="main">
        <Topbar mod={mod} menuOpen={menu} onMenu={() => setMenu((m) => !m)} />
        <main className="content anim-page" key={pathname}>{children}</main>
      </div>
    </div>
  );
}
