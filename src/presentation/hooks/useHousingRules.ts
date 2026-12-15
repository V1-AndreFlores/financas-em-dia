import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { mcmvRulesClient } from '../../infrastructure/configuration/mcmvRulesClient';
import type { McmvRulesView } from '../../infrastructure/configuration/mcmvRulesService';
import { todayIsoDate } from '../../shared/utils/date';

/** Mounted only while the simulator is open. Public parameters only, never user data. */
export function useHousingRules() {
  const [view, setView] = useState<McmvRulesView | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [referenceDate, setReferenceDate] = useState(todayIsoDate);
  const generation = useRef(0);
  const running = useRef(false);
  const lastAutomaticCheck = useRef(0);

  const refresh = useCallback(async (force = false) => {
    if (running.current) return;
    const request = generation.current;
    running.current = true;
    lastAutomaticCheck.current = Date.now();
    setBusy(true);
    setFailed(false);
    setReferenceDate(todayIsoDate());
    try {
      const local = await mcmvRulesClient.getLocal();
      if (generation.current !== request) return;
      setView(previous => previous ?? local);
      const updated = await mcmvRulesClient.refresh({ force });
      if (generation.current !== request) return;
      setView(updated);
    } catch {
      if (generation.current === request) setFailed(true);
    } finally {
      if (generation.current === request) {
        running.current = false;
        setBusy(false);
        setReferenceDate(todayIsoDate());
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        setReferenceDate(todayIsoDate());
        void refresh();
      }
    });
    const interval = setInterval(() => {
      setReferenceDate(todayIsoDate());
      // The service enforces its own 24-hour network interval.
      if (AppState.currentState === 'active' && Date.now() - lastAutomaticCheck.current >= 60 * 60 * 1000) void refresh();
    }, 60_000);
    return () => {
      generation.current += 1;
      running.current = false;
      subscription.remove();
      clearInterval(interval);
    };
  }, [refresh]);

  return { view, busy, failed, referenceDate, refresh };
}
