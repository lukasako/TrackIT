import { ArrowLeft, CircleHelp } from "lucide-react";
import { Link } from "react-router";

type ModulePlaceholderProps = {
  title: string;
  description: string;
};

export function ModulePlaceholder({
  title,
  description,
}: ModulePlaceholderProps) {
  return (
    <section className="mx-auto flex min-h-[55vh] max-w-2xl flex-col items-center justify-center text-center">
      <div className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
        <CircleHelp size={26} aria-hidden="true" />
      </div>

      <span className="mb-3 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-500 dark:border-white/10 dark:text-slate-400">
        Módulo en preparación
      </span>

      <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
        {title}
      </h1>

      <p className="mt-3 max-w-lg text-sm leading-6 text-slate-600 dark:text-slate-400">
        {description}
      </p>

      <Link
        to="/"
        className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200 dark:hover:bg-white/[0.08]"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Volver al panel operativo
      </Link>
    </section>
  );
}