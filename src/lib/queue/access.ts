import { AuthUser, canAccessProvider } from '@/lib/security/rbac';
import { ProviderQueueState, QueueTask } from './types';

export function canViewQueueProvider(
  user: AuthUser | null,
  instanceMode: string,
  providerId: string,
  providerType?: string,
): boolean {
  if (instanceMode === 'single') return true;
  if (!user) return false;
  if (user.role === 'admin') return true;
  return (
    canAccessProvider(user, providerId) ||
    (providerType ? canAccessProvider(user, providerType) : false)
  );
}

export function sanitizeQueueTaskForUser(
  task: QueueTask,
  user: AuthUser | null,
  instanceMode: string,
): QueueTask {
  if (instanceMode === 'single' || user?.role === 'admin') {
    return task;
  }

  const isOwner = Boolean(user && task.userId && task.userId === user.id);
  if (isOwner) {
    return task;
  }

  return {
    ...task,
    title: 'Private task',
    chatId: undefined,
    messageId: undefined,
    userId: undefined,
    error: undefined,
  };
}

export function sanitizeQueueStateForUser(
  state: ProviderQueueState,
  user: AuthUser | null,
  instanceMode: string,
): ProviderQueueState {
  if (instanceMode === 'single' || user?.role === 'admin') {
    return state;
  }

  return {
    ...state,
    activeTask: state.activeTask
      ? sanitizeQueueTaskForUser(state.activeTask, user, instanceMode)
      : null,
    pendingTasks: state.pendingTasks.map((t) =>
      sanitizeQueueTaskForUser(t, user, instanceMode),
    ),
    history: state.history.filter((h) =>
      Boolean(user && h.userId && h.userId === user.id),
    ),
  };
}

export function sanitizeQueuesForUser(
  queues: ProviderQueueState[],
  user: AuthUser | null,
  instanceMode: string,
): ProviderQueueState[] {
  if (instanceMode === 'single') {
    return queues;
  }
  if (!user) {
    return [];
  }
  if (user.role === 'admin') {
    return queues;
  }

  return queues
    .filter((q) =>
      canViewQueueProvider(user, instanceMode, q.providerId, q.providerType),
    )
    .map((q) => sanitizeQueueStateForUser(q, user, instanceMode));
}
