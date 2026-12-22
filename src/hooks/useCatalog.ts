import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { api } from '@/api';
export const categoriesOptions = queryOptions({ queryKey: ['catalog','categories'], queryFn: () => api.catalog.categories() });
export const itemsOptions = (category: string) => queryOptions({ queryKey: ['catalog','items',category], queryFn: () => api.catalog.items({ category }) });
export const itemOptions = (category: string, slug: string) => queryOptions({ queryKey: ['catalog','item',category,slug], queryFn: () => api.catalog.item({ category, slug }) });
export const projectsOptions = queryOptions({ queryKey: ['public-projects'], queryFn: () => api.publicProjects.list() });
export const projectOptions = (slug: string) => queryOptions({ queryKey: ['public-project',slug], queryFn: () => api.publicProjects.get({ slug }) });
export function useCategories() { return useSuspenseQuery(categoriesOptions); }
