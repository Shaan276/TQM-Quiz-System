import React from 'react';

export default function SecondaryNavLayout({
  title,
  items = [],
  activeId,
  onChange,
  accent = 'emerald',
  children
}) {
  const activeStyle =
    accent === 'amber'
      ? 'bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/35'
      : accent === 'cyan'
      ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/35'
      : 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/35';

  const activePillStyle =
    accent === 'amber'
      ? 'bg-[#F59E0B]/20 text-[#FBBF24] border-[#F59E0B]/40'
      : accent === 'cyan'
      ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/40'
      : 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/40';

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start">
      {/* Desktop Secondary Vertical Sidebar */}
      <aside className="hidden lg:block w-56 shrink-0 sticky top-20 rounded-xl bg-[#0B1628] border border-[#1E304D] p-3">
        {title && (
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8] px-2.5 pb-2 mb-2 border-b border-[#1E304D]">
            {title}
          </p>
        )}
        <nav className="space-y-1">
          {items.map((item) => {
            const active = activeId === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-all text-left ${
                  active
                    ? activeStyle
                    : 'text-[#94A3B8] border border-transparent hover:text-white hover:bg-[#101E34]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {Icon && <Icon size={13} className="shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge !== null && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#182842] text-[#CBD5E1] shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile / Tablet horizontal scroll tabs */}
      <div className="lg:hidden w-full flex items-center gap-2 overflow-x-auto pb-1">
        {items.map((item) => {
          const active = activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                active
                  ? activePillStyle
                  : 'bg-[#0B1628] text-[#94A3B8] border-[#1E304D] hover:text-white'
              }`}
            >
              {item.label}
              {item.badge !== undefined && item.badge !== null ? ` (${item.badge})` : ''}
            </button>
          );
        })}
      </div>

      {/* Section Body */}
      <div className="flex-1 min-w-0 w-full">{children}</div>
    </div>
  );
}
