import { Navigate, NavLink, Outlet, Route, Routes, useNavigate } from "react-router-dom";

import { useAuth } from "./auth";
import { LanguageSelect } from "./components/ui";
import { useI18n } from "./i18n";
import AuditPage from "./pages/Audit";
import DashboardPage from "./pages/Dashboard";
import HelpPage from "./pages/Help";
import InvitePage from "./pages/Invite";
import KeysPage from "./pages/Keys";
import LicensesPage from "./pages/Licenses";
import LoginPage from "./pages/Login";
import ProjectDetailPage from "./pages/ProjectDetail";
import ProjectsPage from "./pages/Projects";
import ResetPasswordPage from "./pages/ResetPassword";
import SettingsPage from "./pages/Settings";
import VerifyPage from "./pages/Verify";

type NavIconName = "grid" | "folder" | "shield" | "key" | "license" | "list" | "sliders" | "help";

const NAV: Array<{ to: string; label: string; end: boolean; icon: NavIconName }> = [
  { to: "/", label: "Overview", end: true, icon: "grid" },
  { to: "/projects", label: "Projects", end: false, icon: "folder" },
  { to: "/verify", label: "Verify", end: false, icon: "shield" },
  { to: "/keys", label: "Keys", end: false, icon: "key" },
  { to: "/licenses", label: "Licenses", end: false, icon: "license" },
  { to: "/audit", label: "Audit log", end: false, icon: "list" },
  { to: "/settings", label: "Settings", end: false, icon: "sliders" },
  { to: "/help", label: "Help", end: false, icon: "help" },
];

function NavGlyph({ name }: { name: NavIconName }) {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "grid" && (
        <>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
        </>
      )}
      {name === "folder" && (
        <path d="M3.5 7.2a2 2 0 0 1 2-2h3.6l2 2h7.4a2 2 0 0 1 2 2v8.6a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
      )}
      {name === "shield" && (
        <>
          <path d="M12 3.2 19 6v5.4c0 4.4-2.9 7.6-7 9.4-4.1-1.8-7-5-7-9.4V6Z" />
          <path d="m9.2 12 2 2 3.6-3.8" />
        </>
      )}
      {name === "key" && (
        <>
          <circle cx="8.2" cy="8.2" r="4.2" />
          <path d="m11.2 11.2 8 8" />
          <path d="m16.4 16.4 2.2-2.2" />
        </>
      )}
      {name === "license" && (
        <>
          <path d="M6 3.5h7l5 5v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z" />
          <path d="M13 3.5v5h5" />
          <path d="m8.5 14 2 2 4-4" />
        </>
      )}
      {name === "list" && (
        <>
          <path d="M8.5 6.5h12" />
          <path d="M8.5 12h12" />
          <path d="M8.5 17.5h12" />
          <path d="M4 6.5h.01" />
          <path d="M4 12h.01" />
          <path d="M4 17.5h.01" />
        </>
      )}
      {name === "sliders" && (
        <>
          <path d="M4 6.5h9" />
          <path d="M17.5 6.5H20" />
          <circle cx="15.2" cy="6.5" r="2.1" />
          <path d="M4 17.5h2.5" />
          <path d="M11 17.5h9" />
          <circle cx="8.6" cy="17.5" r="2.1" />
        </>
      )}
      {name === "help" && (
        <>
          <circle cx="12" cy="12" r="8.4" />
          <path d="M9.7 9.5a2.4 2.4 0 1 1 3.3 2.2c-.7.3-1 .8-1 1.5" />
          <path d="M12 16.6h.01" />
        </>
      )}
    </svg>
  );
}

function Shell() {
  const { session, signOut } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark mono">VM</div>
          <div>
            <div className="brand-name">VMark</div>
            <div className="brand-sub">{t("Provenance console")}</div>
          </div>
        </div>

        <nav className="nav">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} title={t(item.label)}>
              <NavGlyph name={item.icon} />
              {t(item.label)}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-user">{session.tenant?.name ?? t("Workspace")}</div>
          <div className="sidebar-user">{session.user.email}</div>
          <LanguageSelect />
          <a className="btn btn-ghost btn-small" href="/site/" target="_blank" rel="noreferrer">
            {t("Website")}
          </a>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              signOut();
              navigate("/login", { replace: true });
            }}
          >
            {t("Sign out")}
          </button>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/invite" element={<InvitePage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<Shell />}>
        <Route index element={<DashboardPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:id" element={<ProjectDetailPage />} />
        <Route path="verify" element={<VerifyPage />} />
        <Route path="keys" element={<KeysPage />} />
        <Route path="licenses" element={<LicensesPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="help" element={<HelpPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
