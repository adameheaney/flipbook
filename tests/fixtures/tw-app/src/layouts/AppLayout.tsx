import { NavLink, Outlet } from 'react-router-dom';
import { Avatar } from '@/components/profile/Avatar';

const NAV = [
  { to: '/', label: 'Tasks' },
  { to: '/settings', label: 'Settings' },
];

export function AppLayout() {
  return (
    <div className="grid min-h-screen grid-cols-[220px_1fr] bg-[var(--surface-muted)] font-sans">
      <nav className="flex flex-col gap-1 border-r border-[var(--border)] bg-[var(--surface)] p-4">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'rounded-md bg-brand-50 px-3 py-2 text-brand-600' : 'rounded-md px-3 py-2 text-gray-700 hover:bg-gray-100')}>
            {n.label}
          </NavLink>
        ))}
        <div className="mt-auto"><Avatar name="Rae Okafor" /></div>
      </nav>
      <main className="p-8"><Outlet /></main>
    </div>
  );
}
