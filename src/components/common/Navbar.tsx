import React, { useState } from 'react';
import type { DocumentType } from '../../types/documents';
import type { AuthUser } from '../../types/auth';
import {
  FileText,
  Receipt,
  FileCheck2,
  Settings,
  LayoutDashboard,
  Users,
  ShieldAlert,
  Wrench,
  Package,
  BarChart3,
  Shield,
  Bell,
  LogOut,
  KeyRound,
  ChevronDown,
} from 'lucide-react';

export type AppSection =
  | 'dashboard'
  | 'customers'
  | 'document'
  | 'amc_ops'
  | 'service_calls'
  | 'inventory'
  | 'reports'
  | 'admin';

interface NavbarProps {
  user: AuthUser;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  activeType: DocumentType;
  onSelectType: (type: DocumentType) => void;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenChangePassword: () => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  activeSection,
  onSelectSection,
  activeType,
  onSelectType,
  unreadNotifications,
  onOpenNotifications,
  onOpenSettings,
  onOpenChangePassword,
  onLogout,
}) => {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const isDocView = activeSection === 'document';
  const isAdmin = user.role === 'Administrator';
  const isManagerOrAdmin = user.role === 'Administrator' || user.role === 'Manager';

  const navBtnClass = (active: boolean) =>
    `flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
      active
        ? 'bg-blue-600 text-white shadow-sm'
        : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
    }`;

  return (
    <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-40 no-print shadow-md">
      <div className="max-w-[1840px] mx-auto px-2.5 sm:px-4 min-h-[3.5rem] py-1.5 flex items-center justify-between gap-2">
        {/* Brand & App Title */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shadow-inner overflow-hidden border border-blue-400">
            <img
              src="/assets/craft_comfort_stamp.png"
              alt="Craft Comfort Logo"
              className="w-6 h-6 object-contain filter brightness-110"
            />
          </div>
          <div className="hidden 2xl:block">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-xs tracking-wide text-white">
                CRAFT COMFORT
              </span>
              <span className="bg-emerald-900/80 text-emerald-200 text-[9.5px] font-bold px-1.5 py-0.5 rounded border border-emerald-700">
                HVAC
              </span>
            </div>
            <p className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">
              Enterprise Business Platform
            </p>
          </div>
        </div>

        {/* Primary Enterprise Navigation */}
        <nav className="flex flex-wrap items-center justify-center bg-slate-800/90 p-1 rounded-xl border border-slate-700 gap-0.5">
          <button
            onClick={() => onSelectSection('dashboard')}
            className={navBtnClass(activeSection === 'dashboard')}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </button>

          <button
            onClick={() => onSelectSection('customers')}
            className={navBtnClass(activeSection === 'customers')}
          >
            <Users className="w-3.5 h-3.5" />
            <span>CRM</span>
          </button>

          <div className="w-px h-5 bg-slate-700 mx-0.5 shrink-0" />

          <button
            onClick={() => {
              onSelectType('quotation');
              onSelectSection('document');
            }}
            className={navBtnClass(isDocView && activeType === 'quotation')}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Quotation</span>
          </button>

          <button
            onClick={() => {
              onSelectType('invoice');
              onSelectSection('document');
            }}
            className={navBtnClass(isDocView && activeType === 'invoice')}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Invoice</span>
          </button>

          <button
            onClick={() => {
              onSelectType('amc');
              onSelectSection('document');
            }}
            className={navBtnClass(isDocView && activeType === 'amc')}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>AMC Doc</span>
          </button>

          <div className="w-px h-5 bg-slate-700 mx-0.5 shrink-0" />

          <button
            onClick={() => onSelectSection('amc_ops')}
            className={navBtnClass(activeSection === 'amc_ops')}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>AMC Ops</span>
          </button>

          <button
            onClick={() => onSelectSection('service_calls')}
            className={navBtnClass(activeSection === 'service_calls')}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Service</span>
          </button>

          <button
            onClick={() => onSelectSection('inventory')}
            className={navBtnClass(activeSection === 'inventory')}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Inventory</span>
          </button>

          {isManagerOrAdmin && (
            <button
              onClick={() => onSelectSection('reports')}
              className={navBtnClass(activeSection === 'reports')}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Reports</span>
            </button>
          )}

          {isAdmin && (
            <button
              onClick={() => onSelectSection('admin')}
              className={navBtnClass(activeSection === 'admin')}
            >
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              <span>Admin</span>
            </button>
          )}
        </nav>

        {/* Right Controls: Notifications, Admin Settings, User Profile */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={onOpenNotifications}
            className="relative p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
            title="Notifications & Reminders"
            aria-label="Open notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </button>

          {isAdmin && (
            <button
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition"
              title="Configure Company Profile & Banking Details (Administrator Only)"
            >
              <Settings className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden lg:inline">Company</span>
            </button>
          )}

          {/* User Dropdown */}
          <div className="relative">
            <button
              onClick={() => setUserMenuOpen(v => !v)}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs transition"
            >
              <div className="text-left leading-tight hidden sm:block">
                <p className="font-semibold text-white max-w-[110px] truncate">{user.fullName}</p>
                <p className="text-[10px] text-emerald-400 font-medium">{user.role}</p>
              </div>
              <span className="sm:hidden font-bold text-white">{user.username}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {userMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setUserMenuOpen(false)}
                />
                <div className="absolute right-0 mt-1.5 w-56 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 text-slate-700">
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <p className="text-xs font-bold text-slate-900">{user.fullName}</p>
                    <p className="text-[11px] text-slate-500">
                      @{user.username} · <span className="font-semibold text-blue-700">{user.role}</span>
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setUserMenuOpen(false);
                      onOpenChangePassword();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 font-medium"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                    Change Password
                  </button>
                  <button
                    onClick={() => {
                      setUserMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-rose-700 hover:bg-rose-50 flex items-center gap-2 font-semibold"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
