'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorMessage, isApiError } from '@/lib/http/api';
import { currentSubscription, getPushKey, pushSupported, subscribePush, unsubscribePush } from './subscription';

export type PushState =
  | 'loading'
  /** Browser cannot do push (on iPhone: not installed to the home screen). */
  | 'unsupported'
  /** The server has no push keys: hide the control. */
  | 'unavailable'
  /** Blocked in browser settings. */
  | 'denied'
  | 'off'
  | 'on';

export function usePush() {
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publicKey, setPublicKey] = useState('');

  const refresh = useCallback(async () => {
    if (!pushSupported()) return setState('unsupported');
    try {
      const key = await getPushKey();
      if (!key.enabled || !key.publicKey) return setState('unavailable');
      setPublicKey(key.publicKey);
      if (Notification.permission === 'denied') return setState('denied');
      const subscription = await currentSubscription();
      setState(subscription && Notification.permission === 'granted' ? 'on' : 'off');
      setError(null);
    } catch (cause) {
      if (isApiError(cause) && cause.status === 404) return setState('unavailable');
      setState('off');
      setError(errorMessage(cause));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Call from a press: the browser only asks for permission then. */
  const enable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        return false;
      }
      const key = publicKey || (await getPushKey()).publicKey;
      await subscribePush(key);
      setState('on');
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }, [publicKey]);

  const disable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await unsubscribePush();
      setState('off');
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, busy, error, enable, disable, refresh };
}
