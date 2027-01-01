import { useRouter } from 'expo-router';
import { useMemo, useState, type ReactElement } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { lastTimes, listExercises, type Exercise } from '../db/workouts';
import { today, daysBetween } from '../domain/dates';
import { groupOf, GROUPS, type Group } from '../domain/training';
import { useData } from '../lib/data';
import { askForNewExercise } from '../lib/handoff';
import { useLive } from '../lib/live';
import { describeLast } from '../lib/training';
import { GUTTER, OnCard, useTheme } from '../theme';
import { Button, Choices, Field, Icon, IconButton, Loading, T } from './ui';

/** Every exercise, searchable and filtered by muscle, recently trained first. Tap to pick, tap again to drop. */
export function ExerciseList({ title, picked, onToggle, header, searching: startSearching = false, bottom = 16 }: {
  title: string; picked: number[]; onToggle: (e: Exercise) => void; header?: ReactElement | null; searching?: boolean; bottom?: number;
}) {
  const t = useTheme();
  const router = useRouter();
  const { db, settings: { unit } } = useData();
  const [group, setGroup] = useState<Group | 'All'>('All');
  const [searching, setSearching] = useState(startSearching);
  const [query, setQuery] = useState('');
  const data = useLive(async () => ({ all: await listExercises(db), last: await lastTimes(db) }), [db]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = useMemo(() => {
    if (!data) return [];
    const match = (e: Exercise) => (words.length ? words.every((w) => `${e.name} ${e.muscle} ${groupOf(e.muscle)} ${e.equipment}`.toLowerCase().includes(w)) : group === 'All' || groupOf(e.muscle) === group);
    const day = (e: Exercise) => data.last.get(e.id)?.day ?? '';
    return data.all.filter(match).sort((a, b) => day(b).localeCompare(day(a)) || a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, group]);

  const since = useMemo(() => {
    if (!data || group === 'All') return null;
    const days = data.all.filter((e) => groupOf(e.muscle) === group).map((e) => data.last.get(e.id)?.day).filter((d) => d != null).sort();
    const last = days[days.length - 1];
    if (!last) return `No ${group.toLowerCase()} logged yet`;
    const n = daysBetween(last, today());
    return `Last trained ${n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`}`;
  }, [data, group]);

  const create = () => {
    askForNewExercise((e) => { setQuery(''); setSearching(false); if (!picked.includes(e.id)) onToggle(e); });
    router.push({ pathname: '/new-exercise', params: { name: query.trim(), group: group === 'All' ? '' : group } });
  };

  return (
    <FlatList
      data={list} keyExtractor={(e) => String(e.id)} keyboardShouldPersistTaps="handled" extraData={picked} initialNumToRender={12}
      contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: bottom }}
      ListHeaderComponent={(
        <>
          {header}
          <OnCard.Provider value>
            <View style={{ backgroundColor: t.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: GUTTER, paddingTop: 12, overflow: 'hidden' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingLeft: 4, gap: 10 }}>
                {searching ? (
                  <Field style={{ flex: 1, marginLeft: -4 }} value={query} onChangeText={setQuery} placeholder="Search exercises" autoFocus autoCorrect={false}
                    right={<IconButton icon="close" label="Close search" onPress={() => { setSearching(false); setQuery(''); }} />} />
                ) : (
                  <>
                    <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
                    <IconButton round icon="magnify" label="Search exercises" onPress={() => setSearching(true)} />
                  </>
                )}
              </View>
              {words.length ? null : <Choices label="Muscle" value={group} onChange={setGroup} options={(['All', ...GROUPS] as const).map((g) => ({ key: g, label: g }))} />}
              {since && !words.length ? <T v="small" tone="soft" style={{ paddingLeft: 4, paddingBottom: 4 }}>{since}</T> : null}
              {!data ? <Loading /> : null}
            </View>
          </OnCard.Provider>
        </>
      )}
      renderItem={({ item: e }) => {
        const on = picked.includes(e.id);
        return (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={e.name} onPress={() => onToggle(e)}
            style={({ pressed }) => ({ backgroundColor: pressed ? t.well : t.card, paddingHorizontal: GUTTER + 4, minHeight: 60, marginTop: -StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 12 })}>
            <View style={{ flex: 1, paddingVertical: 8 }}>
              <T v="strong">{e.name}</T>
              <T v="small" tone="soft">{describeLast(data?.last.get(e.id), e.kind, unit)}</T>
            </View>
            <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.accent : t.accentWell }}>
              <Icon name={on ? 'check' : 'plus'} size={22} color={on ? t.onAccent : t.accentInk} />
            </View>
          </Pressable>
        );
      }}
      ListFooterComponent={(
        <OnCard.Provider value>
          <View style={{ backgroundColor: t.card, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, padding: GUTTER, paddingTop: 10, gap: 10 }}>
            {data && !list.length ? <T tone="soft" style={{ paddingLeft: 4 }}>Nothing matches “{query.trim()}”.</T> : null}
            <Button kind="secondary" icon="plus" label={query.trim() ? `Create “${query.trim()}”` : 'Create an exercise'} onPress={create} />
          </View>
        </OnCard.Provider>
      )} />
  );
}
