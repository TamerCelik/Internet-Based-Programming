import { useCallback, useEffect, useState } from 'react';
import { screenTimeApi } from '../api/platformApi';
import { ScreenTimeStatus } from '../api/types';

export function useScreenTimeGuard(deviceToken: string | null, childId: string | null) {
  const [status, setStatus] = useState<ScreenTimeStatus | null>(null);
  const [bonusError, setBonusError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!deviceToken || !childId) return;
    try {
      const data = await screenTimeApi.getStatus(deviceToken, childId);
      setStatus(data);
    } catch {
      // Keep last known status on transient offline errors
    }
  }, [childId, deviceToken]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const reportUsageMinutes = useCallback(
    async (minutesUsed: number) => {
      if (!deviceToken || !childId) return;
      const updated = await screenTimeApi.recordUsage(deviceToken, childId, minutesUsed);
      setStatus(updated);
    },
    [childId, deviceToken]
  );

  const claimPositiveBonus = useCallback(async () => {
    if (!deviceToken || !childId) return false;
    setBonusError(null);
    try {
      await screenTimeApi.claimBonus(deviceToken, childId, 5);
      await refreshStatus();
      return true;
    } catch (err) {
      setBonusError(err instanceof Error ? err.message : 'Günlük bonus sınırına ulaşıldı.');
      return false;
    }
  }, [childId, deviceToken, refreshStatus]);

  return {
    status,
    bonusError,
    refreshStatus,
    reportUsageMinutes,
    claimPositiveBonus,
  };
}
