import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Card, EmptyNote, ErrorLine, Section, StackHeader } from '@/components/recs/kit';
import { markContactsTipSeen } from '@/components/FirstRunCard';
import { InviteFriends, canInvite } from '@/components/InviteFriends';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { Toggle } from '@/components/ui/Toggle';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, motion, space, type } from '@/constants/theme';
import { pasteButton, readCopiedText } from '@/lib/clipboard';
import { findFriendsInContacts, findableByPhone, setFindableByPhone } from '@/lib/contacts';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import {
  INVITE_GOAL,
  cleanUsername,
  homeRoute,
  inviteFromText,
  peekPendingInvite,
  setPendingInvite,
  setWelcoming,
  takePendingInvite,
} from '@/lib/invite';
import { shareInvite } from '@/lib/sendInvite';
import { requestFoodie, type MiniProfile } from '@/lib/recs';
import { supabase } from '@/lib/supabase';

type Link = 'foodies' | 'sent' | 'incoming';

/** Finds people from your contacts who are already on Good Eats. Also the last step of sign-up (`welcome`). */
export default function FindFriendsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const welcome = useLocalSearchParams<{ welcome?: string }>().welcome === '1';
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ checked: number; matches: MiniProfile[] } | null>(null);
  const [denied, setDenied] = useState(false);
  const [links, setLinks] = useState<Map<string, Link>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [findable, setFindable] = useState<boolean | null>(null);
  // Sign-up asks who sent the invite: filled in from an opened invite link, or typed from the message it came in.
  const [handle, setHandle] = useState(() => (welcome ? (peekPendingInvite() ?? '') : ''));
  const [inviter, setInviter] = useState<{ handle: string; person: MiniProfile | null } | null>(null);
  // A lookup that got no answer, which isn't the same as no one having that username.
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupTry, setLookupTry] = useState(0);
  const [acted, setActed] = useState(false);
  // The username an invite link gave, as opposed to one typed in. Opening someone's link is asking to add them, so
  // that request is sent without another tap.
  const [linked, setLinked] = useState<string | null>(() => (welcome ? peekPendingInvite() : null));
  const [linksLoaded, setLinksLoaded] = useState(false);
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const autoAdded = useRef<string | null>(null);
  const PasteButton = useMemo(() => (welcome ? pasteButton() : null), [welcome]);

  useEffect(() => {
    if (!user) return;
    findableByPhone(user.id).then(setFindable, () => setFindable(true));
  }, [user]);

  const loadLinks = useCallback(async () => {
    if (!user) return;
    const { data, error: failed } = await supabase
      .from('friendships')
      .select('requester_id, addressee_id, status')
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
    // Keep what we knew: treating everyone as a stranger would ask people who are already foodies.
    if (failed) return;
    const next = new Map<string, Link>();
    for (const row of (data ?? []) as { requester_id: string; addressee_id: string; status: string }[]) {
      const other = row.requester_id === user.id ? row.addressee_id : row.requester_id;
      next.set(other, row.status === 'accepted' ? 'foodies' : row.requester_id === user.id ? 'sent' : 'incoming');
    }
    setLinks(next);
    setLinksLoaded(true);
  }, [user]);

  useEffect(() => {
    if (welcome) loadLinks();
  }, [welcome, loadLinks]);

  const takeInvite = useCallback((username: string) => {
    setPendingInvite(username);
    setLinked(username);
    setHandle(username);
    setPasteNote(null);
  }, []);

  // The download page copies the invite link when someone taps a download button, so it is still there after the
  // install. Android can look without asking; iPhones get Apple's paste button below instead.
  const ownUsername = profile?.username;
  useEffect(() => {
    if (!welcome || peekPendingInvite()) return;
    let alive = true;
    readCopiedText().then((text) => {
      const username = inviteFromText(text);
      if (alive && username && username !== ownUsername && !peekPendingInvite()) takeInvite(username);
    });
    return () => {
      alive = false;
    };
  }, [welcome, ownUsername, takeInvite]);

  function pasted(text: string) {
    const fromLink = inviteFromText(text);
    const username = fromLink ?? cleanUsername(text);
    if (!username || username === ownUsername) {
      setPasteNote('that isn’t a good eats invite. copy the message your friend sent and try again.');
      return;
    }
    buzz.tick();
    if (fromLink) takeInvite(username);
    else {
      setHandle(username);
      setPasteNote(null);
    }
  }

  const wanted = welcome ? cleanUsername(handle) : null;
  useEffect(() => {
    setLookupError(null);
    if (!user || !wanted) return;
    let alive = true;
    const timer = setTimeout(async () => {
      const { data, error: failed } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .eq('username', wanted)
        .neq('id', user.id)
        .maybeSingle();
      if (!alive) return;
      if (failed) setLookupError(errorText(failed, 'could not look them up right now.'));
      else setInviter({ handle: wanted, person: (data as MiniProfile | null) ?? null });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [user, wanted, lookupTry]);
  const found = inviter && inviter.handle === wanted ? inviter : null;
  const invitedBy = found?.person && linked === found.handle ? found.person : null;

  async function invite() {
    buzz.tick();
    try {
      await shareInvite(profile?.username);
    } catch {
      buzz.error();
    }
  }

  function finish() {
    buzz.tick();
    setWelcoming(null);
    router.replace(homeRoute());
  }

  async function check() {
    if (!user || busy) return;
    buzz.tick();
    setBusy(true);
    setError(null);
    try {
      const found = await findFriendsInContacts(user.phone);
      if (found.status === 'denied') {
        setDenied(true);
        return;
      }
      if (welcome) markContactsTipSeen(user.id);
      await loadLinks();
      setResult({ checked: found.checked, matches: found.matches });
      buzz.success();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not check your contacts.'));
    } finally {
      setBusy(false);
    }
  }

  async function add(person: MiniProfile) {
    if (!user) return;
    setLinks((current) => new Map(current).set(person.id, 'sent'));
    setActed(true);
    // The invite has done its job, so it shouldn't lead to the circle tab's search as well.
    if (peekPendingInvite() === person.username) takePendingInvite();
    buzz.success();
    try {
      await requestFoodie(user.id, person.id);
    } catch (err) {
      setLinks((current) => {
        const next = new Map(current);
        next.delete(person.id);
        return next;
      });
      buzz.error();
      setError(errorText(err, 'could not send that request.'));
    }
  }

  // Runs once per person: if the request fails, the add button is there to try again.
  const autoAdd = invitedBy && linksLoaded && !links.has(invitedBy.id) && autoAdded.current !== invitedBy.id ? invitedBy : null;
  useEffect(() => {
    if (!autoAdd) return;
    autoAdded.current = autoAdd.id;
    add(autoAdd);
    // `add` only reads what this effect already depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAdd]);

  async function toggleFindable(next: boolean) {
    if (!user) return;
    const previous = findable;
    setFindable(next);
    try {
      await setFindableByPhone(user.id, next);
    } catch (err) {
      setFindable(previous);
      setError(errorText(err, 'could not save that.'));
    }
  }

  const personRow = (person: MiniProfile, i: number) => {
    const name = (person.display_name || person.username).toLowerCase();
    const link = links.get(person.id);
    return (
      <View key={person.id} style={[styles.row, i > 0 && styles.divider]}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`open ${name}`}
          pressedScale={0.98}
          onPress={() => router.push({ pathname: '/foodie/[id]', params: { id: person.id } })}
          style={styles.person}
        >
          <Avatar name={name} path={person.avatar_url} size={40} />
          <View style={styles.personText}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.muted} numberOfLines={1}>
              @{person.username}
            </Text>
          </View>
        </PressableScale>
        {link === 'foodies' ? (
          <Text style={styles.status}>foodie</Text>
        ) : link === 'sent' ? (
          <Text style={styles.status}>requested</Text>
        ) : link === 'incoming' ? (
          <Button
            label="accept"
            size="sm"
            onPress={() => router.push({ pathname: '/foodie/[id]', params: { id: person.id } })}
          />
        ) : (
          <Button label="add" size="sm" variant="secondary" onPress={() => add(person)} />
        )}
      </View>
    );
  };

  const matched = !!result && result.matches.length > 0;
  const contacts = (
    <>
      {Platform.OS === 'web' ? (
        <EmptyNote ios="iphone" md="smartphone" title="open good eats on your phone to check your contacts" />
      ) : !result ? (
        <Card style={styles.intro}>
          <View style={styles.introIcon}>
            <Icon ios="person.2.fill" md="group" size={22} color={colors.accent} />
          </View>
          <Text style={styles.body}>
            your phone scrambles each number, then sends only the scrambled versions to good eats to look for matches.
            names are never sent, and we don’t keep any of it.
          </Text>
          {denied ? (
            <Text style={styles.muted}>
              good eats doesn’t have access to your contacts. you can turn it on in your phone’s settings.
            </Text>
          ) : null}
          <Button label="check my contacts" loading={busy} onPress={check} />
        </Card>
      ) : result.matches.length === 0 ? (
        <EmptyNote
          ios="person.crop.circle.badge.questionmark"
          md="person_search"
          title="none of your contacts are here yet"
          body={
            welcome
              ? 'invite them below. once they join and add you, you’ll see each other’s plates.'
              : 'send them your link. once they join and add you, you’ll see each other’s plates.'
          }
          // Sign-up has the invite step right under this, so one button is enough there.
          action={welcome ? undefined : 'invite a foodie'}
          onAction={welcome ? undefined : invite}
        />
      ) : (
        <Animated.View entering={FadeIn.duration(motion.enter)}>
          <Section label={`on good eats · ${result.matches.length}`}>
            <Card>
              {result.matches.map(personRow)}
            </Card>
          </Section>
        </Animated.View>
      )}
    </>
  );

  return (
    <Screen scroll contentStyle={styles.content}>
      {welcome ? (
        <View style={styles.welcome}>
          <Text style={styles.welcomeTitle}>find your friends</Text>
          <Text style={styles.body}>
            good eats is better together. add who invited you, see who’s already here, then invite {INVITE_GOAL} friends.
          </Text>
        </View>
      ) : (
        <StackHeader title="find friends" subtitle="see who from your contacts is already on good eats." />
      )}

      {welcome ? (
        <Section label="got an invite?">
          <TextField
            autoCapitalize="none"
            autoCorrect={false}
            value={handle}
            onChangeText={(text) => setHandle(text.toLowerCase().replace(/[^a-z0-9_@]/g, '').slice(0, 25))}
            placeholder="their username"
            accessibilityLabel="the username of the friend who invited you"
            leading={<Text style={styles.at}>@</Text>}
          />
          {found?.person ? (
            <Animated.View entering={FadeIn.duration(motion.enter)}>
              <Card>{personRow(found.person, 0)}</Card>
              {invitedBy && links.get(invitedBy.id) === 'sent' ? (
                <Text style={styles.muted}>
                  we sent @{invitedBy.username} your foodie request. you’ll see each other’s plates once they accept.
                </Text>
              ) : null}
            </Animated.View>
          ) : found ? (
            <Text style={styles.muted}>no foodie called @{found.handle} yet. check the spelling in your invite.</Text>
          ) : lookupError ? (
            <View style={styles.lookupFailed}>
              <Text style={styles.muted}>{lookupError}</Text>
              <Button
                label="try again"
                size="sm"
                variant="secondary"
                onPress={() => {
                  if (!linksLoaded) loadLinks();
                  setLookupTry((n) => n + 1);
                }}
              />
            </View>
          ) : PasteButton && !wanted ? (
            <View style={styles.paste}>
              <Text style={[styles.muted, styles.pasteText]}>
                {pasteNote ?? 'got an invite? copy the message, paste it here and we’ll find who sent it.'}
              </Text>
              <PasteButton
                acceptedContentTypes={['plain-text', 'url']}
                displayMode="iconAndLabel"
                cornerStyle="capsule"
                backgroundColor={colors.accent}
                foregroundColor={colors.onAccent}
                style={styles.pasteButton}
                onPress={(data) => {
                  if (data.type === 'text') pasted(data.text);
                }}
              />
            </View>
          ) : null}
        </Section>
      ) : null}

      {welcome && !matched ? <Section label="already here?">{contacts}</Section> : contacts}

      <ErrorLine text={error} />

      {welcome && canInvite(profile?.username) ? (
        <Section label={`invite ${INVITE_GOAL} friends`}>
          <InviteFriends username={profile?.username} onSent={() => setActed(true)} />
        </Section>
      ) : null}

      {welcome ? (
        <Button
          label={result || acted ? 'continue' : 'skip for now'}
          variant={result || acted ? 'primary' : 'secondary'}
          onPress={finish}
        />
      ) : null}

      {findable !== null ? (
        <Card style={styles.setting}>
          <View style={styles.settingText}>
            <Text style={styles.name}>let people find me by my number</Text>
            <Text style={styles.muted}>
              friends who have your phone number in their contacts can find you here.
            </Text>
          </View>
          <Toggle label="let people find me by my number" value={findable} onValueChange={toggleFindable} />
        </Card>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    gap: space.xl,
  },
  welcome: {
    gap: space.sm,
    paddingTop: space.xl,
  },
  lookupFailed: {
    gap: space.sm,
    alignItems: 'flex-start',
  },
  welcomeTitle: {
    ...type.display,
    color: c.text,
  },
  intro: {
    paddingVertical: space.lg,
    gap: space.md,
    alignItems: 'flex-start',
  },
  introIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accentSoft,
  },
  body: {
    ...type.body,
    color: c.text,
  },
  muted: {
    ...type.meta,
    color: c.textMuted,
  },
  paste: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  pasteText: {
    flex: 1,
  },
  pasteButton: {
    width: 104,
    height: 38,
  },
  at: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: c.textMuted,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    minHeight: 64,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  person: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  personText: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  status: {
    ...type.meta,
    color: c.textFaint,
  },
  setting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  settingText: {
    flex: 1,
    gap: 2,
  },
}));
