import { useCallback, useEffect, useRef, useState } from 'react';
import { useMediaQuery, useTheme } from '@mui/material';
import { useReducedMotion } from 'motion/react';
import type { OrgRole } from '@reimbursify/shared';
import { useMeQuery } from '@/features/auth/api';
import { useAppDispatch } from '@/store';
import { toast } from '@/store/uiSlice';
import { errorMessage } from '@/services/api';
import { fetchBlob } from '@/utils/files';

/** Current user + role helpers. */
export function useSession() {
  const { data: me, isLoading, refetch } = useMeQuery();
  const roles: OrgRole[] = me?.activeOrg?.roles ?? [];
  return {
    me,
    isLoading,
    refetch,
    org: me?.activeOrg ?? null,
    roles,
    isManager: roles.includes('MANAGER'),
    isFinance: roles.includes('FINANCE'),
    isOrgAdmin: roles.includes('ORG_ADMIN'),
    isPlatformAdmin: !!me?.user.isPlatformAdmin,
    hasRole: (r: OrgRole) => roles.includes(r),
    /** Feature flags default to on until the server says otherwise. */
    feature: (key: string) => me?.features?.[key] !== false,
  };
}

export function useNotify() {
  const dispatch = useAppDispatch();
  return {
    success: (m: string) => dispatch(toast(m, 'success')),
    info: (m: string) => dispatch(toast(m, 'info')),
    warning: (m: string) => dispatch(toast(m, 'warning')),
    error: (e: unknown, fallback?: string) => dispatch(toast(typeof e === 'string' ? e : errorMessage(e, fallback), 'error')),
  };
}

export function useIsMobile() {
  const theme = useTheme();
  return useMediaQuery(theme.breakpoints.down('md'));
}

/** Loads an authenticated file into an object URL for <img>/<iframe> previews. */
export function useAuthedObjectUrl(url: string | null | undefined) {
  const [state, setState] = useState<{ src: string | null; loading: boolean; error: string | null; type: string | null }>({ src: null, loading: !!url, error: null, type: null });
  useEffect(() => {
    if (!url) {
      setState({ src: null, loading: false, error: null, type: null });
      return;
    }
    let revoked = false;
    let objectUrl: string | null = null;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetchBlob(url)
      .then((blob) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ src: objectUrl, loading: false, error: null, type: blob.type });
      })
      .catch((e: Error) => !revoked && setState({ src: null, loading: false, error: e.message, type: null }));
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return state;
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Animated number for KPI tiles. Respects prefers-reduced-motion. */
export function useCountUp(target: number, durationMs = 700) {
  const reduce = useReducedMotion();
  const [value, setValue] = useState(reduce ? target : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduce) {
      setValue(target);
      return;
    }
    const start = performance.now();
    const initial = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(initial + (target - initial) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, reduce]);
  return value;
}

/** URL search-param backed state for filters (keeps filters shareable and back-button friendly). */
export function useLocalStorage<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (next: T) => {
      setV(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    },
    [key],
  );
  return [v, set] as const;
}
