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
      ? 'bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/40'
      : accent === 'cyan'
      ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40'
      : 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/40';

  return (
    <div className="space-y-4 w-full">
      {/* Full-width Horizontal Sub-Navigation Bar */}
      <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl px-2 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {title && (
          <span className="hidden sm:inline-block text-[10px] font-bold uppercase tracking-wider text-[#64748B] px-2.5 pr-3 border-r border-[#1E304D] whitespace-nowrap shrink-0">
            {title}
          </span>
        )}
        <nav className="flex items-center gap-1.5 min-w-0">
          {items.map((item) => {
            const active = activeId === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange(item.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                  active
                    ? activeStyle
                    : 'text-[#94A3B8] border border-transparent hover:text-white hover:bg-[#101E34]'
                }`}
              >
                {Icon && <Icon size={13} className="shrink-0" />}
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge !== null && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-[#182842] text-[#CBD5E1] shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Section Body — Full Width */}
      <div className="w-full min-w-0">{children}</div>
    </div>
  );
}
