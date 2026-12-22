import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api';
export const cmsPagesOptions=queryOptions({queryKey:['cms','admin-pages'],queryFn:()=>api.cms.listPages()});
export const cmsPageOptions=(id:string)=>queryOptions({queryKey:['cms','admin-page',id],queryFn:()=>api.cms.getPage({id})});
