import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';

const app = express();
const port = Number(process.env.PORT || 3000);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET musi mieć co najmniej 32 znaki.');
}
app.use(helmet());
app.use(cors({ origin: (process.env.WEB_ORIGIN || 'http://localhost:5173').split(',').map(x => x.trim()), credentials: false }));
app.use(express.json({ limit: '32kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));
app.use('/api/link', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));

const signToken = user => jwt.sign({ sub: String(user.id), email: user.email }, process.env.JWT_SECRET, { expiresIn: '7d' });
function auth(req, res, next) {
  const value = req.headers.authorization || '';
  const token = value.startsWith('Bearer ') ? value.slice(7) : '';
  try { req.user = jwt.verify(token, process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Sesja wygasła. Zaloguj się ponownie.' }); }
}
const publicUser = row => ({ id: row.id, email: row.email, minecraftUsername: row.minecraft_username, mcoins: row.mcoins, level: row.level, experience: row.experience, health: row.health, hunger: row.hunger, energy: row.energy });

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'minestars-api' }));

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 190) return res.status(400).json({ error: 'Podaj poprawny adres e-mail.' });
    if (password.length < 8 || password.length > 72) return res.status(400).json({ error: 'Hasło musi mieć od 8 do 72 znaków.' });
    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute('INSERT INTO users (email, password_hash) VALUES (?, ?)', [email, hash]);
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [result.insertId]);
    res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
  } catch (e) { if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Konto z tym adresem e-mail już istnieje.' }); next(e); }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) return res.status(401).json({ error: 'Nieprawidłowy e-mail lub hasło.' });
    res.json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
  } catch (e) { next(e); }
});

app.get('/api/me', auth, async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.sub]);
    if (!rows.length) return res.status(404).json({ error: 'Nie znaleziono konta.' });
    res.json({ user: publicUser(rows[0]) });
  } catch (e) { next(e); }
});

// Atomowe wykorzystanie kodu: blokada rekordu, kontrola wieku i przypisanie nicku w jednej transakcji.
app.post('/api/link/minecraft', auth, async (req, res, next) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,32}$/.test(code)) return res.status(400).json({ error: 'Wpisz poprawny kod z serwera.' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [codes] = await conn.execute('SELECT username, code, created_at FROM zajmij WHERE code = ? FOR UPDATE', [code]);
    if (!codes.length) { await conn.rollback(); return res.status(404).json({ error: 'Kod nie istnieje, został wykorzystany lub wygasł.' }); }
    const record = codes[0];
    const [age] = await conn.execute('SELECT (created_at >= (NOW() - INTERVAL 15 MINUTE)) AS valid FROM zajmij WHERE code = ?', [code]);
    if (!age[0]?.valid) {
      await conn.execute('DELETE FROM zajmij WHERE code = ?', [code]);
      await conn.commit();
      return res.status(410).json({ error: 'Kod wygasł. Wygeneruj nowy na serwerze.' });
    }
    const [already] = await conn.execute('SELECT id FROM users WHERE minecraft_username = ? AND id <> ? FOR UPDATE', [record.username, req.user.sub]);
    if (already.length) { await conn.rollback(); return res.status(409).json({ error: 'Ten nick Minecraft jest już przypisany do innego konta.' }); }
    await conn.execute('UPDATE users SET minecraft_username = ? WHERE id = ?', [record.username, req.user.sub]);
    await conn.execute('DELETE FROM zajmij WHERE code = ?', [code]);
    await conn.commit();
    res.json({ success: true, minecraftUsername: record.username, message: `Połączono konto Minecraft: ${record.username}` });
  } catch (e) { await conn.rollback(); if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ten nick jest już przypisany.' }); next(e); }
  finally { conn.release(); }
});

app.get('/api/game/overview', auth, async (req, res, next) => {
  try {
    const [users] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.sub]);
    if (!users.length) return res.status(404).json({ error: 'Nie znaleziono konta.' });
    const [items] = await pool.execute('SELECT item_key AS itemKey, item_name AS itemName, rarity, quantity FROM inventory WHERE user_id = ? ORDER BY id DESC LIMIT 20', [req.user.sub]);
    res.json({ user: publicUser(users[0]), inventory: items,
      quests: [
        { id: 'daily-login', title: 'Powrót do MineStars', description: 'Odwiedź swoją postać', reward: 15, progress: 1, total: 1, done: true },
        { id: 'link-account', title: 'Połącz konto Minecraft', description: 'Przypisz swój nick do profilu', reward: 50, progress: users[0].minecraft_username ? 1 : 0, total: 1, done: Boolean(users[0].minecraft_username) },
        { id: 'first-battle', title: 'Pierwszy pojedynek', description: 'Weź udział w walce PvP', reward: 25, progress: 0, total: 1, done: false }
      ]
    });
  } catch (e) { next(e); }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Wystąpił błąd serwera.' });
});

app.listen(port, () => console.log(`MineStars API działa na porcie ${port}`));
