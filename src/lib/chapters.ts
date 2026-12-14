import { freeId } from './ids';
import type { Scene } from '../types';

export type ChapterDetails = Pick<Scene, 'title' | 'subtitle' | 'pov' | 'location' | 'storyTime'>;

/** Chapter numbers always follow manuscript order. */
const renumber = (scenes: Scene[]): Scene[] =>
  scenes.map((scene, index) => scene.chapter === index + 1 ? scene : { ...scene, chapter: index + 1 });

const clean = (details: ChapterDetails): ChapterDetails => ({
  title: details.title.trim() || 'Untitled chapter', subtitle: details.subtitle.trim(),
  pov: details.pov.trim(), location: details.location.trim(), storyTime: details.storyTime.trim(),
});

/** A new chapter goes after the given one, or at the end when it is not found. */
const insertionIndex = (scenes: Scene[], afterId?: string) => {
  const found = scenes.findIndex(scene => scene.id === afterId);
  return found < 0 ? scenes.length : found + 1;
};

/**
 * Named for the number the chapter starts with: chapter-3, or chapter-3-1 when that is taken.
 * Reordering changes the number but not the ID, so notes and links that cite a chapter stay correct.
 */
export const newChapterId = (scenes: Scene[], afterId?: string) =>
  freeId(`chapter-${insertionIndex(scenes, afterId) + 1}`, id => scenes.some(scene => scene.id === id));

export function addChapter(scenes: Scene[], id: string, details: ChapterDetails, afterId?: string): Scene[] {
  const at = insertionIndex(scenes, afterId);
  const added: Scene = { id, chapter: at + 1, html: '<p></p>', ...clean(details) };
  return renumber([...scenes.slice(0, at), added, ...scenes.slice(at)]);
}

export function updateChapter(scenes: Scene[], id: string, details: ChapterDetails): Scene[] {
  return scenes.map(scene => scene.id === id ? { ...scene, ...clean(details) } : scene);
}

export function moveChapter(scenes: Scene[], id: string, offset: -1 | 1): Scene[] {
  const from = scenes.findIndex(scene => scene.id === id);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= scenes.length) return scenes;
  const next = [...scenes];
  [next[from], next[to]] = [next[to], next[from]];
  return renumber(next);
}

/** A book always keeps at least one chapter. */
export function deleteChapter(scenes: Scene[], id: string): Scene[] {
  if (scenes.length < 2 || !scenes.some(scene => scene.id === id)) return scenes;
  return renumber(scenes.filter(scene => scene.id !== id));
}

/** Place a chapter at a new position (0-based, measured before removal), e.g. from drag and drop. */
export function reorderChapter(scenes: Scene[], id: string, toIndex: number): Scene[] {
  const from = scenes.findIndex(scene => scene.id === id);
  if (from < 0) return scenes;
  const target = Math.max(0, Math.min(scenes.length, Math.trunc(toIndex)));
  const insertAt = target > from ? target - 1 : target;
  if (insertAt === from) return scenes;
  const next = scenes.filter(scene => scene.id !== id);
  next.splice(insertAt, 0, scenes[from]);
  return renumber(next);
}
