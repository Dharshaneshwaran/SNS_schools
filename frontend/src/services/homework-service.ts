import { apiRequest } from './api-client';

export interface Homework {
  id: string;
  title: string;
  description: string;
  subject: string;
  dueDate: string;
  class: string;
  section: string;
  /** Who posted it and when, for the class feed. */
  teacherName?: string;
  createdAt: string;
}

export async function getHomework(cls: string, section: string): Promise<Homework[]> {
  return apiRequest<Homework[]>(`/homework?class=${encodeURIComponent(cls)}&section=${encodeURIComponent(section)}`);
}
