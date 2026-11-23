// users / authors / reviewers tabloları için veritabanı işlemleri.
//
// VERİTABANI İLİŞKİSİ (sözlü anlatım için):
//   users, sisteme giriş yapan herkesi tutar ve rolü barındırır.
//   Rolü 'author' olan kullanıcı için authors tablosunda, 'reviewer' olan için
//   reviewers tablosunda 1-1 bir profil satırı bulunur (user_id UNIQUE + FOREIGN KEY).
//   Bildiriler ve hakem atamaları users'a değil, bu profil tablolarına bağlanır.
//
// Tüm sorgular "?" yer tutucuları kullanır: SQL Injection'a karşı parametreli sorgu.
const { pool, query } = require('../config/db');

// Kullanıcıya dönülecek sütunlar (password_hash ASLA dışarı verilmez).
const PUBLIC_FIELDS = `
  u.id, u.full_name AS fullName, u.email, u.role, u.institution,
  u.created_at AS createdAt, a.id AS authorId, r.id AS reviewerId`;

const PUBLIC_JOINS = `
  FROM users u
  LEFT JOIN authors   a ON a.user_id = u.id
  LEFT JOIN reviewers r ON r.user_id = u.id`;

async function findById(id) {
  const rows = await query(`SELECT ${PUBLIC_FIELDS} ${PUBLIC_JOINS} WHERE u.id = ?`, [id]);
  return rows[0] || null;
}

/** Giriş için: şifre hash'i de gerekir, bu yüzden SADECE auth servisi kullanır. */
async function findByEmailWithHash(email) {
  const rows = await query(
    'SELECT id, full_name AS fullName, email, role, password_hash AS passwordHash FROM users WHERE email = ?',
    [email]
  );
  return rows[0] || null;
}

/** Role göre profil satırını oluşturur (varsa dokunmaz: INSERT IGNORE + UNIQUE user_id). */
async function ensureProfile(conn, userId, role, institution) {
  if (role === 'author') {
    await conn.execute('INSERT IGNORE INTO authors (user_id, affiliation) VALUES (?, ?)', [
      userId,
      institution ?? null,
    ]);
  } else if (role === 'reviewer') {
    await conn.execute('INSERT IGNORE INTO reviewers (user_id) VALUES (?)', [userId]);
  }
}

/**
 * Kullanıcı + rol profilini TEK TRANSACTION içinde oluşturur.
 * Biri başarısız olursa ikisi de geri alınır (yarım kayıt kalmaz).
 */
async function create({ fullName, email, passwordHash, role, institution }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.execute(
      'INSERT INTO users (full_name, email, password_hash, role, institution) VALUES (?, ?, ?, ?, ?)',
      [fullName, email, passwordHash, role, institution ?? null]
    );
    await ensureProfile(conn, result.insertId, role, institution);
    await conn.commit();
    return result.insertId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Kullanıcıları filtreli ve sayfalı listeler.
 * LIMIT/OFFSET değerleri, doğrulayıcıda tam sayıya çevrilmiş olduğu için
 * doğrudan SQL'e yazılabilir (mysql2 prepared statement'ta LIMIT ? bazı sürümlerde hata verir).
 */
async function list({ role, search, limit, offset }) {
  const where = [];
  const params = [];
  if (role) {
    where.push('u.role = ?');
    params.push(role);
  }
  if (search) {
    where.push('(u.full_name LIKE ? OR u.email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rows = await query(
    `SELECT ${PUBLIC_FIELDS} ${PUBLIC_JOINS} ${whereSql}
     ORDER BY u.created_at DESC, u.id DESC LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
    params
  );
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM users u ${whereSql}`, params);
  return { rows, total };
}

/** Profil alanlarını günceller (sadece verilen alanlar). */
async function updateProfile(id, { fullName, institution }) {
  const sets = [];
  const params = [];
  if (fullName !== undefined) {
    sets.push('full_name = ?');
    params.push(fullName);
  }
  if (institution !== undefined) {
    sets.push('institution = ?');
    params.push(institution);
  }
  if (!sets.length) return;
  params.push(id);
  await query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);
}

async function updatePassword(id, passwordHash) {
  await query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, id]);
}

async function getPasswordHash(id) {
  const rows = await query('SELECT password_hash AS passwordHash FROM users WHERE id = ?', [id]);
  return rows[0] ? rows[0].passwordHash : null;
}

/** Rol değişimi: users.role güncellenir ve yeni role ait profil satırı oluşturulur. */
async function updateRole(id, role) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('UPDATE users SET role = ? WHERE id = ?', [role, id]);
    const [rows] = await conn.execute('SELECT institution FROM users WHERE id = ?', [id]);
    await ensureProfile(conn, id, role, rows[0] ? rows[0].institution : null);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function remove(id) {
  const result = await query('DELETE FROM users WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

module.exports = {
  findById,
  findByEmailWithHash,
  create,
  list,
  updateProfile,
  updatePassword,
  getPasswordHash,
  updateRole,
  remove,
};
