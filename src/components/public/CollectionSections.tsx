import { useSuspenseQuery } from '@tanstack/react-query';
import { api } from '@/api';
import type { PublicSection } from '@/api/public-types';
import { Image } from './Image';
import { SiteLink } from './SiteLink';
export const brandsOptions={queryKey:['public-collections','brands'],queryFn:()=>api.publicCollections.brands()};
export const industriesOptions={queryKey:['public-collections','industries'],queryFn:()=>api.publicCollections.industries()};
export function BrandLogos({section,groups=false}:{section:PublicSection;groups?:boolean}){
 const {data:brands}=useSuspenseQuery(brandsOptions);
 const selected=(section.content as unknown as {source?:string}).source==='all_brands'?undefined:section.content.brands;
 const rows=selected?.length?brands.filter(b=>selected.includes(b.name) || selected.includes(b.id)):brands;
 const grouped=groups?[...new Set(brands.map(b=>b.group))]:[''];
 return <div className={groups?'site-brand-groups':''}>{grouped.map(group=><div key={group}>{groups && <h2>{group}</h2>}<div className="site-brands">{(groups?brands.filter(b=>b.group===group):rows).map(b=>{const content=<>{b.logo?.url?<Image image={b.logo} width={140} height={70}/>:<span>{b.name}</span>}</>;return b.url?<SiteLink className="site-brand-logo" key={b.id} href={b.url}>{content}</SiteLink>:<div className="site-brand-logo" key={b.id}>{content}</div>;})}</div></div>)}</div>;
}