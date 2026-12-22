import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { clearFeedSnapshot } from '@/lib/feedCache';
import { clearSignedUrlCache } from '@/lib/photos';
import { unregisterPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<Profile | null>;
  /** Merges a local change into the cached profile right away, before the server confirms it. */
  patchProfile: (patch: Partial<Profile>) => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profileState, setProfileState] = useState<{
    userId: string;
    profile: Profile | null;
    error?: Error;
  } | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const profileRequest = useRef(0);
  const userId = session?.user.id;
  const profile = profileState?.userId === userId ? profileState?.profile ?? null : null;
  const loading = sessionLoading || Boolean(userId && profileState?.userId !== userId);

  const refreshProfile = useCallback(async () => {
    const request = ++profileRequest.current;
    if (!userId) {
      setProfileState(null);
      return null;
    }
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (request !== profileRequest.current) return null;
    if (error) {
      console.warn(error.message);
      setProfileState({
        userId,
        profile: null,
        error: new Error(error.message),
      });
      return null;
    }
    setProfileState({ userId, profile: data });
    return data;
  }, [userId]);

  const patchProfile = useCallback(
    (patch: Partial<Profile>) => {
      if (!userId) return;
      // A refresh already in flight would carry the pre-edit row, so let the patch win.
      profileRequest.current += 1;
      setProfileState((prev) =>
        prev?.userId === userId && prev.profile ? { userId, profile: { ...prev.profile, ...patch } } : prev
      );
    },
    [userId]
  );

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setSessionLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    refreshProfile();
    return () => {
      profileRequest.current += 1;
    };
  }, [refreshProfile]);

  const signOut = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) await clearFeedSnapshot(data.session.user.id);
    await unregisterPush().catch(() => {});
    await supabase.auth.signOut();
    clearSignedUrlCache();
    setProfileState(null);
  }, []);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      refreshProfile,
      patchProfile,
      signOut,
    }),
    [session, profile, loading, refreshProfile, patchProfile, signOut]
  );

  if (profileState?.userId === userId && profileState?.error) throw profileState.error;

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
