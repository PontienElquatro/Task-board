export type Status = 'todo' | 'in-progress' | 'done';
export type Priority = 'low' | 'medium' | 'high';

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
  description?: string;
  assignee?: string;
  parentId?: string;
}

export interface Attachment { id: string; name: string; size: number; type: string; addedAt: number; }

export interface TaskComment { id: string; authorId: string; author: string; text: string; at: number; reactions: Record<string, string[]>; }

export interface Task {
  id: string;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  subTasks: SubTask[];
  goalId?: string;
  projectId?: string;
  createdAt: Date;
  startDate?: Date;
  dueDate?: Date;
  userId: string;
  order?: number;
  tags?: string[];
  archived?: boolean;
  attachments?: Attachment[];
  comments?: TaskComment[];
  key?: number;
  keyPrefix?: string;
  assigneeId?: string;
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  userId: string;
  color?: string;
}
export interface Project { id:string; title:string; archived?:boolean; }

export interface User {
  id: string;
  email: string;
  name: string;
}
