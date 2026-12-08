type Listener = () => void;

const todoListeners = new Set<Listener>();
const alarmListeners = new Set<Listener>();

export function subscribeOpenNewTodo(listener: Listener): () => void {
  todoListeners.add(listener);
  return () => {
    todoListeners.delete(listener);
  };
}

export function emitOpenNewTodo(): void {
  todoListeners.forEach((fn) => fn());
}

export function subscribeOpenNewAlarm(listener: Listener): () => void {
  alarmListeners.add(listener);
  return () => {
    alarmListeners.delete(listener);
  };
}

export function emitOpenNewAlarm(): void {
  alarmListeners.forEach((fn) => fn());
}
