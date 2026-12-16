import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGuildStore } from '../src/guildstore.js';
import { createParties } from '../src/party.js';
import { validGuildTag, validGuildName, cleanGuildName, PARTY_MAX, GUILD_MAX } from '../../src/shared/game.js';

const tmpStore = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ms-guild-'));
  return { store: createGuildStore(path.join(dir, 'guilds.json')), dir };
};

test('gildie: walidacja tagu i nazwy', () => {
  assert.ok(validGuildTag('ABC'));
  assert.ok(validGuildTag('AB12'));
  assert.ok(!validGuildTag('A'));
  assert.ok(!validGuildTag('TOOLONG'));
  assert.ok(!validGuildTag('ab'));
  assert.ok(validGuildName('Zielone Wilki'));
  assert.ok(!validGuildName('ab'));
  assert.ok(!validGuildName('x'.repeat(25)));
  assert.equal(cleanGuildName('  Zielone   Wilki '), 'Zielone Wilki');
});

test('gildie: tworzenie, unikalność, zaproszenia i przyjęcie', async () => {
  const { store } = tmpStore();
  const created = await store.create({ name: 'Zielone Wilki', tag: 'ZW', uid: 1, uname: 'Steve' });
  assert.ok(created.guild.id);
  assert.equal(store.forUser(1).tag, 'ZW');
  assert.ok((await store.create({ name: 'Inna', tag: 'ZW', uid: 2, uname: 'Alex' })).error);
  assert.ok((await store.create({ name: 'zielone wilki', tag: 'XX', uid: 2, uname: 'Alex' })).error);
  assert.ok((await store.invite(created.guild.id, 1, 2)).ok);
  assert.deepEqual(store.invitesFor(2).map(g => g.tag), ['ZW']);
  assert.ok((await store.accept(created.guild.id, 2, 'Alex')).guild);
  assert.equal(store.forUser(2).members.length, 2);
  assert.equal(store.invitesFor(2).length, 0);
  assert.ok((await store.accept(created.guild.id, 3, 'Nina')).error, 'brak zaproszenia');
});

test('gildie: lider odchodzi — władza przechodzi na najstarszego', async () => {
  const { store } = tmpStore();
  const g = (await store.create({ name: 'Testowi', tag: 'TST', uid: 1, uname: 'A' })).guild;
  await store.invite(g.id, 1, 2); await store.accept(g.id, 2, 'B');
  await store.invite(g.id, 1, 3); await store.accept(g.id, 3, 'C');
  await store.leave(1);
  const after = store.forUser(2);
  assert.equal(after.owner, '2');
  assert.equal(after.members.find(m => m.id === '2').role, 'leader');
  await store.kick(after.id, 2, 3);
  assert.equal(store.forUser(3), null);
  await store.leave(2);
  assert.equal(store.forUser(2), null);
});

test('partie: limit, zaproszenia i przekazanie lidera', () => {
  const parties = createParties(PARTY_MAX);
  assert.ok(parties.create(1, 'A').party);
  assert.ok(parties.create(1, 'A').error);
  for (let i = 2; i <= PARTY_MAX; i++) {
    assert.ok(parties.invite(1, i, 'A').ok);
    assert.ok(parties.accept(i, 'G' + i).party);
  }
  assert.ok(parties.invite(1, 99, 'A').error, 'partia pełna');
  assert.ok(parties.invite(2, 100, 'G2').error, 'tylko lider');
  parties.leave(1);
  assert.equal(parties.of(2).leader, '2');
  parties.leave(2); parties.leave(3); parties.leave(4);
  assert.equal(parties.of(5).leader, '5');
  parties.leave(5);
  assert.equal(parties.of(5), null);
});

test('partie: zaproszenie wygasa i można odrzucić', () => {
  const parties = createParties(3);
  parties.create(1, 'A');
  parties.invite(1, 2, 'A');
  assert.equal(parties.inviteFor(2).fromName, 'A');
  parties.decline(2);
  assert.equal(parties.inviteFor(2), null);
  assert.ok(parties.accept(2, 'B').error);
  assert.equal(GUILD_MAX, 20);
});
