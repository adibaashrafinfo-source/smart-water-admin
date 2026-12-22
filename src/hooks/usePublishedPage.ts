import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { api } from '@/api';

export const publishedPageOptions = (slug: string) => queryOptions({
  queryKey: ['cms', 'published-page', slug], queryFn: () => api.cms.getPublishedPage({ slug }), staleTime: 60_000,
});
export const publishedSettingsOptions = queryOptions({
  queryKey: ['cms', 'published-settings'], queryFn: () => api.cms.getPublishedSettings(), staleTime: 60_000,
});
export function usePublishedPage(slug: string) { return useSuspenseQuery(publishedPageOptions(slug)); }
export function usePublishedSettings() { return useSuspenseQuery(publishedSettingsOptions); }