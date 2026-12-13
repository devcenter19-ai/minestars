// Użycie (z dowolnego katalogu): node scripts/add-cape-codes.js home codes.txt
// Jeden kod peleryny na linię. Kody są szyfrowane i trafiają do MySQL.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// Znajdź katalog backend (ten z .env), niezależnie od tego, czy skrypt leży w backend/ czy backend/scripts/.
const backend = [here, path.join(here, '..'), path.join(here, '..', '..')].find(d => fs.existsSync(path.join(d, '.env')));
if (!backend) { console.log('Nie znalazłem backend/.env — uruchom skrypt w katalogu projektu.'); process.exit(1); }
const src = path.join(backend, 'src');
const { pool } = await import(pathToFileURL(path.join(src, 'db.js')).href);
const { encCode } = await import(pathToFileURL(path.join(src, 'vault.js')).href);

const [, , capeKey, fileArg] = process.argv;
if (!capeKey || !fileArg) { console.log('Użycie: node scripts/add-cape-codes.js <klucz_peleryny> <plik_z_kodami>'); process.exit(1); }

const file = path.resolve(fileArg);
if (!fs.existsSync(file)) { console.log('Nie ma pliku z kodami: ' + file); process.exit(1); }
if (!process.env.CODE_SECRET || process.env.CODE_SECRET.length < 32) { console.log('Brak CODE_SECRET (min. 32 znaki) w backend/.env.'); process.exit(1); }

const codes = fs.readFileSync(file, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
if (!codes.length) { console.log('Plik jest pusty.'); process.exit(1); }

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS cape_codes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    cape_key VARCHAR(32) NOT NULL,
    code_enc TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_cape_key (cape_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  for (const c of codes) await pool.execute('INSERT INTO cape_codes(cape_key,code_enc) VALUES(?,?)', [capeKey, encCode(c)]);
  const [rows] = await pool.execute('SELECT COUNT(*) AS n FROM cape_codes WHERE cape_key=?', [capeKey]);
  console.log('Dodano zaszyfrowanych kodów:', codes.length, '| Razem w bazie dla "' + capeKey + '":', Number(rows[0].n));
} catch (e) {
  console.log('Błąd bazy:', e.code || '', e.message);
  if (e.code === 'ER_ACCESS_DENIED_ERROR') console.log('Sprawdź DB_USER / DB_PASSWORD w backend/.env.');
  if (e.code === 'ER_BAD_DB_ERROR') console.log('Baza z DB_NAME nie istnieje.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
