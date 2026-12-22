import { usePublishedPage, usePublishedSettings } from '@/hooks/usePublishedPage';
import { SectionRenderer } from './SectionRenderer';
import { JsonLd, localBusinessData } from './StructuredData';
export function PublishedContent({ slug }: { slug: string }) { const { data } = usePublishedPage(slug); const { data: { site } } = usePublishedSettings(); return <>{slug === '/contact' && <JsonLd data={localBusinessData(site)} />}<SectionRenderer sections={data.sections} /></>; }
