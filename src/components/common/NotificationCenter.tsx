import React from 'react';
import {
  Bell,
  X,
  CheckCheck,
  AlertTriangle,
  AlertCircle,
  Info,
  Check,
} from 'lucide-react';
import type { SystemNotification } from '../../types/operations';

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: SystemNotification[];
  unreadCount: number;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onNavigate?: (entityType: string | null, entityId: string | null) => void;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  isOpen,
  onClose,
  notifications,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
}) => {
  if (!isOpen) return null;

  const getSeverityStyle = (sev: SystemNotification['severity']) => {
    if (sev === 'critical') {
      return {
        bg: 'bg-rose-50 border-rose-200',
        icon: <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />,
        badge: 'bg-rose-100 text-rose-800',
      };
    }
    if (sev === 'warning') {
      return {
        bg: 'bg-amber-50 border-amber-200',
        icon: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />,
        badge: 'bg-amber-100 text-amber-800',
      };
    }
    return {
      bg: 'bg-blue-50 border-blue-200',
      icon: <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />,
      badge: 'bg-blue-100 text-blue-800',
    };
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px] no-print">
      <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold">Notifications &amp; Operational Alerts</h3>
              <p className="text-[11px] text-slate-400">
                {unreadCount} unread alert{unreadCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                Mark all read
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
              aria-label="Close notifications"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50">
          {notifications.length === 0 ? (
            <div className="text-center py-16 text-slate-500 text-sm">
              <Bell className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              No alerts or operational reminders right now.
            </div>
          ) : (
            notifications.map(n => {
              const st = getSeverityStyle(n.severity);
              return (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.isRead) onMarkRead(n.id);
                    onNavigate?.(n.entityType, n.entityId);
                  }}
                  className={`p-3.5 rounded-xl border transition cursor-pointer ${
                    n.isRead
                      ? 'bg-white border-slate-200 opacity-75 hover:opacity-100'
                      : `${st.bg} shadow-sm`
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      {st.icon}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">{n.title}</span>
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${st.badge}`}>
                            {n.category}
                          </span>
                          {!n.isRead && (
                            <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                          )}
                        </div>
                        <p className="text-xs text-slate-700 mt-1 leading-relaxed">{n.message}</p>
                        <p className="text-[10px] text-slate-400 mt-1.5">
                          {new Date(n.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onMarkRead(n.id);
                        }}
                        title="Mark as read"
                        className="p-1 rounded hover:bg-white/80 text-slate-500 hover:text-slate-900 shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
