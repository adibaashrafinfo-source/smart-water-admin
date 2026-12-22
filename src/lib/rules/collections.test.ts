import { describe, it, expect } from 'vitest';
import { collectionError, inquiryStatuses, csvCell } from './collections';
describe('CMS collection rules', () => {
 it('requires alt text on collection images', () => expect(collectionError('cms_brands', {name:'Pump brand',logo:{url:'/pump.webp',alt:''}}, [])).toBe('Image alt text is required.'));
 it('rejects a duplicate catalog slug', () => expect(collectionError('cms_catalog_items', {id:'two',title:'Pump',slug:'pump'}, [{id:'one',slug:'pump'}])).toBe('This URL slug is already in use.'));
 it('rejects duplicate industry detail URLs', () => expect(collectionError('cms_industries',{id:'two',title:'Food',slug:'food'},[{id:'one',slug:'food'}])).toBe('This URL slug is already in use.'));
 it('requires accessible project images on industry details', () => expect(collectionError('cms_industries',{title:'Food',slug:'food',project_image:{url:'/project.webp',alt:''}},[])).toBe('Image alt text is required.'));
 it('permits exactly the four inbox statuses', () => expect([...inquiryStatuses]).toEqual(['new','in_progress','converted','spam']));
 it('escapes spreadsheet formulas in customer-supplied CSV values', () => expect(csvCell('=SUM(1,2)')).toBe('"\'=SUM(1,2)"'));
});