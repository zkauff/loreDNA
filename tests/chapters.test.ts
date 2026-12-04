import { describe, expect, it } from 'vitest';
import { addChapter, deleteChapter, moveChapter, updateChapter } from '../src/lib/chapters';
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
