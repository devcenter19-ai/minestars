import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const fresh = () => ({ guilds: [] });

export function createGuildStore(file) {
  let cache = null;
  let chain = Promise.resolve();
  const load = () => {
    if (!cache) {
      try { cache = { ...fresh(), ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { cache = fresh(); }
      if (!Array.isArray(cache.guilds)) cache.guilds = [];
    }
    return cache;
  };
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cache));
    fs.renameSync(tmp, file);
  };
  const lock = async fn => {
    const prev = chain;
    let release;
    chain = new Promise(r => { release = r; });
    await prev;
    try { return fn(); } finally { release(); }
  };
  const forUser = uid => load().guilds.find(g => g.members.some(m => String(m.id) === String(uid))) || null;
  const pub = g => g ? { id: g.id, name: g.name, tag: g.tag, owner: String(g.owner), members: g.members.map(m => ({ id: String(m.id), name: m.name, role: m.role, joined: m.joined })), created: g.created } : null;

  return {
    forUser,
    pub,
    invitesFor(uid) {
      return load().guilds.filter(g => (g.invites || []).includes(String(uid))).map(g => ({ id: g.id, name: g.name, tag: g.tag }));
    },
    async create({ name, tag, uid, uname }) {
      return lock(() => {
        const D = load();
        if (forUser(uid)) return { error: 'Jesteś już w gildii.' };
        if (D.guilds.length >= 200) return { error: 'Limit gildii na serwerze.' };
        if (D.guilds.some(g => g.tag === tag)) return { error: 'Ten tag jest już zajęty.' };
        if (D.guilds.some(g => g.name.toLowerCase() === name.toLowerCase())) return { error: 'Ta nazwa jest już zajęta.' };
        const g = { id: 'g_' + crypto.randomBytes(4).toString('hex'), name, tag, owner: String(uid), created: Date.now(), members: [{ id: String(uid), name: uname, joined: Date.now(), role: 'leader' }], invites: [] };
        D.guilds.push(g); save();
        return { guild: pub(g) };
      });
    },
    async invite(gid, uid, target) {
      return lock(() => {
        const D = load();
        const g = D.guilds.find(x => x.id === gid);
        if (!g) return { error: 'Nie ma takiej gildii.' };
        if (!g.members.some(m => String(m.id) === String(uid))) return { error: 'Nie jesteś w tej gildii.' };
        if (g.members.length >= 20) return { error: 'Gildia jest pełna (20).' };
        if (forUser(target)) return { error: 'Ten gracz ma już gildię.' };
        g.invites = g.invites || [];
        if (g.invites.length >= 20) return { error: 'Za dużo oczekujących zaproszeń.' };
        if (!g.invites.includes(String(target))) g.invites.push(String(target));
        save();
        return { ok: true };
      });
    },
    async accept(gid, uid, uname) {
      return lock(() => {
        const D = load();
        const g = D.guilds.find(x => x.id === gid);
        if (!g) return { error: 'Nie ma takiej gildii.' };
        if (!(g.invites || []).includes(String(uid))) return { error: 'Brak zaproszenia do tej gildii.' };
        if (forUser(uid)) return { error: 'Jesteś już w gildii.' };
        if (g.members.length >= 20) return { error: 'Gildia jest pełna.' };
        g.invites = g.invites.filter(x => x !== String(uid));
        g.members.push({ id: String(uid), name: uname, joined: Date.now(), role: 'member' });
        for (const o of D.guilds) if (o.invites) o.invites = o.invites.filter(x => x !== String(uid));
        save();
        return { guild: pub(g) };
      });
    },
    async decline(gid, uid) {
      return lock(() => {
        const g = load().guilds.find(x => x.id === gid);
        if (!g) return { error: 'Nie ma takiej gildii.' };
        g.invites = (g.invites || []).filter(x => x !== String(uid));
        save();
        return { ok: true };
      });
    },
    async leave(uid) {
      return lock(() => {
        const D = load();
        const g = forUser(uid);
        if (!g) return { error: 'Nie jesteś w gildii.' };
        g.members = g.members.filter(m => String(m.id) !== String(uid));
        if (!g.members.length) D.guilds = D.guilds.filter(x => x.id !== g.id);
        else if (String(g.owner) === String(uid)) { g.owner = g.members[0].id; g.members[0].role = 'leader'; }
        save();
        return { ok: true };
      });
    },
    async kick(gid, uid, target) {
      return lock(() => {
        const g = load().guilds.find(x => x.id === gid);
        if (!g) return { error: 'Nie ma takiej gildii.' };
        if (String(g.owner) !== String(uid)) return { error: 'Tylko lider może wyrzucać.' };
        if (String(target) === String(uid)) return { error: 'Nie możesz wyrzucić siebie.' };
        g.members = g.members.filter(m => String(m.id) !== String(target));
        save();
        return { ok: true };
      });
    },
  };
}

const dir = path.dirname(fileURLToPath(import.meta.url));
export const guildStore = createGuildStore(path.join(dir, '..', 'guilds', 'guilds.json'));
