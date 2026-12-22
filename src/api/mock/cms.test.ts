import { beforeEach, describe, expect, it } from 'vitest';
import { _clearCache, load, reset, save } from './db';
import { cms } from './cms';

describe('published website data', () => {
  beforeEach(() => { reset(); _clearCache(); });
  it('does not expose draft page changes', async () => {
    const publicPage = await cms.getPublishedPage({ slug: '/' });
    const db = load();
    const home = db.cms?.pages.find(p => p.slug === '/');
    if (!home) throw new Error('Home was not seeded');
    const hero = home.draft.sections[0];
    if (!hero) throw new Error('Missing hero');
    hero.content.headline = 'Unpublished draft';
    save(db);
    expect((await cms.getPublishedPage({ slug: '/' })).sections[0]?.content.headline).toBe(publicPage.sections[0]?.content.headline);
  });
  it('does not expose draft settings changes', async () => {
    const settings = await cms.getPublishedSettings();
    const db = load();
    if (!db.cms) throw new Error('Settings were not seeded');
    db.cms.settings.draft.site.phone = 'draft phone';
    save(db);
    expect((await cms.getPublishedSettings()).site.phone).toBe(settings.site.phone);
  });
  it('seeds missing CMS data without replacing existing demo users', async () => {
    const db = load();
    const user = db.users[0];
    if (!user) throw new Error('Missing user');
    user.full_name = 'Preserved user'; save(db);
    await cms.getPublishedSettings();
    expect(load().users[0]?.full_name).toBe('Preserved user');
  });
});