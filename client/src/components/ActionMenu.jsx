import React, { useState, useRef, useEffect } from 'react';
import { MoreVertical } from 'lucide-react';

export default function ActionMenu({ items = [], ariaLabel = 'Row actions' }) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setOpenUp(window.innerHeight - rect.bottom < 220);
    }
    setOpen((v) => !v);
  };

  const visibleItems = items.filter((item) => item && item.hidden !== true);
  if (visibleItems.length === 0) return null;

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        onClick={toggle}
        aria-label={ariaLabel}
        aria-expanded={open}
        className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#182842] border border-transparent hover:border-[#2E4468] transition-colors"
      >
        <MoreVertical size={15} />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute right-0 z-50 w-48 rounded-xl bg-[#0B1628] border border-[#2E4468] shadow-2xl shadow-black/60 py-1.5 ${
            openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {visibleItems.map((item, idx) => {
            const Icon = item.icon;
            const toneClass = item.danger
              ? 'text-[#F87171] hover:bg-[#7F1D1D]/30'
              : item.warning
              ? 'text-[#FBBF24] hover:bg-[#78350F]/30'
              : item.success
              ? 'text-[#34D399] hover:bg-[#064E3B]/40'
              : 'text-[#E2E8F0] hover:bg-[#182842]';

            return (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onClick?.();
                }}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${toneClass}`}
              >
                {Icon && <Icon size={13} className="shrink-0" />}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
