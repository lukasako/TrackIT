import { BriefcaseBusiness, MapPin, ShieldCheck, UserRound, X } from "lucide-react";

import { ROLE_LABELS } from "../../../auth/roles";
import type { UserRecord } from "../types";

type UserDetailsModalProps = {
  user: UserRecord;
  managerName: string;
  onClose: () => void;
};

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 px-3 py-3 dark:border-white/10">
      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-slate-900 dark:text-slate-100">{value || "Sin datos"}</dd>
    </div>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin fecha";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

export function UserDetailsModal({ user, managerName, onClose }: UserDetailsModalProps) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="user-details-title" className="workspace-dialog max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#11141b] sm:px-6">
          <div className="flex items-start gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><UserRound size={19} aria-hidden="true" /></div>
            <div>
              <h2 id="user-details-title" className="text-lg font-semibold text-slate-950 dark:text-white">Detalle del usuario</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Consulta de datos personales, laborales, ubicación y permisos.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar detalle" className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"><X size={19} aria-hidden="true" /></button>
        </header>

        <div className="dialog-content-grid px-5 py-5 sm:px-6">
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h3 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">{user.fullName}</h3><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{user.email}</p></div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-400"}`}>{user.status === "ACTIVE" ? "Activo" : "Inactivo"}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Detail label="Teléfono" value={user.phone} />
              <Detail label="Correo electrónico" value={user.email} />
            </div>
          </section>

          <section>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><BriefcaseBusiness size={16} aria-hidden="true" />Información laboral</h3>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Detail label="Área o departamento" value={user.department} />
              <Detail label="Puesto" value={user.position} />
              <Detail label="Responsable directo" value={managerName} />
            </dl>
          </section>

          <section>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><MapPin size={16} aria-hidden="true" />Ubicación registrada</h3>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><Detail label="Dirección" value={user.address} /></div>
              <Detail label="Ciudad o localidad" value={user.city} />
              <Detail label="Provincia" value={user.province} />
            </dl>
          </section>

          <section>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><ShieldCheck size={16} aria-hidden="true" />Roles de acceso</h3>
            <div className="flex flex-wrap gap-2">
              {user.roles.map((role) => <span key={role} className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">{ROLE_LABELS[role]}</span>)}
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Registro</h3>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Detail label="Fecha de alta" value={formatDate(user.createdAt)} />
              <Detail label="Última modificación" value={formatDate(user.updatedAt)} />
            </dl>
          </section>
        </div>

        <footer className="border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-white/10 dark:bg-white/[0.02] sm:px-6">
          <button type="button" onClick={onClose} className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.08]">Cerrar</button>
        </footer>
      </section>
    </div>
  );
}
