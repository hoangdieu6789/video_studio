import { describe, expect, it } from 'vitest';
import { groupFamilies, projectStatus, readyToPost } from './project-status.ts';

const render = (id: string, projectId: string, createdAt: string) => ({ id, projectId, createdAt });
const post = (renderId: string, platform: 'tiktok' | 'youtube', status = 'published') => ({ renderId, platform, status });

describe('projectStatus', () => {
  const renders = [render('a1', 'A', '2027-01-01'), render('a2', 'A', '2027-01-02'), render('b1', 'B', '2027-01-01')];
  it('draft without exports, exported when not posted, posted with the platforms (failed posts do not count)', () => {
    const posts = [post('a1', 'tiktok'), post('a2', 'youtube', 'queued'), post('b1', 'tiktok', 'failed')];
    expect(projectStatus('C', renders, posts)).toEqual({ stage: 'draft', postedOn: [], newestRenderId: null });
    expect(projectStatus('B', renders, posts)).toEqual({ stage: 'exported', postedOn: [], newestRenderId: 'b1' });
    expect(projectStatus('A', renders, posts)).toEqual({ stage: 'posted', postedOn: ['tiktok', 'youtube'], newestRenderId: 'a2' });
  });
});

describe('groupFamilies', () => {
  it('puts variants under their parent, newest family first, and keeps orphans as their own family', () => {
    const fams = groupFamilies([
      { id: 'P', variantOf: null, updatedAt: '2027-01-01' },
      { id: 'V1', variantOf: 'P', updatedAt: '2027-01-05' },
      { id: 'V2', variantOf: 'P', updatedAt: '2027-01-02' },
      { id: 'Q', variantOf: null, updatedAt: '2027-01-03' },
      { id: 'O', variantOf: 'gone', updatedAt: '2027-01-04' },
    ]);
    expect(fams.map((f) => [f.lead.id, f.variants.map((v) => v.id)])).toEqual([
      ['P', ['V1', 'V2']],
      ['O', []],
      ['Q', []],
    ]);
  });
});

describe('readyToPost', () => {
  it('shows the newest export of each project not on every target platform yet; the rest go to "more"', () => {
    const renders = [render('a1', 'A', '2027-01-01'), render('a2', 'A', '2027-01-03'), render('b1', 'B', '2027-01-02'), render('c1', 'C', '2027-01-04'), render('z1', 'Z', '2027-01-05')];
    const posts = [post('b1', 'tiktok'), post('b1', 'youtube'), post('a2', 'tiktok')];
    const r = readyToPost({ renders, posts, targets: ['tiktok', 'youtube'], archived: new Set(['Z']) });
    expect(r.ready.map((x) => [x.id, x.missing])).toEqual([
      ['c1', ['tiktok', 'youtube']],
      ['a2', ['youtube']],
    ]);
    expect(r.more.map((x) => x.id)).toEqual(['b1', 'a1']);
  });
});
