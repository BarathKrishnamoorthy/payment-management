import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { getOfflineQueue, enqueueOfflineTxn, removeSyncedFromQueue } from '../utils/offlineQueue';

const OfflineContext = createContext(null);

export const OfflineProvider = ({ children }) => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [pendingTxns, setPendingTxns] = useState(() => getOfflineQueue());
  const [syncing, setSyncing] = useState(false);
  const [lastSyncInfo, setLastSyncInfo] = useState(null);

  const refreshQueue = useCallback(() => {
    setPendingTxns(getOfflineQueue());
  }, []);

  const syncNow = useCallback(async () => {
    const queue = getOfflineQueue();
    if (!queue.length || !localStorage.getItem('rb_token')) return { syncedCount: 0 };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { syncedCount: 0 };

    try {
      setSyncing(true);
      const res = await api.syncOfflineTransactions(queue);
      if (res?.success) {
        const doneIds = [
          ...(res.synced || []).map((t) => t.clientTxnId),
          ...(res.duplicates || []).map((d) => d.clientTxnId),
        ].filter(Boolean);
        removeSyncedFromQueue(doneIds);
        setLastSyncInfo({
          syncedCount: res.syncedCount || 0,
          duplicateCount: res.duplicateCount || 0,
          failedCount: res.failedCount || 0,
          syncedAt: new Date().toISOString(),
        });
        window.dispatchEvent(new Event('erm_transactions_synced'));
      }
      return res;
    } catch (err) {
      return { success: false, error: err.message };
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      syncNow();
    };
    const onOffline = () => setIsOnline(false);
    const onQueueChange = () => refreshQueue();

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('erm_offline_queue_changed', onQueueChange);

    // Attempt initial sync on load if online and authenticated
    if (isOnline && getOfflineQueue().length > 0 && localStorage.getItem('rb_token')) {
      syncNow();
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('erm_offline_queue_changed', onQueueChange);
    };
  }, [syncNow, refreshQueue, isOnline]);

  const queueOfflineTransaction = (payload) => {
    const updated = enqueueOfflineTxn(payload);
    setPendingTxns(updated);
    return updated;
  };

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        pendingTxns,
        pendingCount: pendingTxns.length,
        syncing,
        lastSyncInfo,
        syncNow,
        queueOfflineTransaction,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
};

export const useOffline = () => {
  const ctx = useContext(OfflineContext);
  if (!ctx) {
    throw new Error('useOffline must be used inside OfflineProvider');
  }
  return ctx;
};
