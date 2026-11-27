import { useState, type FormEvent } from "react";
import { Check, UserRound, X } from "lucide-react";

import { coordinateInputValid } from "../../locations/mapData";
import { passwordValid, personNameValid, personNameMessage, type ApiUser } from "../api";
import { ROLE_LABELS, type Role } from "../../../auth/roles";
import type { UserFormValues, UserRecord } from "../types";

const inputClass =
  "mt-1.5 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-indigo-400";
const labelClass =
  "block text-sm font-medium text-slate-700 dark:text-slate-300";

const emptyValues: UserFormValues = {
  fullName: "",
  firstName: "",
  lastName: "",
  password: "",
  country: "",
  postalCode: "",
  latitude: "",
  longitude: "",
  employeeId: "",
  email: "",
  phone: "",
  department: "",
  position: "",
  address: "",
  city: "",
  province: "",
  managerId: "",
  roles: ["EMPLOYEE"],
};

type UserFormModalProps = {
  user: ApiUser | null;
  users: UserRecord[];
  assignableRoles: Role[];
  onClose: () => void;
  onSave: (values: UserFormValues) => Promise<string | null>;
};

export function UserFormModal({
  user,
  users,
  assignableRoles,
  onClose,
  onSave,
}: UserFormModalProps) {
  const [form, setForm] = useState<UserFormValues>(() =>
    user
      ? {
          fullName: user.fullName,
          firstName: user.firstName,
          lastName: user.lastName,
          password: "",
          country: user.location?.country ?? "",
          postalCode: user.location?.postalCode ?? "",
          latitude: user.location?.latitude?.toString() ?? "",
          longitude: user.location?.longitude?.toString() ?? "",
          employeeId: user.employeeId ?? "",
          email: user.email,
          phone: user.phone ?? "",
          department: user.department ?? "",
          position: user.position ?? "",
          address: user.location?.address ?? "",
          city: user.location?.city ?? "",
          province: user.location?.province ?? "",
          managerId: user.managerId ?? "",
          roles: [...user.roles],
        }
      : { ...emptyValues, roles: [...emptyValues.roles] },
  );
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const managerOptions = users
    .filter((candidate) => candidate.id !== user?.id)
    .filter((candidate) => candidate.roles.includes("MANAGER"))
    .filter(
      (candidate) =>
        candidate.status === "ACTIVE" || candidate.id === form.managerId,
    )
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "es-AR"));

  function updateField<K extends keyof UserFormValues>(
    field: K,
    value: UserFormValues[K],
  ) {
    setForm((current) => ({ ...current, ...(["address", "city", "province", "country", "postalCode"].includes(field) && current[field] !== value ? { latitude: "", longitude: "" } : {}), [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError("");

    if (!form.firstName.trim() || !form.lastName.trim()) {
      setFormError("Ingresá nombre y apellido.");
      return;
    }

    if (!personNameValid(form.firstName) || !personNameValid(form.lastName)) {
      setFormError(`Nombre y apellido: ${personNameMessage}`);
      return;
    }

    if (form.roles.length !== 1) {
      setFormError("Seleccioná exactamente un rol.");
      return;
    }

    if (form.managerId && form.managerId === user?.id) {
      setFormError("Un usuario no puede ser su propio responsable.");
      return;
    }

    if (!user && !passwordValid(form.password)) {
      setFormError(
        "La contraseña requiere mayúscula, minúscula, número y símbolo; entre 8 caracteres y 72 bytes.",
      );
      return;
    }
    if (!coordinateInputValid(form.latitude, form.longitude)) {
      setFormError("Ingresá ambas coordenadas válidas: latitud entre -90 y 90 y longitud entre -180 y 180.");
      return;
    }
    const location = [form.address, form.city, form.province, form.country];
    if (
      (location.some((value) => value.trim()) || form.postalCode.trim() || form.latitude.trim() || form.longitude.trim()) &&
      !location.every((value) => value.trim())
    ) {
      setFormError(
        "Completá país, provincia, ciudad y dirección, o dejá toda la ubicación vacía.",
      );
      return;
    }
    setBusy(true);
    let result: string | null;
    try {
      result = await onSave({
        ...form,
        fullName: `${form.firstName.trim()} ${form.lastName.trim()}`,
      });
    } catch {
      result = "No pudimos guardar el usuario. Intentá nuevamente.";
    }
    setBusy(false);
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
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-form-title"
        className="workspace-dialog max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl"
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#11141b] sm:px-6">
          <div className="flex items-start gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              <UserRound size={19} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="user-form-title"
                className="text-lg font-semibold text-slate-950 dark:text-white"
              >
                {user ? "Editar usuario" : "Nuevo usuario"}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Registrá datos personales, laborales y de ubicación.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!busy) onClose();
            }}
            aria-label="Cerrar formulario"
            className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
          >
            <X size={19} aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          <fieldset disabled={busy} className="dialog-form-grid px-5 py-5 sm:px-6">
            <section className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Datos personales
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  El correo se utiliza para iniciar sesión.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {(["firstName", "lastName"] as const).map((key) => {
                  const title = key === "firstName" ? "Nombre" : "Apellido";
                  const invalid = form[key].length > 0 && !personNameValid(form[key]);
                  return (
                    <div key={key}>
                      <label className={labelClass}>
                        {title}
                        <input
                          autoFocus={key === "firstName"}
                          required
                          maxLength={100}
                          autoComplete={key === "firstName" ? "given-name" : "family-name"}
                          value={form[key]}
                          aria-invalid={invalid}
                          aria-describedby={`${key}-guidance`}
                          onChange={(event) => updateField(key, event.target.value)}
                          className={inputClass}
                        />
                      </label>
                      <p id={`${key}-guidance`} role={invalid ? "alert" : undefined} className={`mt-1 text-xs ${invalid ? "text-rose-600 dark:text-rose-300" : "text-slate-500 dark:text-slate-400"}`}>
                        {invalid ? personNameMessage : "Letras, tildes y espacios. Máximo 100 caracteres."}
                      </p>
                    </div>
                  );
                })}
                <label className={labelClass}>
                  Correo electrónico
                  <input
                    required
                    type="email"
                    maxLength={160}
                    value={form.email}
                    onChange={(event) =>
                      updateField("email", event.target.value)
                    }
                    className={inputClass}
                    placeholder="nombre@empresa.com"
                  />
                </label>
                <label className={labelClass}>
                  Teléfono
                  <input
                    maxLength={40}
                    value={form.phone}
                    onChange={(event) =>
                      updateField("phone", event.target.value)
                    }
                    className={inputClass}
                    placeholder="+54 11 ..."
                  />
                </label>
              </div>
            </section>

            <section className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Datos laborales
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  El responsable debe ser un usuario activo con el rol Manager.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className={labelClass}>
                  Legajo
                  <input
                    maxLength={80}
                    value={form.employeeId}
                    onChange={(event) =>
                      updateField("employeeId", event.target.value)
                    }
                    className={inputClass}
                  />
                </label>
                <label className={labelClass}>
                  Área o departamento
                  <input
                    maxLength={80}
                    value={form.department}
                    onChange={(event) =>
                      updateField("department", event.target.value)
                    }
                    className={inputClass}
                    placeholder="Ej. Tecnología"
                  />
                </label>
                <label className={labelClass}>
                  Puesto
                  <input
                    maxLength={100}
                    value={form.position}
                    onChange={(event) =>
                      updateField("position", event.target.value)
                    }
                    className={inputClass}
                    placeholder="Ej. Analista de soporte"
                  />
                </label>
                <label className={`${labelClass} sm:col-span-2`}>
                  Responsable directo
                  <select
                    value={form.managerId}
                    onChange={(event) =>
                      updateField("managerId", event.target.value)
                    }
                    className={inputClass}
                  >
                    <option value="">Sin responsable asignado</option>
                    {managerOptions.map((manager) => (
                      <option key={manager.id} value={manager.id}>
                        {manager.fullName}
                        {manager.status === "INACTIVE" ? " (inactivo)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            <section className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Ubicación registrada
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Completá los cuatro datos para registrar una ubicación, o
                  dejalos vacíos.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className={labelClass}>
                  País
                  <input
                    maxLength={80}
                    value={form.country}
                    onChange={(event) =>
                      updateField("country", event.target.value)
                    }
                    className={inputClass}
                  />
                </label>
                <label className={`${labelClass} sm:col-span-2`}>
                  Dirección
                  <input
                    maxLength={160}
                    value={form.address}
                    onChange={(event) =>
                      updateField("address", event.target.value)
                    }
                    className={inputClass}
                    placeholder="Calle y altura"
                  />
                </label>
                <label className={labelClass}>
                  Ciudad o localidad
                  <input
                    maxLength={80}
                    value={form.city}
                    onChange={(event) =>
                      updateField("city", event.target.value)
                    }
                    className={inputClass}
                    placeholder="Ej. San Isidro"
                  />
                </label>
                <label className={labelClass}>
                  Código postal
                  <input
                    maxLength={20}
                    value={form.postalCode}
                    onChange={(event) =>
                      updateField("postalCode", event.target.value)
                    }
                    className={inputClass}
                  />
                </label>
                <label className={labelClass}>
                  Provincia
                  <input
                    maxLength={80}
                    value={form.province}
                    onChange={(event) =>
                      updateField("province", event.target.value)
                    }
                    className={inputClass}
                    placeholder="Ej. Buenos Aires"
                  />
                </label>
                {(['latitude', 'longitude'] as const).map(key => (
                  <label key={key} className={labelClass}>
                    {key === 'latitude' ? 'Latitud (opcional)' : 'Longitud (opcional)'}
                    <input type="number" step="any" min={key === 'latitude' ? -90 : -180} max={key === 'latitude' ? 90 : 180} value={form[key]} onChange={event => updateField(key, event.target.value)} className={inputClass} />
                  </label>
                ))}
                <p className="text-xs text-slate-500 sm:col-span-2">Dejá ambas vacías si no conocés las coordenadas. Cambiar la dirección borra las coordenadas anteriores para evitar ubicarla en otro domicilio.</p>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Rol de acceso
              </h3>
              {user ? (
                <p className="text-sm text-slate-500">
                  {ROLE_LABELS[user.role]}. Para cambiarlo, usá la acción
                  Cambiar rol del listado.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {assignableRoles.map((role) => (
                    <label
                      key={role}
                      className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-3 dark:border-white/10"
                    >
                      <input
                        name="role"
                        type="radio"
                        checked={form.roles[0] === role}
                        onChange={() => updateField("roles", [role])}
                      />
                      <span>{ROLE_LABELS[role]}</span>
                    </label>
                  ))}
                </div>
              )}
              {!user && (
                <label className={labelClass}>
                  Contraseña inicial
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    value={form.password}
                    onChange={(event) =>
                      updateField("password", event.target.value)
                    }
                    className={inputClass}
                  />
                  <span className="mt-1 block text-xs text-slate-500">
                    Mínimo 8 caracteres, mayúscula, minúscula, número y símbolo;
                    máximo 72 bytes.
                  </span>
                </label>
              )}
            </section>

            {formError && (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300"
              >
                {formError}
              </p>
            )}
          </fieldset>

          <footer className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-white/10 dark:bg-white/[0.02] sm:flex-row sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={() => {
                if (!busy) onClose();
              }}
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.08]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#11141b]"
            >
              <Check size={16} aria-hidden="true" />
              {busy ? "Guardando…" : user ? "Guardar cambios" : "Crear usuario"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
