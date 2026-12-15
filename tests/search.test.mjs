import assert from 'node:assert/strict';
import test from 'node:test';
import { searchFilter } from '../lib/search.ts';

test('searches usernames and display names', () => {
  assert.equal(searchFilter('Maya'), 'username.ilike."%maya%",display_name.ilike."%maya%"');
});

test('a full name searches display names with the space kept', () => {
  assert.equal(searchFilter('maya  chen'), 'username.ilike."%mayachen%",display_name.ilike."%maya chen%"');
});

test('a leading @ is a username', () => {
  assert.equal(searchFilter('@maya_c'), 'username.ilike."%maya_c%",display_name.ilike."%maya_c%"');
});

test('filter syntax in the typed text is dropped', () => {
  assert.equal(searchFilter('a),id.eq.(x"'), 'username.ilike."%aideqx%",display_name.ilike."%aid.eq.x%"');
});

test('names in other scripts still search display names', () => {
  assert.equal(searchFilter('José'), 'username.ilike."%jos%",display_name.ilike."%josé%"');
  assert.equal(searchFilter('美玲'), 'display_name.ilike."%美玲%"');
});
