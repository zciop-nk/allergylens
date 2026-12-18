import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const sql = readFileSync(join(here, '..', 'migrations', '0001_init.sql'), 'utf8')

test('migration creates the three private tables', () => {
  for (const table of ['allergy_profiles', 'safe_places', 'scan_events']) {
    assert.match(sql, new RegExp(`create table public\\.${table}`, 'i'))
  }
})

test('migration enables row-level security and owner-only policies on every table', () => {
  for (const table of ['allergy_profiles', 'safe_places', 'scan_events']) {
    assert.match(sql, new RegExp(`alter table public\\.${table}\\s+enable row level security`, 'i'))
    assert.match(sql, new RegExp(`on public\\.${table}[\\s\\S]*?auth\\.uid\\(\\)\\) = owner_id`, 'i'))
  }
  assert.match(sql, /grant select, insert, update, delete on public\.allergy_profiles to authenticated/i)
  assert.match(sql, /grant select, insert, delete\s+on public\.scan_events\s+to authenticated/i)
})

test('migration keeps one active profile per owner and a cost column per scan', () => {
  assert.match(sql, /create unique index allergy_profiles_one_active_idx[\s\S]*?where is_active/i)
  assert.match(sql, /cost_usd\s+numeric\(10,\s*6\)/i)
  assert.match(sql, /allergens\s+text\[\]/i)
})
