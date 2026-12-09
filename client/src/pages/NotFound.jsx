import { Link } from 'react-router-dom';
export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <div className="font-display text-8xl text-gold-grad">404</div>
      <p className="mt-2 text-slate-400">That page went unsold.</p>
      <Link to="/" className="btn-primary mt-6">Back home</Link>
    </div>
  );
}
