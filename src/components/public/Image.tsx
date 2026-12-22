import { useEffect, useState } from 'react';
import { api } from '@/api';
import { Droplets } from 'lucide-react';
import type { ImageField } from '@/api/public-types';

export function DemoImage({ label, aspect = '4:3' }: { label: string; aspect?: string | undefined }) {
  return <div className={`site-demo ${aspect === '1:1' ? 'square' : ''}`} role="img" aria-label={label}><Droplets size={48} aria-hidden="true" /><span>{label}</span></div>;
}
export function Image({ image, className = '', eager = false, width = 800, height = 600 }: { image?: ImageField | undefined; className?: string; eager?: boolean; width?: number; height?: number }) {
  const [failed, setFailed] = useState(false);
  const [resolved, setResolved] = useState<string | null>(null);
  useEffect(() => { setFailed(false); setResolved(null); if (!image?.url?.startsWith('indexeddb:')) return; let active = true; let objectUrl: string | null = null; void api.media.resolve({ url: image.url }).then(url => { objectUrl = url; if (active) setResolved(url); }); return () => { active = false; if (objectUrl?.startsWith('blob:')) URL.revokeObjectURL(objectUrl); }; }, [image?.url]);
  if (!image?.url || failed) return <DemoImage label={image?.alt ?? image?.slot ?? 'Water treatment'} aspect={image?.aspect} />;
  if (image.url.startsWith('indexeddb:') && !resolved) return <DemoImage label={image.alt} aspect={image.aspect} />;
  return <img className={className} src={resolved ?? image.url} style={{ objectPosition: `${image.focal_x ?? 50}% ${image.focal_y ?? 50}%` }} alt={image.alt} width={width} height={height} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} decoding="async" onError={() => setFailed(true)} />;
}