import React from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { LayoutDashboard, Inbox, Bot, Brain, LogOut, ExternalLink } from "lucide-react";

const NavItem = ({ to, icon: Icon, label, testid }) => (
  <NavLink
    to={to}
    data-testid={testid}
    className={({ isActive }) =>
      `flex items-center gap-3 px-4 py-3 border-b border-line text-sm transition-colors duration-200 ${
        isActive ? "bg-ink text-white" : "text-ink hover:bg-surface2"
      }`
    }
  >
    <Icon size={18} strokeWidth={1.75} />
    <span className="font-medium tracking-tight">{label}</span>
  </NavLink>
);

export default function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white flex">
      {/* Sidebar */}
      <aside className="w-64 border-r border-line bg-white sticky top-0 h-screen flex flex-col" data-testid="app-sidebar">
        <div className="p-6 border-b border-line">
          <Link to="/dashboard" className="block" data-testid="sidebar-logo">
            <div className="font-display font-black text-2xl tracking-tighter leading-none">
              AI<span className="text-electric">.</span>WORKFORCE
            </div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mt-1">
              Autonomous Freelancers
            </div>
          </Link>
        </div>

        <nav className="flex-1">
          <NavItem to="/dashboard" icon={LayoutDashboard} label="Control Room" testid="nav-dashboard" />
          <NavItem to="/jobs" icon={Inbox} label="Job Inbox" testid="nav-jobs" />
          <NavItem to="/agents" icon={Bot} label="Agents" testid="nav-agents" />
          <NavItem to="/memories" icon={Brain} label="Client Memory" testid="nav-memories" />
          <a
            href="/portal"
            target="_blank"
            rel="noreferrer"
            data-testid="nav-portal"
            className="flex items-center gap-3 px-4 py-3 border-b border-line text-sm text-ink2 hover:bg-surface2 transition-colors duration-200"
          >
            <ExternalLink size={18} strokeWidth={1.75} />
            <span className="font-medium tracking-tight">Open Client Portal</span>
          </a>
        </nav>

        <div className="border-t border-line p-4">
          {user && (
            <div className="flex items-center gap-3 mb-3" data-testid="sidebar-user">
              {user.picture ? (
                <img src={user.picture} alt={user.name} className="w-9 h-9 object-cover" />
              ) : (
                <div className="w-9 h-9 bg-ink text-white grid place-items-center font-display font-bold">
                  {user.name?.[0]?.toUpperCase() || "?"}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{user.name}</div>
                <div className="text-xs text-ink2 truncate">{user.email}</div>
              </div>
            </div>
          )}
          <button
            onClick={logout}
            data-testid="logout-btn"
            className="w-full flex items-center justify-center gap-2 border border-ink text-ink text-sm font-semibold py-2 hover:bg-ink hover:text-white transition-colors duration-200"
          >
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}
