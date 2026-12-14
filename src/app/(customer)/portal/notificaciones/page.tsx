import Link from "next/link";
import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { formatDateTime } from "@/lib/money";
import {
  getPreferences, listNotifications, unreadCount,
} from "@/modules/notifications/service";
import {
  markAllNotificationsReadAction, markNotificationReadAction, updateNotificationPreferenceAction,
} from "@/modules/notifications/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Notificaciones" };

const TYPE_ICON: Record<string, string> = {
  ORDER_RECEIVED: "📥", ORDER_UPDATED: "📦", QUOTATION_ISSUED: "🧾", QUOTATION_ACCEPTED: "✅",
  ORDER_CONFIRMED: "🤝", PAYMENT_REGISTERED: "💳", INVOICE_ISSUED: "🧮", SHIPMENT_UPDATED: "🚚",
  DELIVERY_COMPLETED: "📬", SYSTEM: "⚙️",
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/portal/notificaciones");
  const [notifications, unread, preferences] = await Promise.all([
    listNotifications(ctx, { limit: 60 }),
    unreadCount(ctx),
    getPreferences(ctx),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Notificaciones</h1>
          <div className="breadcrumb">{unread} sin leer — preferencias por tipo (in-app activo; email/WhatsApp preparados)</div>
        </div>
        <form action={markAllNotificationsReadAction}>
          <button className="btn btn-ghost btn-sm" type="submit">Marcar todas como leídas</button>
        </form>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <section className="panel">
        <b className="text-[15px]">Bandeja</b>
        <div className="mt-3 grid gap-2">
          {notifications.length === 0 ? (
            <p className="text-sm text-muted">Sin notificaciones todavía. Las transiciones de tus pedidos y las propuestas comerciales aparecen aquí.</p>
          ) : null}
          {notifications.map((n) => (
            <div key={n.id} className={`border rounded-sm p-3 ${n.isRead ? "border-line opacity-70" : "border-warn bg-surface"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <b className="text-sm">{TYPE_ICON[n.type] ?? "🔔"} {n.title}</b>
                  {!n.isRead ? <span className="badge badge-warn ml-2">nueva</span> : null}
                  <div className="mt-0.5 text-xs text-muted">{formatDateTime(n.createdAt)} · {n.type}</div>
                  {n.body ? <p className="mt-1 text-sm">{n.body}</p> : null}
                </div>
                {!n.isRead ? (
                  <form action={markNotificationReadAction}>
                    <input type="hidden" name="notificationId" value={n.id} />
                    <button className="btn btn-ghost btn-sm" type="submit">Marcar leída</button>
                  </form>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel mt-5">
        <b className="text-[15px]">Preferencias por tipo</b>
        <p className="mt-1 text-xs text-muted">Sin preferencia guardada → in-app activado. El envío por email/WhatsApp queda preparado para fases futuras.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[520px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-2">Tipo</th><th className="pb-2 text-center">In-app</th><th className="pb-2 text-center">Email</th><th className="pb-2 text-center">WhatsApp</th><th className="pb-2"></th>
              </tr>
            </thead>
            <tbody>
              {preferences.map((p) => (
                <tr key={p.type} className="border-t border-line">
                  <td className="py-2">{TYPE_ICON[p.type] ?? "🔔"} {p.type}</td>
                  <td colSpan={4}>
                    <form action={updateNotificationPreferenceAction} className="flex flex-wrap items-center gap-4 py-1.5">
                      <input type="hidden" name="type" value={p.type} />
                      <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="inApp" defaultChecked={p.inApp} /> In-app</label>
                      <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="email" defaultChecked={p.email} /> Email</label>
                      <label className="flex items-center gap-1.5 text-sm text-muted"><input type="checkbox" name="whatsapp" defaultChecked={p.whatsapp} disabled /> WhatsApp (futuro)</label>
                      <button className="btn btn-ghost btn-sm" type="submit">Guardar</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="mt-3 text-xs text-muted">
        ¿Buscaste tus propuestas? Revisá <Link className="text-primary" href="/portal/cotizaciones">Cotizaciones</Link> — la aceptación/rechazo se hace desde ahí (RN-Q05).
      </p>
    </>
  );
}
