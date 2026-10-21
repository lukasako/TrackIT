import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Bell, CheckCheck, Circle, ClipboardList, Package, Settings2, Truck } from "lucide-react";

import { useAuth } from "../auth/useAuth";
import { getNotificationTypeLabel, loadNotifications, markNotificationRead, persistNotifications } from "../features/notifications/notificationStore";
import type { NotificationFilter, NotificationRecord, NotificationType } from "../features/notifications/types";

const typeOptions: Array<{ value: NotificationType | "ALL"; label: string }> = [
  { value: "ALL", label: "Todos los tipos" },
  { value: "REQUEST", label: "Solicitudes" },
  { value: "SHIPMENT", label: "Envíos" },
  { value: "ASSET", label: "Activos" },
  { value: "SYSTEM", label: "Sistema" },
];

function formatDate(value: string): string {
  const [datePart, timePart = ""] = value.split("T");
  const [year, month, day] = datePart.split("-");
  return `${day}/${month}/${year} · ${timePart.slice(0, 5)} hs`;
}

function getTypeIcon(type: NotificationType) {
  if (type === "REQUEST") return ClipboardList;
  if (type === "SHIPMENT") return Truck;
  if (type === "ASSET") return Package;
  return Settings2;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationRecord[]>(loadNotifications);
  const [filter, setFilter] = useState<NotificationFilter>("ALL");
  const [typeFilter, setTypeFilter] = useState<NotificationType | "ALL">("ALL");

  const userNotifications = useMemo(
    () => notifications.filter((notification) => notification.recipientUserId === user?.id),
    [notifications, user?.id],
  );
  const unreadCount = userNotifications.filter((notification) => notification.readAt === null).length;
  const filteredNotifications = userNotifications.filter((notification) => {
    const matchesRead = filter === "ALL" || (filter === "UNREAD" ? notification.readAt === null : notification.readAt !== null);
    const matchesType = typeFilter === "ALL" || notification.type === typeFilter;
    return matchesRead && matchesType;
  });

  function saveNotifications(next: NotificationRecord[]) {
    persistNotifications(next);
    setNotifications(next);
  }

  function toggleRead(notification: NotificationRecord) {
    const updated = markNotificationRead(notification, notification.readAt === null);
    saveNotifications(notifications.map((item) => item.id === notification.id ? updated : item));
  }

  function openNotification(notification: NotificationRecord) {
    if (notification.readAt === null) {
      saveNotifications(notifications.map((item) => item.id === notification.id ? markNotificationRead(item, true) : item));
    }
    navigate(notification.href);
  }

  function markAllRead() {
    const next = notifications.map((notification) => notification.recipientUserId === user?.id && notification.readAt === null ? markNotificationRead(notification, true) : notification);
    saveNotifications(next);
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400">
            <Bell size={17} aria-hidden="true" />
            Centro de notificaciones
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Notificaciones</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">Consultá los avisos de solicitudes, envíos, activos y eventos del sistema.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 dark:border-white/10 dark:bg-white/[0.04]">
            <p className="text-xs text-slate-500 dark:text-slate-400">Sin leer</p>
            <p className="text-xl font-semibold text-slate-950 dark:text-white">{unreadCount}</p>
          </div>
          <button type="button" onClick={markAllRead} disabled={unreadCount === 0} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
            <CheckCheck size={17} aria-hidden="true" /> Marcar todo como leído
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#11141b] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2" aria-label="Filtrar por estado">
          {([{ value: "ALL", label: "Todas" }, { value: "UNREAD", label: "Sin leer" }, { value: "READ", label: "Leídas" }] as const).map((option) => (
            <button key={option.value} type="button" onClick={() => setFilter(option.value)} aria-pressed={filter === option.value} className={`rounded-lg px-3 py-2 text-sm font-medium transition ${filter === option.value ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300" : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/5"}`}>
              {option.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <span>Tipo</span>
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as NotificationType | "ALL")} className="min-w-40 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/10 dark:bg-[#171b24] dark:text-slate-100">
            {typeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      </div>

      <div className="space-y-3">
        {filteredNotifications.map((notification) => {
          const Icon = getTypeIcon(notification.type);
          const isUnread = notification.readAt === null;
          return (
            <article key={notification.id} className={`rounded-2xl border p-4 transition sm:p-5 ${isUnread ? "border-indigo-200 bg-indigo-50/50 dark:border-indigo-500/30 dark:bg-indigo-500/[0.06]" : "border-slate-200 bg-white dark:border-white/10 dark:bg-[#11141b]"}`}>
              <div className="flex items-start gap-3 sm:gap-4">
                <div className={`mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-xl ${isUnread ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300" : "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300"}`}>
                  <Icon size={20} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold text-slate-950 dark:text-white">{notification.title}</h2>
                    {isUnread && <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">Nuevo</span>}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-white/5 dark:text-slate-300">{getNotificationTypeLabel(notification.type)}</span>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">{notification.message}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-500">
                    <span>{formatDate(notification.createdAt)}</span>
                    {notification.relatedCode && <span>Referencia: {notification.relatedCode}</span>}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => openNotification(notification)} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700">Ver detalle</button>
                    <button type="button" onClick={() => toggleRead(notification)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                      {isUnread ? <CheckCheck size={16} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}
                      {isUnread ? "Marcar como leída" : "Marcar como no leída"}
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
        {filteredNotifications.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 px-6 py-14 text-center dark:border-white/15">
            <Bell className="mx-auto mb-3 text-slate-400" size={30} aria-hidden="true" />
            <h2 className="font-semibold text-slate-900 dark:text-white">No hay notificaciones para mostrar</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Probá cambiar los filtros o volvé más tarde.</p>
          </div>
        )}
      </div>
    </div>
  );
}
