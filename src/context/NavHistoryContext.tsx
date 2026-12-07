import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';

export type NavLayerKind =
  | 'admin-login'
  | 'login-otp'
  | 'login-step2'
  | 'guest-tab'
  | 'guest-team'
  | 'guest-switcher'
  | 'admin-tab'
  | 'admin-settings'
  | 'admin-settings-sub'
  | 'admin-form'
  | 'admin-modal'
  | 'logout-modal';

interface NavLayer {
  kind: NavLayerKind;
  token: number;
  onPop: () => void;
}

interface NavHistoryContextValue {
  pushLayer: (kind: NavLayerKind, onPop: () => void, options?: { url?: string }) => number;
  replaceTopLayer: (
    expectedKinds: NavLayerKind | NavLayerKind[],
    nextKind: NavLayerKind,
    onPop: () => void,
    options?: { url?: string }
  ) => number;
  dismissLayer: (kind: NavLayerKind, token?: number) => void;
  requestStepBack: (expectedKind?: NavLayerKind) => boolean;
  resetLayers: (rootLabel: string, url?: string) => void;
  hasLayers: () => boolean;
  setRootPopHandler: (handler: ((event: PopStateEvent) => void) | null) => void;
}

const NavHistoryContext = createContext<NavHistoryContextValue | null>(null);

export const NavHistoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const layersRef = useRef<NavLayer[]>([]);
  const tokenCounterRef = useRef(0);
  const ignoreNextPopCountRef = useRef(0);
  const rootPopHandlerRef = useRef<((event: PopStateEvent) => void) | null>(null);

  useEffect(() => {
    try {
      const currentState = window.history.state as Record<string, unknown> | null;
      if (!currentState || (!currentState.appRoot && !currentState.appLayerToken && !currentState.appPortalRoot)) {
        window.history.replaceState(
          { ...(currentState ?? {}), appRoot: true, path: window.location.pathname },
          '',
          window.location.href
        );
      }
    } catch {
      // Ignore history API restrictions in sandboxed contexts
    }

    const handlePopState = (event: PopStateEvent) => {
      if (ignoreNextPopCountRef.current > 0) {
        ignoreNextPopCountRef.current -= 1;
        return;
      }

      const topLayer = layersRef.current.pop();
      if (topLayer) {
        try {
          topLayer.onPop();
        } catch {
          // Ensure listener stays resilient if an unmounted callback throws
        }
        return;
      }

      rootPopHandlerRef.current?.(event);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const pushLayer = useCallback(
    (kind: NavLayerKind, onPop: () => void, options?: { url?: string }): number => {
      const token = ++tokenCounterRef.current;
      layersRef.current.push({ kind, token, onPop });
      try {
        window.history.pushState(
          {
            appLayerToken: token,
            appLayerKind: kind,
            path: options?.url ?? window.location.pathname,
          },
          '',
          options?.url ?? window.location.href
        );
      } catch {
        // Ignore history API restrictions
      }
      return token;
    },
    []
  );

  const replaceTopLayer = useCallback(
    (
      expectedKinds: NavLayerKind | NavLayerKind[],
      nextKind: NavLayerKind,
      onPop: () => void,
      options?: { url?: string }
    ): number => {
      const allowed = Array.isArray(expectedKinds) ? expectedKinds : [expectedKinds];
      const top = layersRef.current[layersRef.current.length - 1];
      if (top && allowed.includes(top.kind)) {
        const token = ++tokenCounterRef.current;
        layersRef.current[layersRef.current.length - 1] = {
          kind: nextKind,
          token,
          onPop,
        };
        try {
          window.history.replaceState(
            {
              appLayerToken: token,
              appLayerKind: nextKind,
              path: options?.url ?? window.location.pathname,
            },
            '',
            options?.url ?? window.location.href
          );
        } catch {
          // Ignore history API restrictions
        }
        return token;
      }
      return pushLayer(nextKind, onPop, options);
    },
    [pushLayer]
  );

  const dismissLayer = useCallback((kind: NavLayerKind, token?: number) => {
    const idx = layersRef.current.findIndex(
      (layer) => layer.kind === kind && (token === undefined || layer.token === token)
    );
    if (idx === -1) return;

    const isTop = idx === layersRef.current.length - 1;
    const [removed] = layersRef.current.splice(idx, 1);

    if (isTop) {
      try {
        const stateToken = (window.history.state as { appLayerToken?: number } | null)?.appLayerToken;
        if (stateToken === removed.token) {
          ignoreNextPopCountRef.current += 1;
          window.history.back();
        }
      } catch {
        // Ignore history API restrictions
      }
    }
  }, []);

  const requestStepBack = useCallback((expectedKind?: NavLayerKind): boolean => {
    const top = layersRef.current[layersRef.current.length - 1];
    if (!top) return false;
    if (expectedKind && top.kind !== expectedKind) return false;

    try {
      const stateToken = (window.history.state as { appLayerToken?: number } | null)?.appLayerToken;
      if (stateToken === top.token) {
        window.history.back();
        return true;
      }
    } catch {
      // Fall through to synchronous pop
    }

    layersRef.current.pop();
    top.onPop();
    return true;
  }, []);

  const resetLayers = useCallback((rootLabel: string, url?: string) => {
    layersRef.current = [];
    try {
      window.history.replaceState(
        {
          appPortalRoot: rootLabel,
          path: url ?? window.location.pathname,
        },
        '',
        url ?? window.location.href
      );
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  const hasLayers = useCallback(() => layersRef.current.length > 0, []);

  const setRootPopHandler = useCallback(
    (handler: ((event: PopStateEvent) => void) | null) => {
      rootPopHandlerRef.current = handler;
    },
    []
  );

  const value = useMemo<NavHistoryContextValue>(
    () => ({
      pushLayer,
      replaceTopLayer,
      dismissLayer,
      requestStepBack,
      resetLayers,
      hasLayers,
      setRootPopHandler,
    }),
    [
      pushLayer,
      replaceTopLayer,
      dismissLayer,
      requestStepBack,
      resetLayers,
      hasLayers,
      setRootPopHandler,
    ]
  );

  return <NavHistoryContext.Provider value={value}>{children}</NavHistoryContext.Provider>;
};

export function useNavHistory(): NavHistoryContextValue {
  const ctx = useContext(NavHistoryContext);
  if (!ctx) {
    throw new Error('useNavHistory must be used within a NavHistoryProvider.');
  }
  return ctx;
}
