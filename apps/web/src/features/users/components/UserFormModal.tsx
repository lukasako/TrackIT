import { useState, type FormEvent } from "react";
import { Check, UserRound, X } from "lucide-react";

import { ROLE_LABELS, type Role } from "../../../auth/roles";
import type { UserFormValues, UserRecord } from "../types";

const inputClass = "mt-1.5 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-indigo-400";
const labelClass = "block text-sm font-medium text-slate-700 dark:text-slate-300";

const emptyValues: UserFormValues = {
  fullName: "",
  email: "",
  phone: "",
  department: "",
  position: "",
  address: "",
  city: "",
  province: "Buenos Aires",
  managerId: "",
  roles: ["EMPLOYEE"],
};

type UserFormModalProps = {
  user: UserRecord | null;
  users: UserRecord[];
  assignableRoles: Role[];
  onClose: () => void;
  onSave: (values: UserFormValues) => string | null;
};

export function UserFormModal({ user, users, assignableRoles, onClose, onSave }: UserFormModalProps) {
  const [form, setForm] = useState<UserFormValues>(() =>
    user
      ? {
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          department: user.department,
          position: user.position,
          address: user.address,
          city: user.city,
          province: user.province,
          managerId: user.managerId ?? "",
          roles: user.roles.filter((role) => assignableRoles.includes(role)),
        }
      : { ...emptyValues, roles: [...emptyValues.roles] },
  );
  const [formError, setFormError] = useState("");

  const lockedRoles = user?.roles.filter((role) => !assignableRoles.includes(role)) ?? [];
  const managerOptions = users
    .filter((candidate) => candidate.id !== user?.id)
    .filter((candidate) => candidate.roles.includes("MANAGER"))
    .filter((candidate) => candidate.status === "ACTIVE" || candidate.id === form.managerId)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "es-AR"));

  function updateField<K extends keyof UserFormValues>(field: K, value: UserFormValues[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function toggleRole(role: Role) {
    setForm((current) => {
      const roles = current.roles.includes(role)
        ? current.roles.filter((item) => item !== role)
        : [...current.roles, role];
      return { ...current, roles };
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    if (form.fullName.trim().length < 3) {
      setFormError("Ingresá un nombre completo de al menos 3 caracteres.");
      return;
    }

    if (!form.roles.length && !lockedRoles.length) {
      setFormError("Asigná al menos un rol al usuario.");
      return;
    }

    if (form.managerId && form.managerId === user?.id) {
      setFormError("Un usuario no puede ser su propio responsable.");
      return;
    }

    const result = onSave(form);
    if (result) {
      setFormError(result);
      return;
    }

    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-form-title"
        className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl"
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#11141b] sm:px-6">
          <div className="flex items-start gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              <UserRound size={19} aria-hidden="true" />
            </div>
            <div>
              <h2 id="user-form-title" className="text-lg font-semibold text-slate-950 dark:text-white">
                {user ? "Editar usuario" : "Nuevo usuario"}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Registrá datos personales, laborales y de ubicación.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar formulario" className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10">
            <X size={19} aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          <div className="space-y-6 px-5 py-5 sm:px-6">
            <section className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Datos personales</h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">El correo se utiliza como identificador de contacto en el prototipo.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className={labelClass}>
                  Nombre completo
                  <input autoFocus required minLength={3} maxLength={100} value={form.fullName} onChange={(event) => updateField("fullName", event.target.value)} className={inputClass} placeholder="Ej. Martina López" />
                </label>
                <label className={labelClass}>
                  Correo electrónico
                  <input required type="email" maxLength={160} value={form.email} onChange={(event) => updateField("email", event.target.value)} className={inputClass} placeholder="nombre@empresa.com" />
                </label>
                <label className={labelClass}>
                  Teléfono
                  <input maxLength={40} value={form.phone} onChange={(event) => updateField("phone", event.target.value)} className={inputClass} placeholder="+54 11 ..." />
                </label>
              </div>
            </section>

            <section className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Datos laborales</h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">El responsable debe ser un usuario activo con el rol Manager.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className={labelClass}>
                  Área o departamento
                  <input maxLength={80} value={form.department} onChange={(event) => updateField("department", event.target.value)} className={inputClass} placeholder="Ej. Tecnología" />
                </label>
                <label className={labelClass}>
                  Puesto
                  <input maxLength={100} value={form.position} onChange={(event) => updateField("position", event.target.value)} className={inputClass} placeholder="Ej. Analista de soporte" />
                </label>
                <label className={`${labelClass} sm:col-span-2`}>
                  Responsable directo
                  <select value={form.managerId} onChange={(event) => updateField("managerId", event.target.value)} className={inputClass}>
                    <option value="">Sin responsable asignado</option>
                    {managerOptions.map((manager) => (
                      <option key={manager.id} value={manager.id}>
                        {manager.fullName}{manager.status === "INACTIVE" ? " (inactivo)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            <section className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Ubicación registrada</h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Se utilizará como dato de referencia para funciones de ubicación que se integren más adelante.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className={`${labelClass} sm:col-span-2`}>
                  Dirección
                  <input maxLength={160} value={form.address} onChange={(event) => updateField("address", event.target.value)} className={inputClass} placeholder="Calle y altura" />
                </label>
                <label className={labelClass}>
                  Ciudad o localidad
                  <input maxLength={80} value={form.city} onChange={(event) => updateField("city", event.target.value)} className={inputClass} placeholder="Ej. San Isidro" />
                </label>
                <label className={labelClass}>
                  Provincia
                  <input maxLength={80} value={form.province} onChange={(event) => updateField("province", event.target.value)} className={inputClass} placeholder="Ej. Buenos Aires" />
                </label>
              </div>
            </section>

            <section className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Roles de acceso</h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Se permite asignar más de un rol cuando corresponda.</p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {assignableRoles.map((role) => (
                  <label key={role} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-3 transition-colors ${form.roles.includes(role) ? "border-indigo-300 bg-indigo-50/70 dark:border-indigo-400/30 dark:bg-indigo-500/10" : "border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/[0.03]"}`}>
                    <input type="checkbox" checked={form.roles.includes(role)} onChange={() => toggleRole(role)} className="mt-0.5 size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                    <span>
                      <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{ROLE_LABELS[role]}</span>
                      <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{role === "ADMIN" ? "Administración global" : role === "IT_SUPPORT" ? "Gestión operativa de IT" : role === "HR" ? "Gestión de personas y ciclo laboral" : role === "MANAGER" ? "Responsable y aprobaciones" : "Acceso operativo individual"}</span>
                    </span>
                  </label>
                ))}
              </div>
              {lockedRoles.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                  Roles que tu perfil no puede modificar: {lockedRoles.map((role) => ROLE_LABELS[role]).join(", ")}. Se conservarán al guardar.
                </div>
              )}
            </section>

            {formError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300">{formError}</p>}
          </div>

          <footer className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-white/10 dark:bg-white/[0.02] sm:flex-row sm:justify-end sm:px-6">
            <button type="button" onClick={onClose} className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.08]">Cancelar</button>
            <button type="submit" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#11141b]">
              <Check size={16} aria-hidden="true" />{user ? "Guardar cambios" : "Crear usuario"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
