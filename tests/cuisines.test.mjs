import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { CUISINES, CUISINE_GROUPS, cuisineLabel, placeTags } from '../lib/scores.ts';
import { BRANDS, RULES, spotKind } from '../lib/spotKind.ts';

const folder = new URL('../supabase/migrations/', import.meta.url);
const migrations = readdirSync(folder)
  .sort()
  .map((file) => readFileSync(new URL(file, folder), 'utf8'));
/** The newest migration with this text, since a later one replaces what an earlier one set up. */
const newest = (text) => migrations.filter((sql) => sql.includes(text)).at(-1);
const quoted = (sql) => [...sql.matchAll(/'([^']+)'/g)].map(([, value]) => value);

test('the app and the database know the same cuisines', () => {
  const domain = /alter domain public\.cuisine add constraint cuisine_check check \(([\s\S]*?)\);/;
  const [, values] = domain.exec(newest('alter domain public.cuisine add constraint'));
  assert.deepEqual(quoted(values).sort(), [...CUISINES].sort());
  assert.equal(new Set(CUISINES).size, CUISINES.length);
  const [, origins] = /function private\.is_origin[\s\S]*?p_cuisine in \(([\s\S]*?)\)/.exec(newest('function private.is_origin'));
  assert.deepEqual(quoted(origins), [...CUISINE_GROUPS[0].cuisines]);
});

test('the app and the database label spots by the same rules', () => {
  const sql = newest('insert into private.cuisine_rules');
  const rows = [...sql.matchAll(/^ {2}\((\d+), '([^']+)', '([^']+)', (true|false)\)/gm)];
  assert.deepEqual(
    rows.map(([, rank, cuisine, pattern, tagsOnly]) => [Number(rank), cuisine, pattern.replaceAll('\\y', '\\b'), tagsOnly === 'true']),
    RULES.map((rule, i) => [i + 1, rule.cuisine, rule.match.source, !!rule.tagsOnly])
  );
  assert.ok(sql.includes(`r.rank <= ${BRANDS} `));
  for (const rule of RULES) assert.ok(CUISINES.includes(rule.cuisine), rule.cuisine);
});

test('names and well-known brands say what a spot is', () => {
  const label = (name, extra) => spotKind({ name, ...extra }).label;
  assert.equal(label('Tatsu Ramen'), 'japanese · ramen');
  assert.equal(label('Heytea Gelato Lab+'), 'boba');
  assert.equal(label("Villa's Tacos Grand Central Market"), 'mexican');
  assert.equal(label('Rōk Coffee and Tea - West Village'), 'café');
  assert.equal(label("Le's cafe - Cafe & boba tea"), 'boba');
  assert.equal(label('Mokban Korean Bistro'), 'korean');
  assert.equal(label('Fish Cheeks'), 'thai');
  assert.equal(label("McDonald's"), 'fast food');
  assert.equal(label('Shabu-Zen'), 'hot pot');
  assert.equal(label('Heytea', { cuisines: ['ice_cream'] }), 'boba');
  assert.equal(label('Joe', { cuisine: 'bar' }), 'bar');
  assert.equal(label('Joe', { cuisine: 'sushi' }), 'japanese · sushi');
});

test('a label never reads "other"', () => {
  assert.equal(cuisineLabel('other'), null);
  assert.equal(placeTags('ramen', 2), 'japanese · ramen · $$');
  assert.equal(placeTags('boba', null), 'boba');
});
