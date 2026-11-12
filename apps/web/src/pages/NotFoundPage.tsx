import { Link } from 'react-router';
import { useAuth } from '../auth/useAuth';
import { getDefaultRoute } from '../auth/roles';
export function NotFoundPage() {
  const { user } = useAuth();
  return <section className="rounded-xl border border-slate-200 bg-white p-8 dark:border-white/10 dark:bg-[#11141b]">
    <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-300">404</p>
    <h1 className="mt-3 text-xl font-semibold">No encontramos esta página</h1>
    <p className="mt-3 text-sm text-slate-500">El enlace no corresponde a una sección de Track IT. Podés continuar desde tu inicio.</p>
    <Link to={getDefaultRoute(user!.roles)} className="mt-5 inline-flex min-h-10 items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Volver a mi inicio</Link>
  </section>;
}
