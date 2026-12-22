import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api';
export const industryOptions = (slug: string) => queryOptions({
 queryKey: ['public-collections', 'industry', slug],
 queryFn: () => api.publicCollections.industry({slug}),
});