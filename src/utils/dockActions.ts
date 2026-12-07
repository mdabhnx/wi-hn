type Listener = () => void;

const todoListeners = new Set<Listener>();

export function subscribeOpenNewTodo(listener: Listener): () => void {
  todoListeners.add(listener);
  return () => {
    todoListeners.delete(listener);
  };
}

export function emitOpenNewTodo(): void {
  todoListeners.forEach((fn) => fn());
}
