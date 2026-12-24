import { Button } from '@/components/ui/Button';

export default function Settings() {
  return (
    <form className="max-w-md space-y-4" style={{ padding: 4 }}>
      <label className="block text-sm font-medium text-ink">Team name<input className="mt-1 block w-full rounded-lg border border-[var(--border)] px-3 py-2" defaultValue="Platform" /></label>
      <Button type="submit">Save</Button>
    </form>
  );
}
