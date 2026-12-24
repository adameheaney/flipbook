import { Card } from '@/components/ui/Card';

const TASKS = [
  { title: 'Draft the Q3 roadmap', status: 'open' as const, note: 'Due Friday' },
  { title: 'Review onboarding copy', status: 'done' as const, note: 'Shipped' },
];

export default function Tasks() {
  return (
    <section className="grid gap-4 md:grid-cols-2">
      {TASKS.map((t) => <Card key={t.title} title={t.title} status={t.status}>{t.note}</Card>)}
    </section>
  );
}
