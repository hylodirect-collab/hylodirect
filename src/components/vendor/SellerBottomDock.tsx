'use client';

import {
  Boxes,
  ClipboardList,
  Home,
  Store,
} from 'lucide-react';

export type SellerWorkspaceTab = 'overview' | 'orders' | 'inventory' | 'plan' | 'settings';

interface SellerBottomDockProps {
  locale: 'en' | 'kn';
  activeTab: SellerWorkspaceTab;
  onSelectTab: (tab: SellerWorkspaceTab) => void;
  pendingOrdersCount?: number;
  variant?: 'desktop' | 'mobile' | 'both';
}

export function SellerBottomDock({
  locale,
  activeTab,
  onSelectTab,
  pendingOrdersCount = 0,
  variant = 'both',
}: SellerBottomDockProps) {
  const isKn = locale === 'kn';

  const items: Array<{
    id: SellerWorkspaceTab;
    label: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { id: 'overview', label: isKn ? 'ಮುಖಪುಟ' : 'Home', icon: Home },
    {
      id: 'orders',
      label: isKn ? 'ಆರ್ಡರ್' : 'Orders',
      icon: ClipboardList,
      badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
    },
    { id: 'inventory', label: isKn ? 'ದಾಸ್ತಾನು' : 'Inventory', icon: Boxes },
    { id: 'settings', label: isKn ? 'ಖಾತೆ' : 'Account', icon: Store },
  ];

  const resolvedActiveTab: SellerWorkspaceTab = activeTab === 'plan' ? 'settings' : activeTab;

  const showDesktop = variant === 'desktop' || variant === 'both';
  const showMobile = variant === 'mobile' || variant === 'both';

  return (
    <>
      {/* Desktop / Large Tablet Unified Navigation Bar */}
      {showDesktop && (
        <nav
          aria-label={isKn ? 'ಮಾರಾಟಗಾರರ ನ್ಯಾವಿಗೇಷನ್' : 'Seller portal navigation'}
          className="hidden grid-cols-4 gap-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 lg:grid"
        >
        {items.map((item) => {
          const Icon = item.icon;
          const active = resolvedActiveTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
              className={`relative flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1E3A8A] ${
                active
                  ? 'bg-[#1E3A8A] text-[#F59E0B]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-[#1E3A8A] dark:hover:text-blue-300'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[11px] font-extrabold leading-none text-[#14295F] tabular-nums">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          );
        })}
        </nav>
      )}

      {/* Persistent Mobile & Tablet 4-Option Bottom Dock (Opaque & Pinned to Viewport Bottom) */}
      {showMobile && (
        <nav
          aria-label={isKn ? 'ಮಾರಾಟಗಾರರ ಬಾಟಮ್ ಡಾಕ್' : 'Seller bottom navigation'}
          style={{ position: 'fixed', bottom: 0, left: 0, right: 0 }}
          className="z-50 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_-12px_rgba(15,23,42,0.14)] lg:hidden"
        >
          <div className="mx-auto grid max-w-2xl grid-cols-4">
            {items.map((item) => {
              const Icon = item.icon;
              const active = resolvedActiveTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className={`relative flex h-[54px] flex-col items-center justify-center py-1.5 text-center transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1E3A8A] ${
                    active ? 'text-[#1E3A8A] dark:text-blue-300' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 left-1/2 h-[3px] w-9 -translate-x-1/2 rounded-b-full bg-[#F59E0B] transition-[transform,opacity] ${
                    active ? 'scale-x-100 opacity-100' : 'scale-x-0 opacity-0'
                  }`}
                />
                <span className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {item.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold leading-none text-white tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 max-w-full truncate whitespace-nowrap px-0.5 text-[11px] leading-tight font-bold">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
        </nav>
      )}
    </>
  );
}
