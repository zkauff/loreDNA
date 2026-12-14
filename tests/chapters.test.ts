import { describe, expect, it } from 'vitest';
import { addChapter, deleteChapter, moveChapter, newChapterId, updateChapter } from '../src/lib/chapters';
import { seedProject } from '../src/data';

const scenes = seedProject.scenes;
const details = { title: ' New ', subtitle: '', pov: '', location: '', storyTime: '' };
const order = (list: typeof scenes) => list.map(s => [s.id, s.chapter]);

describe('chapter management', () => {
  it('inserts after a chapter and renumbers', () => {
    const next = addChapter(scenes, 'x', details, 'chapter-1');
    expect(next.map(s => s.id).slice(0, 2)).toEqual(['chapter-1', 'x']);
    expect(next.map(s => s.chapter)).toEqual(next.map((_, i) => i + 1));
    expect(next[1].title).toBe('New');
  });
  it('names new chapters after their number without reusing an ID', () => {
    const add = (list: typeof scenes, afterId?: string) => addChapter(list, newChapterId(list, afterId), details, afterId);
    const appended = add(add(scenes), 'chapter-4');
    expect(order(appended).slice(3)).toEqual([['chapter-4', 4], ['chapter-5', 5]]);
    const inserted = add(add(scenes, 'chapter-1'), 'chapter-1');
    expect(order(inserted)).toEqual([['chapter-1', 1], ['chapter-2-2', 2], ['chapter-2-1', 3], ['chapter-2', 4], ['chapter-3', 5]]);
    // Older books have long IDs; their next chapter still gets a short one.
    expect(newChapterId([{ ...scenes[0], id: '093ee452-a8c2-41e1-8f5a-e98e37bee9a3' }])).toBe('chapter-2');
  });
  it('updates details without touching prose', () => {
    const next = updateChapter(scenes, 'chapter-1', details);
    expect(next[0].html).toBe(scenes[0].html);
    expect(next[0].title).toBe('New');
  });
  it('moves within bounds', () => {
    expect(moveChapter(scenes, 'chapter-1', -1)).toBe(scenes);
    expect(order(moveChapter(scenes, 'chapter-1', 1))[1]).toEqual(['chapter-1', 2]);
  });
  it('deletes but keeps at least one chapter', () => {
    expect(deleteChapter(scenes, 'chapter-1')[0].chapter).toBe(1);
    expect(deleteChapter([scenes[0]], 'chapter-1')).toHaveLength(1);
  });
});
