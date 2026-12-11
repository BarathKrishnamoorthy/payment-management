const QUEUE_STORAGE_KEY = 'erm_offline_txn_queue';

export const getOfflineQueue = () => {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const enqueueOfflineTxn = (txnPayload) => {
  const current = getOfflineQueue();
  const clientTxnId =
    txnPayload.clientTxnId ||
    `off-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  // Avoid duplicate queueing
  if (current.some((item) => item.clientTxnId === clientTxnId)) {
    return current;
  }

  const next = [
    ...current,
    {
      ...txnPayload,
      clientTxnId,
      queuedAt: new Date().toISOString(),
      syncStatus: 'pending',
    },
  ];
  localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('erm_offline_queue_changed'));
  return next;
};

export const removeSyncedFromQueue = (clientTxnIds = []) => {
  const idSet = new Set(clientTxnIds);
  const next = getOfflineQueue().filter((item) => !idSet.has(item.clientTxnId));
  localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('erm_offline_queue_changed'));
  return next;
};

export const clearOfflineQueue = () => {
  localStorage.removeItem(QUEUE_STORAGE_KEY);
  window.dispatchEvent(new Event('erm_offline_queue_changed'));
};
