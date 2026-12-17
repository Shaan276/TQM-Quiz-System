import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Bell,
  CheckCheck,
  Check,
  Trash2,
  ExternalLink,
  Megaphone,
  Send,
  Filter,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Info
} from 'lucide-react';

export default function NotificationsView({ setActiveRoute }) {
  const { accessToken, user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [showComposer, setShowComposer] = useState(false);
  const [broadcast, setBroadcast] = useState({ title: '', message: '', audienceRole: 'ALL', isGlobal: false });
  const [statusMsg, setStatusMsg] = useState('');

  const role = (user?.role || '').toUpperCase();
  const canBroadcast = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) || Boolean(user?.isHOD);

  const fetchNotifications = async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/v1/notifications?limit=100', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setNotifications(data.data.notifications || []);
        setUnreadCount(data.data.unreadCount || 0);
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, [accessToken]);

  const markAsRead = async (id) => {
    try {
      const res = await fetch(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: 1 } : n));
        setUnreadCount(data.data.unreadCount ?? Math.max(0, unreadCount - 1));
      }
    } catch {}
  };

  const markAllRead = async () => {
    try {
      const res = await fetch('/api/v1/notifications/read-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setNotifications(prev => prev.map(n => ({ ...n, is_read: 1 })));
        setUnreadCount(0);
      }
    } catch {}
  };

  const deleteNotification = async (id) => {
    if (String(id).startsWith('ann:')) return;
    try {
      const res = await fetch(`/api/v1/notifications/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setNotifications(prev => prev.filter(n => n.id !== id));
        setUnreadCount(data.data.unreadCount ?? unreadCount);
      }
    } catch {}
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    setStatusMsg('');
    try {
      const res = await fetch('/api/v1/notifications/broadcast', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(broadcast)
      });
      const data = await res.json();
      if (data.success) {
        setBroadcast({ title: '', message: '', audienceRole: 'ALL', isGlobal: false });
        setShowComposer(false);
        setStatusMsg(`Notification sent to ${data.data.recipientCount || 0} recipient(s).`);
        fetchNotifications();
      } else {
        setStatusMsg(data.error?.message || 'Failed to send notification.');
      }
    } catch {
      setStatusMsg('Network error while sending notification.');
    }
  };

  const handleNavigate = (notif) => {
    if (!notif.is_read) markAsRead(notif.id);
    if (notif.link_url && setActiveRoute) {
      const route = notif.link_url.replace(/^\/?#?/, '').split('?')[0];
      if (route && route !== 'notifications' && route !== 'announcements') {
        setActiveRoute(route);
      }
    }
  };

  const filtered = notifications.filter((n) => {
    if (filter === 'UNREAD') return !n.is_read;
    if (filter === 'NOTICES') return n.isAnnouncement || n.type === 'ANNOUNCEMENT';
    if (filter === 'REQUESTS') return (n.link_url || '').includes('questions-requests') || (n.title || '').toLowerCase().includes('request') || (n.title || '').toLowerCase().includes('clarification');
    return true;
  });

  const renderIcon = (notif) => {
    if (notif.isAnnouncement || notif.type === 'ANNOUNCEMENT') return <Megaphone size={16} className="text-[#FBBF24]" />;
    if (notif.type === 'ACTION_REQUIRED' || notif.type === 'WARNING') return <AlertCircle size={16} className="text-[#F59E0B]" />;
    if (notif.type === 'SUCCESS') return <CheckCircle2 size={16} className="text-[#34D399]" />;
    if (notif.type === 'INFO') return <Info size={16} className="text-[#38BDF8]" />;
    return <Sparkles size={16} className="text-[#38BDF8]" />;
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-3">
            <Bell className="text-[#38BDF8]" size={26} />
            Notifications
            {unreadCount > 0 && (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30 font-mono">
                {unreadCount} Unread
              </span>
            )}
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Assessment updates, request responses, clarifications, and institutional notices.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="btn-secondary text-xs py-2 px-3.5 font-bold flex items-center gap-1.5"
            >
              <CheckCheck size={14} /> Mark All Read
            </button>
          )}
          {canBroadcast && (
            <button
              type="button"
              onClick={() => setShowComposer(v => !v)}
              className="btn-emerald-primary text-xs py-2 px-4 font-bold flex items-center gap-1.5"
            >
              <Send size={14} /> Send Notice
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-[#34D399] font-semibold">
          {statusMsg}
        </div>
      )}

      {canBroadcast && showComposer && (
        <form onSubmit={handleBroadcast} className="dashboard-card p-5 space-y-3 border border-[#38BDF8]/30">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Megaphone size={15} className="text-[#FBBF24]" />
            Broadcast Institutional Notification
          </h3>
          <input
            type="text"
            placeholder="Notification Title"
            value={broadcast.title}
            onChange={(e) => setBroadcast(p => ({ ...p, title: e.target.value }))}
            className="input-field text-xs w-full py-2"
            required
          />
          <textarea
            rows={3}
            placeholder="Write your notice or schedule update..."
            value={broadcast.message}
            onChange={(e) => setBroadcast(p => ({ ...p, message: e.target.value }))}
            className="input-field text-xs w-full py-2"
            required
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <select
                value={broadcast.audienceRole}
                onChange={(e) => setBroadcast(p => ({ ...p, audienceRole: e.target.value }))}
                className="input-field text-xs py-1.5"
              >
                <option value="ALL">All Institutional Members</option>
                <option value="STUDENT">Students Only</option>
                <option value="TEACHER">Teachers Only</option>
              </select>
              {role === 'SUPER_ADMIN' && (
                <label className="flex items-center gap-1.5 text-xs text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={broadcast.isGlobal}
                    onChange={(e) => setBroadcast(p => ({ ...p, isGlobal: e.target.checked }))}
                  />
                  Global Platform Notice
                </label>
              )}
            </div>
            <button type="submit" className="btn-emerald-primary text-xs py-2 px-5 font-bold">
              Send Notification
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <Filter size={14} className="text-[#64748B] mr-1" />
        {[
          { key: 'ALL', label: `All (${notifications.length})` },
          { key: 'UNREAD', label: `Unread (${unreadCount})` },
          { key: 'REQUESTS', label: 'Requests & Clarifications' },
          { key: 'NOTICES', label: 'Institutional Notices' }
        ].map(tab => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filter === tab.key
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40'
                : 'bg-[#0B111D] text-[#94A3B8] border border-[#1E2D4A] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Notifications List */}
      <div className="space-y-3">
        {loading ? (
          <div className="dashboard-card p-10 text-center text-xs text-[#94A3B8]">
            Loading notifications...
          </div>
        ) : filtered.length === 0 ? (
          <div className="dashboard-card p-12 text-center space-y-2">
            <Bell size={28} className="mx-auto text-[#64748B] opacity-50" />
            <p className="text-sm font-bold text-white">No notifications in this view</p>
            <p className="text-xs text-[#64748B]">Updates for quizzes, requests, and institutional notices will appear here.</p>
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.id}
              onClick={() => handleNavigate(n)}
              className={`dashboard-card p-4 flex items-start justify-between gap-4 cursor-pointer transition-all hover:border-[#38BDF8]/40 ${
                !n.is_read ? 'bg-[#101C32] border-[#38BDF8]/30' : ''
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-[#0B111D] border border-[#1E2D4A] shrink-0 mt-0.5">
                  {renderIcon(n)}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className={`text-sm font-bold ${!n.is_read ? 'text-white' : 'text-[#CBD5E1]'}`}>
                      {n.title}
                    </h3>
                    {!n.is_read && (
                      <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                    )}
                    {n.isAnnouncement && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30 font-bold">
                        Notice
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">{n.message}</p>
                  <div className="flex items-center gap-3 text-[10px] text-[#64748B] pt-1">
                    <span>{new Date(n.created_at).toLocaleString()}</span>
                    {n.link_url && !n.link_url.includes('notifications') && (
                      <span className="text-[#38BDF8] inline-flex items-center gap-1 font-semibold">
                        Open <ExternalLink size={10} />
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markAsRead(n.id)}
                    title="Mark as read"
                    className="p-1.5 rounded-lg bg-[#0B111D] border border-[#1E2D4A] text-[#94A3B8] hover:text-[#34D399]"
                  >
                    <Check size={14} />
                  </button>
                )}
                {!n.isAnnouncement && (
                  <button
                    type="button"
                    onClick={() => deleteNotification(n.id)}
                    title="Delete"
                    className="p-1.5 rounded-lg bg-[#0B111D] border border-[#1E2D4A] text-[#94A3B8] hover:text-[#F43F5E]"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
