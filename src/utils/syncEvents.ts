type SyncChangeListener = () => void;

const listeners = new Set<SyncChangeListener>();

export function subscribeLocalDataChanged(listener: SyncChangeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitLocalDataChanged(): void {
  listeners.forEach((fn) => fn());
}
