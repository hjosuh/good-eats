import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ListFormSheet } from '@/components/recs/ListFormSheet';
import { useSafetySheet } from '@/components/SafetySheet';
import {
  AvatarStack,
  Card,
  EmptyNote,
  ErrorLine,
  IconButton,
  PlaceRow,
  PlaceRowsSkeleton,
  Section,
  SectionTitle,
  StackHeader,
  listTitle,
} from '@/components/recs/kit';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen, ScreenList } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, radii, space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { canRemoveSpot, collaboratorCount, MAX_COLLABORATORS, peopleToPick } from '@/lib/listSharing';
import {
  addMember,
  deleteList,
  featureList,
  isAppAdmin,
  listItems,
  listMembers,
  loadList,
  loadProfile,
  myFoodies,
  myWantList,
  personName,
  placeScores,
  ratedPlaces,
  visitedUnrated,
  type Visited,
  removeFromList,
  removeMember,
  reviewPhotoUrl,
  type ListItem,
  type MiniProfile,
  type PlaceList,
  type PlaceStats,
  type Rated,
} from '@/lib/recs';
import { UUID, toScore } from '@/lib/scores';

type Sort = 'recent' | 'top';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'recent', label: 'recent' },
  { value: 'top', label: 'top rated' },
];

const VISIBILITY_LABEL = { private: 'just you', foodies: 'foodies', public: 'everyone' } as const;

export default function ListScreen() {
  const params = useLocalSearchParams<{ id: string; user?: string }>();
  if (params.id === 'been') return <BeenList userId={typeof params.user === 'string' ? params.user : undefined} />;
  return <PlaceListView id={typeof params.id === 'string' ? params.id : ''} />;
}

/** The been screen's rows: rated spots, then a label and the spots with a plate but no score. */
type BeenRow =
  | { kind: 'rated'; place: Rated['place']; score: number; first: boolean; rank?: number }
  | { kind: 'label' }
  | { kind: 'visited'; place: Visited['place']; first: boolean };
const NO_ROWS: BeenRow[] = [];

/** Every spot someone has rated, best first: their "been" ranking. */
function BeenList({ userId }: { userId?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const target = userId && UUID.test(userId) ? userId : user?.id;
  const mine = target === user?.id;
  const [rows, setRows] = useState<Rated[] | null>(null);
  const [visited, setVisited] = useState<Visited[]>([]);
  const [who, setWho] = useState<MiniProfile | null>(null);
  const [sort, setSort] = useState<Sort>('top');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!target) return;
    const version = ++seq.current;
    try {
      const [rated, profile] = await Promise.all([ratedPlaces(target), mine ? null : loadProfile(target)]);
      // Spots with a plate but no score yet still count as been; plates are foodies-only, so this may be empty.
      const unrated = await visitedUnrated(target, new Set(rated.map((r) => r.place_id)));
      if (version !== seq.current) return;
      setRows(rated);
      setVisited(unrated);
      setWho(profile);
      setError(null);
    } catch (err) {
      if (version !== seq.current) return;
      setRows((prev) => prev ?? []);
      setError(errorText(err, 'could not load these spots.'));
    }
  }, [target, mine]);

  useFocusEffect(
    useCallback(() => {
      load();
      return () => {
        seq.current += 1;
      };
    }, [load])
  );

  const sorted = useMemo(() => {
    if (!rows) return null;
    if (sort === 'top') return rows;
    return [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }, [rows, sort]);

  const beenRows = useMemo(
    (): BeenRow[] => [
      ...(sorted ?? []).map(
        (row, i): BeenRow => ({
          kind: 'rated',
          place: row.place,
          score: row.score,
          first: i === 0,
          rank: sort === 'top' ? i + 1 : undefined,
        })
      ),
      ...(visited.length ? [{ kind: 'label' } as const] : []),
      ...visited.map((row, i): BeenRow => ({ kind: 'visited', place: row.place, first: i === 0 })),
    ],
    [sorted, visited, sort]
  );

  const title = mine ? 'been' : `${personName(who)}'s spots`;
  const count = (rows?.length ?? 0) + visited.length;

  return (
    <ScreenList
      data={rows === null ? NO_ROWS : beenRows}
      keyExtractor={(row) => (row.kind === 'label' ? 'label' : row.kind + row.place.id)}
      initialNumToRender={12}
      renderItem={({ item }) =>
        item.kind === 'label' ? (
          <View style={styles.rowsLabel}>
            <SectionTitle label={mine ? 'been, not rated yet' : 'been, not rated'} />
          </View>
        ) : item.kind === 'rated' ? (
          <PlaceRow
            place={item.place}
            first={item.first}
            rank={item.rank}
            score={item.score}
            caption={mine ? 'you' : undefined}
          />
        ) : (
          <PlaceRow place={item.place} first={item.first} score={null} note={mine ? 'tap to rate it' : null} />
        )
      }
      contentStyle={styles.page}
      gap={space.lg}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.textMuted}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      header={
        <>
          <StackHeader
            title={rows === null && !mine && !who ? undefined : title}
            subtitle={
              rows
                ? `${count} ${count === 1 ? 'spot' : 'spots'}${visited.length ? ` · ${rows.length} rated` : ' rated'}`
                : null
            }
          />
          {rows && rows.length > 1 ? <Segmented options={SORTS} value={sort} onChange={setSort} /> : null}
          <ErrorLine text={error} />
          {sorted === null ? (
            <Card>
              <PlaceRowsSkeleton count={6} />
            </Card>
          ) : sorted.length || visited.length ? null : (
            <EmptyNote
              ios="mappin.and.ellipse"
              md="location_on"
              title={mine ? 'no spots rated yet' : 'nothing to see yet'}
              body={
                mine
                  ? 'post a plate at a spot or rate it, and it lands here.'
                  : 'only their foodies can see where they’ve been.'
              }
              action={mine ? 'explore' : undefined}
              onAction={mine ? () => router.push('/explore') : undefined}
            />
          )}
        </>
      }
    />
  );
}

function PlaceListView({ id: rawId }: { id: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [id, setId] = useState<string | null>(UUID.test(rawId) ? rawId : null);
  // undefined while loading, null when it's gone or hidden.
  const [list, setList] = useState<PlaceList | null | undefined>(undefined);
  const [items, setItems] = useState<ListItem[]>([]);
  const [scores, setScores] = useState<Map<string, PlaceStats>>(new Map());
  const [members, setMembers] = useState<MiniProfile[]>([]);
  const [admin, setAdmin] = useState(false);
  const [sort, setSort] = useState<Sort>('recent');
  const [editing, setEditing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  // "want" is a stand-in for your own want-to-try list, made on first use.
  useEffect(() => {
    if (rawId !== 'want') return;
    myWantList()
      .then(setId)
      .catch((err) => {
        setList(null);
        setError(errorText(err, 'could not load want to try.'));
      });
  }, [rawId]);

  useEffect(() => {
    isAppAdmin().then(setAdmin);
  }, []);

  const load = useCallback(async () => {
    if (!id) {
      if (rawId !== 'want') setList(null);
      return;
    }
    const n = ++seq.current;
    try {
      const [next, rows, people] = await Promise.all([loadList(id), listItems(id), listMembers(id)]);
      if (n !== seq.current) return;
      setList(next);
      setItems(rows);
      setMembers(people);
      setError(null);
      const stats = await placeScores(rows.map((r) => r.place_id)).catch(() => null);
      if (stats && n === seq.current) setScores(stats);
    } catch (err) {
      if (n !== seq.current) return;
      setList((prev) => (prev === undefined ? null : prev));
      setError(errorText(err, 'could not load this list.'));
    }
  }, [id, rawId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const safety = useSafetySheet(() => {
    if (router.canGoBack()) router.back();
    else load();
  });

  const owner = !!list && list.owner_id === user?.id;
  const member = !!list && !owner && members.some((m) => m.id === user?.id);
  const canEdit = owner || member;
  const removable = !!list && items.some((i) => canRemoveSpot(list, i, user?.id));
  // Say who added what once more than one person has a hand in the list.
  const together = members.length > 0 || items.some((i) => i.added_by !== list?.owner_id);

  const rows = useMemo(() => {
    const merged = items.map((item) => ({ item, place: { ...item.place, ...(scores.get(item.place_id) ?? {}) } }));
    if (sort === 'recent') return merged;
    const rank = (p: (typeof merged)[number]['place']) =>
      toScore(p.my_score) ?? toScore(p.circle_score) ?? toScore(p.avg_score) ?? 0;
    return [...merged].sort((a, b) => rank(b.place) - rank(a.place));
  }, [items, scores, sort]);

  async function removeItem(placeId: string) {
    if (!list) return;
    const before = items;
    buzz.tick();
    setItems((prev) => prev.filter((i) => i.place_id !== placeId));
    try {
      await removeFromList(list.id, placeId);
    } catch (err) {
      setItems(before);
      buzz.error();
      setError(errorText(err, 'could not remove that spot.'));
    }
  }

  async function toggleFeatured() {
    if (!list) return;
    const featured = !list.featured;
    buzz.tick();
    setList({ ...list, featured });
    try {
      await featureList(list.id, featured);
    } catch (err) {
      setList({ ...list });
      buzz.error();
      setError(errorText(err, 'could not change featured.'));
    }
  }

  function removeList() {
    if (!list) return;
    confirmDestructive(`delete ${listTitle(list)}?`, 'the list goes away for everyone it’s shared with.', 'delete', async () => {
      try {
        await deleteList(list.id, list.photo_path);
        buzz.success();
        if (router.canGoBack()) router.back();
        else router.replace('/lists');
      } catch (err) {
        buzz.error();
        setError(errorText(err, 'could not delete this list.'));
      }
    });
  }

  function leaveList() {
    if (!list || !user) return;
    confirmDestructive(`leave ${listTitle(list)}?`, 'you can be added back by whoever made it.', 'leave', async () => {
      try {
        await removeMember(list.id, user.id);
        buzz.success();
        if (router.canGoBack()) router.back();
        else router.replace('/lists');
      } catch (err) {
        buzz.error();
        setError(errorText(err, 'could not leave this list.'));
      }
    });
  }

  if (list === undefined) {
    return (
      <Screen contentStyle={styles.content}>
        <StackHeader />
        <Skeleton style={styles.skeleton}>
          <Bone w={200} h={28} />
          <Bone w={140} h={12} />
        </Skeleton>
        <Card>
          <PlaceRowsSkeleton count={5} />
        </Card>
      </Screen>
    );
  }

  if (!list) {
    return (
      <Screen contentStyle={styles.content}>
        <StackHeader title="list not found" />
        <EmptyNote
          ios="list.bullet"
          md="list"
          title="this list isn’t here"
          body={error ?? 'it was deleted, or it isn’t shared with you.'}
        />
      </Screen>
    );
  }

  const count = items.length;
  const subtitle = [
    owner ? null : `by ${personName(list.owner)}`,
    `${count} ${count === 1 ? 'spot' : 'spots'}`,
    VISIBILITY_LABEL[list.visibility],
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ScreenList
      data={rows}
      keyExtractor={({ item }) => item.place_id}
      initialNumToRender={12}
      renderItem={({ item: { item, place }, index }) => (
        <PlaceRow
          place={place}
          first={index === 0}
          rank={sort === 'top' ? index + 1 : undefined}
          note={item.note}
          addedBy={
            !together ? null : item.added_by === user?.id ? 'you' : item.adder ? personName(item.adder) : null
          }
          right={
            editing && canRemoveSpot(list, item, user?.id) ? (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`remove ${place.name}`}
                hitSlop={8}
                pressedScale={0.9}
                onPress={() => removeItem(item.place_id)}
                style={styles.remove}
              >
                <Icon ios="minus" md="remove" size={14} color={colors.onAccent} />
              </PressableScale>
            ) : undefined
          }
        />
      )}
      contentStyle={styles.page}
      gap={space.lg}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.textMuted}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      header={
        <>
          <StackHeader
            title={listTitle(list)}
            subtitle={subtitle}
            right={
              <>
                {admin && list.kind === 'custom' && list.visibility === 'public' ? (
                  <IconButton
                    ios={list.featured ? 'sparkles' : 'sparkle'}
                    md="auto_awesome"
                    label={list.featured ? 'unfeature list' : 'feature list'}
                    active={list.featured}
                    onPress={toggleFeatured}
                  />
                ) : null}
                {owner && list.kind === 'custom' ? (
                  <IconButton
                    ios="person.badge.plus"
                    md="person_add"
                    label="collaborators"
                    onPress={() => setPeopleOpen(true)}
                  />
                ) : null}
                {owner ? (
                  <IconButton ios="pencil" md="edit" label="edit list" onPress={() => setFormOpen(true)} />
                ) : null}
                {!canEdit && user && list.kind === 'custom' ? (
                  <IconButton
                    ios="ellipsis"
                    md="more_horiz"
                    label="report or block"
                    onPress={() =>
                      safety.open({ type: 'list', id: list.id, userId: list.owner_id, name: personName(list.owner) })
                    }
                  />
                ) : null}
              </>
            }
          />

          {list.photo_path ? (
            <Image
              source={{ uri: reviewPhotoUrl(list.photo_path) }}
              style={styles.photo}
              contentFit="cover"
              transition={imageFade(160)}
              accessibilityLabel={`photo for ${listTitle(list)}`}
            />
          ) : null}
          {list.description ? <Text style={styles.description}>{list.description}</Text> : null}
          {list.featured ? (
            <View style={styles.featured}>
              <Icon ios="sparkles" md="auto_awesome" size={12} color={colors.accent} />
              <Text style={styles.featuredText}>featured by good eats</Text>
            </View>
          ) : null}

          {members.length ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="collaborators on this list"
              pressedScale={0.985}
              disabled={!owner}
              onPress={() => setPeopleOpen(true)}
              style={styles.members}
            >
              <AvatarStack people={[...(list.owner ? [list.owner] : []), ...members]} />
              <Text style={styles.membersText} numberOfLines={1}>
                with {members.map((m) => (m.id === user?.id ? 'you' : personName(m))).join(', ')}
              </Text>
            </PressableScale>
          ) : null}

          <ErrorLine text={error} />

          <Section
            label={count ? 'spots' : 'no spots yet'}
            action={removable ? (editing ? 'done' : 'edit') : undefined}
            onAction={() => {
              buzz.tick();
              setEditing((e) => !e);
            }}
          >
            {count > 1 ? <Segmented options={SORTS} value={sort} onChange={setSort} /> : null}
            {!count ? (
              <EmptyNote
                ios="bookmark"
                md="bookmark"
                title={list.kind === 'want' ? 'nothing saved yet' : 'an empty list'}
                body={
                  canEdit
                    ? 'tap save on any spot to add it here.'
                    : 'check back once they’ve added a few spots.'
                }
                action={canEdit ? 'explore' : undefined}
                onAction={canEdit ? () => router.push('/explore') : undefined}
              />
            ) : null}
          </Section>
        </>
      }
      footer={
        owner || member ? (
          <View style={styles.footer}>
            {owner && list.kind === 'custom' ? (
              <Button label="delete list" variant="plain" size="sm" onPress={removeList} />
            ) : null}
            {member ? <Button label="leave list" variant="plain" size="sm" onPress={leaveList} /> : null}
          </View>
        ) : null
      }
    >
      <ListFormSheet
        open={formOpen}
        list={list}
        onClose={() => setFormOpen(false)}
        onSaved={(next) => setList((prev) => (prev ? { ...prev, ...next } : prev))}
      />
      {owner && list.kind === 'custom' ? (
        <PeopleSheet
          open={peopleOpen}
          listId={list.id}
          members={members}
          onClose={() => setPeopleOpen(false)}
          onChange={setMembers}
        />
      ) : null}
      {safety.sheet}
    </ScreenList>
  );
}

/** Pick up to two foodies who can add spots to this list with you, and take off the ones they added. */
function PeopleSheet({
  open,
  listId,
  members,
  onClose,
  onChange,
}: {
  open: boolean;
  listId: string;
  members: MiniProfile[];
  onClose: () => void;
  onChange: (next: MiniProfile[]) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [foodies, setFoodies] = useState<MiniProfile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(members);
  latest.current = members;

  useEffect(() => {
    if (!open || !user) return;
    setError(null);
    let live = true;
    myFoodies(user.id)
      .then((rows) => live && setFoodies(peopleToPick(latest.current, rows)))
      .catch((err) => {
        if (!live) return;
        setFoodies(latest.current);
        setError(errorText(err, 'could not load your foodies.'));
      });
    return () => {
      live = false;
    };
  }, [open, user]);

  const full = members.length >= MAX_COLLABORATORS;

  async function toggle(person: MiniProfile) {
    const on = !latest.current.some((m) => m.id === person.id);
    // One change at a time, so swapping one person for another never looks like a third.
    if (busy || (on && full)) return;
    const before = latest.current;
    buzz.tick();
    setError(null);
    setBusy(true);
    onChange(on ? [...before, person] : before.filter((m) => m.id !== person.id));
    try {
      if (on) await addMember(listId, person.id);
      else await removeMember(listId, person.id);
    } catch (err) {
      onChange(latest.current.filter((m) => m.id !== person.id).concat(on ? [] : [person]));
      buzz.error();
      setError(errorText(err, 'could not update collaborators.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.sheetTitle}>collaborators</Text>
      <Text style={styles.sheetSub}>
        invite up to {MAX_COLLABORATORS} foodies to add spots. they can only take off the ones they added.
      </Text>
      <Text style={styles.sheetCount}>{collaboratorCount(members.length)}</Text>
      {foodies === null ? (
        <Skeleton style={styles.sheetList}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.personRow}>
              <Bone w={36} h={36} r={18} />
              <Bone w={[120, 90, 140][i]} h={12} />
            </View>
          ))}
        </Skeleton>
      ) : foodies.length ? (
        <ScrollView style={[styles.sheetList, styles.sheetScroll]}>
          {foodies.map((f, i) => {
            const on = members.some((m) => m.id === f.id);
            const off = full && !on;
            return (
              <PressableScale
                key={f.id}
                accessibilityRole="checkbox"
                accessibilityLabel={personName(f)}
                accessibilityState={{ checked: on, disabled: off }}
                disabled={off}
                pressedScale={0.985}
                onPress={() => toggle(f)}
                style={[styles.personRow, i > 0 && styles.divider, off && styles.personOff]}
              >
                <Avatar name={personName(f)} path={f.avatar_url} size={36} />
                <View style={styles.flex}>
                  <Text style={styles.personName} numberOfLines={1}>
                    {personName(f)}
                  </Text>
                  <Text style={styles.personMeta} numberOfLines={1}>
                    @{f.username}
                  </Text>
                </View>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Icon ios="checkmark" md="check" size={13} color={colors.onAccent} /> : null}
                </View>
              </PressableScale>
            );
          })}
        </ScrollView>
      ) : (
        <Text style={[styles.sheetSub, styles.sheetList]}>add some foodies first, then invite them to your lists.</Text>
      )}
      <ErrorLine text={error} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  page: {
    paddingTop: space.sm,
  },
  rowsLabel: {
    paddingTop: space.lg,
  },
  footer: {
    paddingTop: space.lg,
    gap: space.lg,
  },
  content: {
    paddingTop: space.sm,
    gap: space.lg,
  },
  skeleton: {
    gap: space.sm,
  },
  photo: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radii.md,
    backgroundColor: c.fill,
  },
  description: {
    ...type.body,
    color: c.textMuted,
    marginTop: -space.sm,
  },
  featured: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: c.accentSoft,
  },
  featuredText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.accent,
  },
  members: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  membersText: {
    ...type.meta,
    color: c.textMuted,
    flex: 1,
  },
  remove: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: c.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    ...type.title,
    color: c.text,
  },
  sheetSub: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 2,
  },
  sheetCount: {
    ...type.meta,
    color: c.accent,
    marginTop: space.sm,
  },
  personOff: {
    opacity: 0.4,
  },
  sheetList: {
    marginTop: space.md,
  },
  sheetScroll: {
    maxHeight: 340,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  flex: {
    flex: 1,
  },
  personName: {
    ...type.name,
    color: c.text,
  },
  personMeta: {
    ...type.meta,
    color: c.textMuted,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: c.accent,
    borderColor: c.accent,
  },
}));
