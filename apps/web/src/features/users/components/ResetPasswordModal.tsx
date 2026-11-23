import { useEffect, useRef, useState, type FormEvent } from "react";
import type { UserRecord } from "../types";
export function ResetPasswordModal({
  user,
  onClose,
  onSave,
}: {
  user: UserRecord;
  onClose(): void;
  onSave(password: string): Promise<string | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    if (!password) {
      setError("Confirmá tu contraseña actual.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const failure = await onSave(password);
      if (failure) setError(failure);
    } finally {
      setPassword("");
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="reset-password-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="workspace-dialog m-auto w-[calc(100%-2rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-100"
    >
      <form
        onSubmit={(event) => void submit(event)}
        className="grid gap-5 sm:grid-cols-2"
      >
        <h2
          id="reset-password-title"
          className="text-xl font-semibold sm:col-span-2"
        >
          Restablecer contraseña
        </h2>
        <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm dark:border-white/10">
          <p>
            Se enviará un enlace de recuperación a <strong>{user.email}</strong>
            .
          </p>
          <p>
            El enlace vence en 30 minutos y puede utilizarse una sola vez. El
            usuario elegirá su contraseña; no se mostrará al operador.
          </p>
          <p>Al completar la recuperación se cerrarán todas sus sesiones.</p>
        </div>
        <label className="block text-sm font-medium">
          Tu contraseña actual
          <input
            autoFocus
            type="password"
            autoComplete="current-password"
            required
            maxLength={72}
            disabled={busy}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#0b0d12]"
          />
        </label>
        {error && (
          <p
            role="alert"
            className="text-sm text-rose-600 dark:text-rose-300 sm:col-span-2"
          >
            {error}
          </p>
        )}
        <footer className="flex flex-wrap justify-end gap-3 sm:col-span-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-11 rounded-lg border border-slate-200 px-4 py-2 dark:border-white/10"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Enviando…" : "Enviar enlace de recuperación"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
