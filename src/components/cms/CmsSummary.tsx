import type { ReactNode } from 'react';

export function CmsSummary({ items }: { items: Array<{ label: string; value: ReactNode; tone?: 'teal' | 'red' | 'navy' }> }) {
  return <div className="cms-summary">{items.map(item => <div className={`cms-summary-item cms-summary-${item.tone ?? 'navy'}`} key={item.label}><span>{item.label}</span><strong>{item.value}</strong></div>)}</div>;
}