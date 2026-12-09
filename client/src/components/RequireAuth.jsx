import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Spinner from './Spinner.jsx';

export default function RequireAuth({ children, admin }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="grid min-h-[50vh] place-items-center"><Spinner /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (admin && user.role !== 'admin') return <div className="panel mx-auto max-w-md p-8 text-center"><h2 className="font-display text-2xl">Admins only</h2><p className="mt-2 text-sm text-slate-400">Your account does not have admin access.</p></div>;
  return children;
}
