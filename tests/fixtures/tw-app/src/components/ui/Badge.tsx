import { cn } from '@/lib/utils';

type Tone = 'neutral' | 'success' | 'danger';

export default function Badge({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold',
        tone === 'neutral' && 'bg-gray-100 text-gray-700',
        tone === 'success' && 'bg-emerald-100 text-emerald-800',
        tone === 'danger' && 'bg-red-100 text-[#d4343f]',
      )}
    >
      {children}
    </span>
  );
}
