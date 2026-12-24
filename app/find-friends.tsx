import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Card, EmptyNote, ErrorLine, Section, StackHeader } from '@/components/recs/kit';
import { markContactsTipSeen } from '@/components/FirstRunCard';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Toggle } from '@/components/ui/Toggle';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, space, type } from '@/constants/theme';
import { findFriendsInContacts, findableByPhone, setFindableByPhone } from '@/lib/contacts';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { homeRoute, setWelcoming } from '@/lib/invite';
import { requestFoodie, type MiniProfile } from '@/lib/recs';
import { supabase } from '@/lib/supabase';

type Link = 'foodies' | 'sent' | 'incoming';

/** Finds people from your contacts who are already on Good Eats. Also the last step of sign-up (`welcome`). */
export default function FindFriendsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const welcome = useLocalSearchParams<{ welcome?: string }>().welcome === '1';
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ checked: number; matches: MiniProfile[] } | null>(null);
  const [denied, setDenied] = useState(false);
  const [links, setLinks] = useState<Map<string, Link>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [findable, setFindable] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user) return;
    findableByPhone(user.id).then(setFindable, () => setFindable(true));
  }, [user]);

  const loadLinks = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('friendships')
      .select('requester_id, addressee_id, status')
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
    const next = new Map<string, Link>();
    for (const row of (data ?? []) as { requester_id: string; addressee_id: string; status: string }[]) {
      const other = row.requester_id === user.id ? row.addressee_id : row.requester_id;
      next.set(other, row.status === 'accepted' ? 'foodies' : row.requester_id === user.id ? 'sent' : 'incoming');
    }
    setLinks(next);
  }, [user]);

  function finish(toCircle = false) {
    buzz.tick();
    setWelcoming(false);
    router.replace(toCircle ? '/(tabs)/manage' : homeRoute());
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

  return (
    <Screen scroll contentStyle={styles.content}>
      {welcome ? (
        <View style={styles.welcome}>
          <Text style={styles.welcomeTitle}>find your friends</Text>
          <Text style={styles.body}>good eats is better together. see who from your contacts is already here.</Text>
        </View>
      ) : (
        <StackHeader title="find friends" subtitle="see who from your contacts is already on good eats." />
      )}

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
          body="invite a friend from the circle tab and you'll see each other's plates."
          action="invite a foodie"
          onAction={() => (welcome ? finish(true) : router.replace('/(tabs)/manage'))}
        />
      ) : (
        <Animated.View entering={FadeIn.duration(motion.enter)}>
          <Section label={`on good eats · ${result.matches.length}`}>
            <Card>
              {result.matches.map((person, i) => {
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
              })}
            </Card>
          </Section>
        </Animated.View>
      )}

      <ErrorLine text={error} />

      {welcome ? (
        <Button
          label={result ? 'continue' : 'skip for now'}
          variant={result ? 'primary' : 'secondary'}
          onPress={() => finish()}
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
