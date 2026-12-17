import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  Command,
  LayoutDashboard,
  PlusCircle,
  Database,
  Radio,
  Bookmark,
  History,
  BarChart3,
  Calendar,
  MessageSquare,
  Megaphone,
  GraduationCap,
  BookMarked,
  FolderKanban,
  ClipboardCheck,
  LifeBuoy,
  ShieldCheck,
  User,
  X
} from 'lucide-react';

export function getAuthorizedQuickRoutes(user) {
  if (!user) return [];
  const wsType = (user.workspaceType || user.accountType || 'INSTITUTIONAL').toUpperCase();
  const isIndividual = wsType === 'INDIVIDUAL';
  const role = (user.role || '').toUpperCase();

  let items = [];
  if (isIndividual) {
    items = [
      { route: 'creator-dashboard', label: 'Dashboard & My Quizzes', group: 'Individual', icon: LayoutDashboard },
      { route: 'quiz-studio', label: 'Create Quiz (Studio)', group: 'Individual', icon: PlusCircle },
      { route: 'question-bank', label: 'Question Bank', group: 'Individual', icon: Database },
      { route: 'live-session', label: 'Join Quiz (PIN)', group: 'Individual', icon: Radio },
      { route: 'saved-questions', label: 'Saved Questions', group: 'Records', icon: Bookmark },
      { route: 'attempt-history', label: 'Past Attempts & Scores', group: 'Records', icon: History },
      { route: 'teacher-insights', label: 'Performance Analytics', group: 'Records', icon: BarChart3 },
      { route: 'assessment-calendar', label: 'Assessment Calendar', group: 'Planning', icon: Calendar },
      { route: 'questions-requests', label: 'Questions & Requests', group: 'Planning', icon: MessageSquare }
    ];
  } else if (role === 'STUDENT' || role === 'LEARNER') {
    items = [
      { route: 'learner-dashboard', label: 'Dashboard & Assessment Hub', group: 'Learner', icon: GraduationCap },
      { route: 'assessment-calendar', label: 'Assessment Calendar', group: 'Learner', icon: Calendar },
      { route: 'live-session', label: 'Join Live Game (PIN)', group: 'Learner', icon: Radio },
      { route: 'mistake-notebook', label: 'Mistake Notebook', group: 'Review', icon: BookMarked },
      { route: 'saved-questions', label: 'Saved Questions', group: 'Review', icon: Bookmark },
      { route: 'attempt-history', label: 'Past Attempts & Analytics', group: 'Review', icon: History },
      { route: 'questions-requests', label: 'Questions & Custom Requests', group: 'Support', icon: MessageSquare },
      { route: 'announcements', label: 'Announcements', group: 'Campus', icon: Megaphone }
    ];
  } else if (role === 'TEACHER' || role === 'CREATOR') {
    items = [
      { route: 'creator-dashboard', label: 'Dashboard & Quizzes', group: 'Studio', icon: FolderKanban },
      { route: 'quiz-studio', label: 'Quiz Studio', group: 'Studio', icon: PlusCircle },
      { route: 'question-bank', label: 'Question Bank', group: 'Studio', icon: Database },
      { route: 'teacher-insights', label: 'Question & Class Insights', group: 'Analytics', icon: BarChart3 },
      { route: 'questions-requests', label: 'Student Requests', group: 'Review', icon: MessageSquare },
      { route: 'assessment-calendar', label: 'Assessment Calendar', group: 'Planning', icon: Calendar },
      { route: 'announcements', label: 'Announcements', group: 'Campus', icon: Megaphone }
    ];
  } else if (role === 'HOD') {
    items = [
      { route: 'hod-dashboard', label: 'HOD Overview & Reports', group: 'Oversight', icon: ClipboardCheck },
      { route: 'assessment-calendar', label: 'Department Schedule', group: 'Oversight', icon: Calendar },
      { route: 'announcements', label: 'Announcements', group: 'Campus', icon: Megaphone }
    ];
  } else if (role === 'SUPPORT') {
    items = [
      { route: 'support-dashboard', label: 'Tickets & Lookup', group: 'Helpdesk', icon: LifeBuoy },
      { route: 'announcements', label: 'System Notices', group: 'Helpdesk', icon: Megaphone }
    ];
  } else if (role === 'ORG_ADMIN') {
    items = [
      { route: 'admin-dashboard', label: 'Members & Academic Structure', group: 'Admin', icon: ShieldCheck },
      { route: 'announcements', label: 'College Announcements', group: 'Admin', icon: Megaphone },
      { route: 'assessment-calendar', label: 'Assessment Calendar', group: 'Admin', icon: Calendar }
    ];
  } else if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
    items = [
      { route: 'admin-dashboard', label: 'Organizations & Control', group: 'Platform', icon: ShieldCheck },
      { route: 'support-dashboard', label: 'Support Management', group: 'Platform', icon: LifeBuoy },
      { route: 'announcements', label: 'System Announcements', group: 'Platform', icon: Megaphone },
      { route: 'assessment-calendar', label: 'Assessment Calendar', group: 'Platform', icon: Calendar }
    ];
  }

  items.push({ route: 'profile', label: 'My Profile & Institutional ID', group: 'Account', icon: User });
  return items.map((item, idx) => ({
    ...item,
    shortcut: idx < 9 ? `Alt+${idx + 1}` : null
  }));
}

export default function QuickNavPalette({ user, activeRoute, setActiveRoute, isOpen, setIsOpen }) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  const routes = useMemo(() => getAuthorizedQuickRoutes(user), [user]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return routes;
    return routes.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.group.toLowerCase().includes(q) ||
        r.route.toLowerCase().includes(q)
    );
  }, [routes, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  // Global keyboard shortcuts (disabled during active quiz attempt)
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e) => {
      if (activeRoute === 'quiz-attempt') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
        return;
      }

      if (isOpen && e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        return;
      }

      // Alt + 1..9 direct jump shortcuts
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        if (routes[idx]) {
          e.preventDefault();
          setIsOpen(false);
          setActiveRoute(routes[idx].route);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, activeRoute, isOpen, routes, setActiveRoute, setIsOpen]);

  if (!isOpen || !user) return null;

  const handleKeyDownInInput = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      setActiveRoute(filtered[selectedIndex].route);
      setIsOpen(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/75 backdrop-blur-sm animate-fadeIn"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#0D1524] border border-[#1E2D4A] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#1B2A44]">
          <Search size={16} className="text-[#34D399] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDownInInput}
            placeholder="Quick Jump to any page... (Type to filter, ↑↓ + Enter)"
            className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[#64748B]"
          />
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="p-1 rounded-lg text-[#94A3B8] hover:text-white"
            aria-label="Close quick navigation"
          >
            <X size={15} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B]">
              No matching pages in your workspace.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              const isCurrent = activeRoute === item.route;
              return (
                <button
                  key={`${item.route}-${item.label}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    setActiveRoute(item.route);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left text-xs transition-all ${
                    isSelected
                      ? 'bg-[#10B981]/15 text-white border border-[#10B981]/40'
                      : 'text-[#CBD5E1] hover:bg-[#132238] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon size={15} className={isSelected ? 'text-[#34D399]' : 'text-[#94A3B8]'} />
                    <div className="min-w-0">
                      <span className="font-bold block truncate">{item.label}</span>
                      <span className="text-[10px] text-[#64748B] uppercase tracking-wider">{item.group}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded bg-[#38BDF8]/15 text-[#38BDF8] text-[10px] font-bold">
                        Active
                      </span>
                    )}
                    {item.shortcut && (
                      <kbd className="px-2 py-0.5 rounded bg-[#080D14] border border-[#1F304E] text-[10px] font-mono text-[#94A3B8]">
                        {item.shortcut}
                      </kbd>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[#1B2A44] bg-[#0A101A] flex items-center justify-between text-[11px] text-[#64748B]">
          <span className="flex items-center gap-1.5">
            <Command size={12} /> Press <kbd className="px-1.5 py-0.5 rounded bg-[#132238] text-[#CBD5E1] font-mono">Ctrl+K</kbd> or <kbd className="px-1.5 py-0.5 rounded bg-[#132238] text-[#CBD5E1] font-mono">Alt+1..9</kbd>
          </span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
