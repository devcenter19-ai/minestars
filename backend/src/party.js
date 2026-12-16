// Partie są efemeryczne (pamięć): znikają po restarcie serwera, tak jak zaproszenia.
export function createParties(limit = 5) {
  const parties = new Map();   // id -> {id, leader, members:[{id,name,joined}], created}
  const byUser = new Map();    // uid -> partyId
  const invites = new Map();   // uid -> {id, fromName, from, created}
  let seq = 0;

  const of = uid => { const id = byUser.get(String(uid)); return id ? parties.get(id) : null; };
  const view = p => p ? { id: p.id, leader: String(p.leader), members: p.members.map(m => ({ id: String(m.id), name: m.name, joined: m.joined })) } : null;
  const dropInvites = pid => { for (const [uid, inv] of invites) if (inv.id === pid) invites.delete(uid); };

  return {
    of,
    view,
    membersOf(uid) { const p = of(uid); return p ? p.members.map(m => String(m.id)) : []; },
    inviteFor(uid) {
      const i = invites.get(String(uid));
      if (!i) return null;
      if (Date.now() - i.created > 60000) { invites.delete(String(uid)); return null; }
      return { id: i.id, fromName: i.fromName };
    },
    create(uid, name) {
      uid = String(uid);
      if (byUser.has(uid)) return { error: 'Jesteś już w partii.' };
      const id = 'p_' + (++seq) + '_' + Date.now().toString(36);
      const p = { id, leader: uid, created: Date.now(), members: [{ id: uid, name: String(name || 'Wędrowiec'), joined: Date.now() }] };
      parties.set(id, p); byUser.set(uid, id);
      return { party: view(p) };
    },
    invite(uid, target, fromName) {
      uid = String(uid); target = String(target);
      const p = of(uid);
      if (!p) return { error: 'Nie masz partii.' };
      if (String(p.leader) !== uid) return { error: 'Tylko lider zaprasza.' };
      if (byUser.has(target)) return { error: 'Ten gracz jest już w partii.' };
      if (p.members.length >= limit) return { error: 'Partia jest pełna (' + limit + ').' };
      if (p.members.some(m => m.id === target)) return { error: 'Już jest w partii.' };
      invites.set(target, { id: p.id, fromName: String(fromName || 'Lider'), from: uid, created: Date.now() });
      return { ok: true };
    },
    accept(uid, name) {
      uid = String(uid);
      const i = invites.get(uid);
      if (!i) return { error: 'Brak zaproszenia.' };
      const p = parties.get(i.id);
      invites.delete(uid);
      if (!p) return { error: 'Partia już nie istnieje.' };
      if (byUser.has(uid)) return { error: 'Jesteś już w partii.' };
      if (p.members.length >= limit) return { error: 'Partia pełna.' };
      p.members.push({ id: uid, name: String(name || 'Wędrowiec'), joined: Date.now() });
      byUser.set(uid, p.id);
      return { party: view(p) };
    },
    decline(uid) { invites.delete(String(uid)); return { ok: true }; },
    leave(uid) {
      uid = String(uid);
      const id = byUser.get(uid);
      if (!id) return { error: 'Nie masz partii.' };
      const p = parties.get(id);
      p.members = p.members.filter(m => m.id !== uid);
      byUser.delete(uid);
      if (!p.members.length) { parties.delete(id); dropInvites(id); return { ok: true, disbanded: true }; }
      if (String(p.leader) === uid) p.leader = p.members[0].id;
      return { ok: true };
    },
    kick(uid, target) {
      const p = of(uid);
      if (!p) return { error: 'Nie masz partii.' };
      if (String(p.leader) !== String(uid)) return { error: 'Tylko lider wyrzuca.' };
      if (String(uid) === String(target)) return { error: 'Użyj „opuść partię”.' };
      p.members = p.members.filter(m => String(m.id) !== String(target));
      byUser.delete(String(target));
      return { ok: true };
    },
    count() { return parties.size; },
  };
}

export const parties = createParties(5);
