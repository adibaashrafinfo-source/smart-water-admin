import { createFileRoute, notFound, Outlet, useLocation } from '@tanstack/react-router';
import { categoriesOptions, itemsOptions } from '@/hooks/useCatalog';
import { CategoryPage } from '@/components/public/CatalogPages';
import { publicHead } from '@/lib/public-page';
export const Route = createFileRoute('/products_/$category')({
  ssr: false,
  loader: async ({ context, params }) => {
    const categories = await context.queryClient.ensureQueryData(categoriesOptions);
    const category = categories.find(c => c.slug === params.category); if (!category) throw notFound();
    await context.queryClient.ensureQueryData(itemsOptions(category.slug)); return category;
  },
  head: ({ loaderData }) => publicHead(loaderData ? { page: { id: loaderData.id, slug: `/products/${loaderData.slug}`, title: loaderData.title }, sections: [], seo: loaderData.seo } : undefined, 'Products'),
  component: CategoryRoute,
});
function CategoryRoute() {
  const category = Route.useLoaderData();
  const pathname = useLocation({ select: l => l.pathname });
  return <>{pathname === `/products/${category.slug}` && <CategoryPage category={category} />}<Outlet /></>;
}
