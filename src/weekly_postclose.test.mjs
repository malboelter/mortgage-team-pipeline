import assert from 'node:assert/strict';
import { syncPostcloseEntries, postcloseLabel } from './weekly_tracker.js';

assert.equal(postcloseLabel('six_month', 'six_month:5'), '6 Month Check-In');
assert.equal(postcloseLabel('anniversary', 'anniversary:7:y3'), '3 Year Anniversary');

// minimal fake D1
const state = { todos: [], entries: [], nextId: 1, removed: [] };
const db = {
  prepare(sql) {
    const q = { sql, args: [] };
    q.bind = (...a) => { q.args = a; return q; };
    q.all = async () => {
      if (/FROM weekly_tracker_postclose_removed/.test(sql)) return { results: state.removed.map((id) => ({ todo_id: id })) };
      if (/FROM todos/.test(sql)) return { results: state.todos.filter((t) => t.done && !t.dismissed_at && t.team_match && t.done_at >= q.args[0]).map((t) => ({ id: t.id, kind: t.kind, auto_key: t.auto_key, done_at: t.done_at, name: t.name })) };
      return { results: state.entries.filter((e) => e.source === 'postclose_todo').map((e) => ({ ...e })) };
    };
    q.run = async () => {
      if (/^INSERT OR IGNORE/.test(sql)) {
        if (!state.entries.some((e) => e.suggestion_key === q.args[3])) state.entries.push({ id: state.nextId++, day: q.args[0], category: 'email', phone_type: 'past_clients', note: q.args[1], source: q.args[2], suggestion_key: q.args[3] });
      } else if (/^UPDATE/.test(sql)) {
        const e = state.entries.find((x) => x.id === q.args[2]); e.day = q.args[0]; e.note = q.args[1]; e.category = 'email'; e.phone_type = 'past_clients';
      } else if (/^DELETE/.test(sql)) {
        state.entries = state.entries.filter((x) => x.id !== q.args[0]);
      }
    };
    return q;
  },
  async batch(ops) { for (const o of ops) await o.run(); },
};
state.todos = [
  { id: 1, kind: 'six_month', auto_key: 'six_month:9', done: 1, dismissed_at: null, team_match: 1, done_at: '2026-11-17T16:49:56.650Z', name: 'James Fixtley' },
  { id: 2, kind: 'anniversary', auto_key: 'anniversary:3:y2', done: 1, dismissed_at: null, team_match: 1, done_at: '2026-11-16T03:30:00.000Z', name: 'Late Night' }, // CT 11-15 -> before tracker start
  { id: 3, kind: 'anniversary', auto_key: 'anniversary:4:y1', done: 1, dismissed_at: '2026-11-16 11:00:35', team_match: 1, done_at: '2026-11-17 11:00:35', name: 'Retired' },
  { id: 4, kind: 'six_month', auto_key: 'six_month:12', done: 1, dismissed_at: null, team_match: 0, done_at: '2026-11-17T16:00:00Z', name: 'Not Team' },
  { id: 5, kind: 'anniversary', auto_key: 'anniversary:5:y1', done: 1, dismissed_at: null, team_match: 1, done_at: '2026-11-18 01:30:00', name: 'Evening Done' }, // UTC 01:30 = CT 11-17 7:30pm
];
let r = await syncPostcloseEntries(db);
assert.equal(r.ok, true);
assert.equal(state.entries.length, 2);
assert.deepEqual(state.entries.map((e) => e.day).sort(), ['2026-11-17', '2026-11-17']);
assert.ok(state.entries.every((e) => e.phone_type === 'past_clients' && e.category === 'email'));
assert.ok(state.entries.find((e) => e.note === 'Auto-Added From 6 Month Check-In — James Fixtley'));
// idempotent: no double counting
await syncPostcloseEntries(db); await syncPostcloseEntries(db);
assert.equal(state.entries.length, 2);
// unmark done removes
state.todos[0].done = 0;
await syncPostcloseEntries(db);
assert.equal(state.entries.length, 1);
// mark done again re-adds exactly one
state.todos[0].done = 1;
await syncPostcloseEntries(db); await syncPostcloseEntries(db);
assert.equal(state.entries.length, 2);
// legacy phone_call entry is migrated to Great Emails on sync
state.entries[0].category = 'phone_call';
await syncPostcloseEntries(db);
assert.ok(state.entries.every((e) => e.category === 'email'));
// removed to-do never comes back, even though it is still done
state.removed.push(1);
state.entries = state.entries.filter((e) => e.suggestion_key !== 'postclose:1');
await syncPostcloseEntries(db); await syncPostcloseEntries(db);
assert.equal(state.entries.length, 1);
assert.equal(state.todos[0].done, 1, 'to-do stays done');
console.log('weekly_postclose tests ok');
import { tallyEntries, mergeGoals } from './weekly_tracker.js';
const t = tallyEntries([{ day: '2026-11-17', category: 'email', phone_type: 'past_clients' }, { day: '2026-11-17', category: 'email', phone_type: 'leads' }, { day: '2026-11-17', category: 'phone_call', phone_type: 'past_clients' }], '2026-11-16');
assert.equal(t.counts.email.total, 2); assert.equal(t.counts.email_types.past_clients.tue, 1); assert.equal(t.counts.phone_call.total, 1);
assert.equal(mergeGoals([]).emails.goal_min, 0);
console.log('email tally ok');
