import { describe, expect, it } from 'vitest';
import { normalizeTasks } from '../models/task-utils';

describe('task comment persistence', () => {
  it('preserves comments and filters unknown reactions', () => {
    const task = normalizeTasks([{
      id: 'task', title: 'Rapport', status: 'todo',
      comments: [{ id: 'comment', authorId: 'user', author: 'Aline', text: 'À relire', at: 123, reactions: { '👍': ['user'], invalid: ['user'] } }]
    }])[0];
    expect(task.comments).toEqual([{ id: 'comment', authorId: 'user', author: 'Aline', text: 'À relire', at: 123, reactions: { '👍': ['user'] } }]);
  });
  it('ignores malformed comments', () => {
    const task = normalizeTasks([{ id: 'task', title: 'Rapport', status: 'todo', comments: [null, {}, { id: 'x', text: 3 }] }])[0];
    expect(task.comments).toEqual([]);
  });
});
