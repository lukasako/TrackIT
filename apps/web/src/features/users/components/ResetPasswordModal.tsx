import { useEffect, useRef, useState, type FormEvent } from "react";
import type { UserRecord } from "../types";
import { passwordValid } from "../api";

export function ResetPasswordModal({
  user,
  onClose,
  onSave,
}: {
  user: UserRecord;
  onClose: () => void;
  onSave: (password: string) => Promise<string | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!passwordValid(password)) {
      setError(
        "Usá al menos 8 caracteres, mayúscula, minúscula, número y símbolo; máximo 72 bytes.",
      );
      return;
    }
    if (password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const failure = await onSave(password);
      if (failure) setError(failure);
    } finally {
      setBusy(false);
    }
  }
  const inputClass =
    "mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#11141b]";
  return (
    <dialog
      ref={dialog}
      aria-labelledby="reset-password-title"
      aria-describedby="reset-password-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="workspace-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:bg-[#11141b] dark:text-slate-100"
    >
      <form
        onSubmit={(event) => {
          void submit(event);
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <h2 id="reset-password-title" className="text-lg font-semibold sm:col-span-2">
          Restablecer contraseña
        </h2>
        <p
          id="reset-password-description"
          className="text-sm text-slate-600 dark:text-slate-400 sm:col-span-2"
        >
          Vas a cambiar la contraseña de <strong>{user.fullName}</strong> (
          {user.email}). Se cerrarán todas sus sesiones, incluidas las de la app
          mobile.
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-400 sm:col-span-2">
          Comunicá la nueva contraseña por un canal seguro. No se enviará por
          correo ni se guardará en el navegador.
        </p>
        <label className="block text-sm font-medium">
          Nueva contraseña
          <input
            autoFocus
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            disabled={busy}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block text-sm font-medium">
          Repetir nueva contraseña
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            disabled={busy}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className={inputClass}
          />
        </label>
        <p className="text-xs text-slate-500 sm:col-span-2">
          Mínimo 8 caracteres, mayúscula, minúscula, número y símbolo. Máximo 72
          bytes.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-300">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3 sm:col-span-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Guardando…" : "Restablecer contraseña"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
