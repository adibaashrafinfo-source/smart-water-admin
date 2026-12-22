import {describe,it,expect} from 'vitest';
import {canUnpublish,cmsUploadError,slugError,stripInternal,CMS_VERSION_LIMIT} from './cms';
describe('CMS rules',()=>{
 it('never unpublishes Home',()=>{expect(canUnpublish('/')).toBe(false);expect(canUnpublish('/about')).toBe(true);});
 it('requires unique public slugs',()=>{expect(slugError('/about',['/about'])).not.toBe(null);expect(slugError('/about',['/about'],'/about')).toBe(null);expect(slugError('/admin/hack',[])).not.toBe(null);});
 it('allows exactly 5 MB but rejects larger CMS images',()=>{expect(cmsUploadError({type:'image/png',size:5*1024*1024},'Plant')).toBe(null);expect(cmsUploadError({type:'image/png',size:5*1024*1024+1},'Plant')).not.toBe(null);});
 it('requires alt and only allows JPG PNG WebP SVG',()=>{expect(cmsUploadError({type:'image/png',size:100},'')).not.toBe(null);for(const type of ['image/jpeg','image/png','image/webp','image/svg+xml'])expect(cmsUploadError({type,size:100},'Plant')).toBe(null);expect(cmsUploadError({type:'image/gif',size:100},'Plant')).not.toBe(null);});
 it('never exposes notification emails in public payloads',()=>expect(stripInternal({section:{notify_email:'secret@example.com',title:'Contact'},internal:{inquiry_notify_emails:'private'}})).toEqual({section:{title:'Contact'}}));
 it('retains exactly twenty versions',()=>expect(CMS_VERSION_LIMIT).toBe(20));
});
