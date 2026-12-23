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
import { AppState } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import { clearFeedSnapshot } from '@/lib/feedCache';
import { clearRequests } from '@/lib/foodieRequests';
import { clearSignedUrlCache } from '@/lib/photos';
import { clearCachedProfile, loadCachedProfile, saveCachedProfile } from '@/lib/profileCache';
import { unregisterPush } from '@/lib/push';
import { savedSession, supabase } from '@/lib/supabase';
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

/** Keeps the current session object when nothing in it changed, so screens keyed on the user don't reload. */
function sameSession(current: Session | null, next: Session | null) {
  return current && next && current.user.id === next.user.id && current.access_token === next.access_token
    ? current
    : next;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profileState, setProfileState] = useState<{
    userId: string;
    profile: Profile | null;
    error?: Error;
  } | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const profileRequest = useRef(0);
  // The last load failed and the saved profile is standing in, so try again when there may be a connection.
  const profileStale = useRef(false);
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
      profileStale.current = true;
      const saved = await loadCachedProfile(userId);
      if (request !== profileRequest.current) return null;
      // Only an account this phone has never loaded has nothing to show.
      setProfileState((current) =>
        current?.userId === userId && current.profile
          ? current
          : saved
            ? { userId, profile: saved }
            : { userId, profile: null, error: new Error(error.message) }
      );
      return null;
    }
    profileStale.current = false;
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
    // Set once auth itself has answered, so the stored session never overrides a newer answer.
    let answered = false;

    const apply = (next: Session | null) => {
      if (!mounted) return;
      setSession((current) => sameSession(current, next));
      setSessionLoading(false);
    };

    // Open with the stored session right away. Renewing an expired one can take half a minute with no signal.
    savedSession().then((saved) => {
      if (saved && !answered) apply(saved);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      answered = true;
      if (next || event === 'SIGNED_OUT') {
        apply(next);
        return;
      }
      // "No session" at launch can also mean it couldn't be renewed offline. The stored copy tells them apart.
      savedSession().then(apply);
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

  // Show the saved profile while the fresh one loads, so launch doesn't wait on the network.
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    loadCachedProfile(userId).then((saved) => {
      if (alive && saved) setProfileState((current) => (current?.userId === userId ? current : { userId, profile: saved }));
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    if (profile) saveCachedProfile(profile);
  }, [profile]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && profileStale.current) refreshProfile();
    });
    return () => sub.remove();
  }, [refreshProfile]);

  const signOut = useCallback(async () => {
    const signedInAs = (await savedSession())?.user.id;
    if (signedInAs) await Promise.all([clearFeedSnapshot(signedInAs), clearCachedProfile(signedInAs)]);
    clearRequests();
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
