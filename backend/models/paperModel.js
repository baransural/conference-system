// papers, paper_authors ve ilgili okuma sorguları.
//
// VERİTABANI İLİŞKİSİ (sözlü anlatım için):
//   papers.conference_id   -> conferences.id   (bir konferansa çok bildiri)
//   papers.owner_author_id -> authors.id       (bildiriyi yükleyen yazar)
//   paper_authors          : papers <-> authors çoka-çok ara tablosu (çok yazarlı bildiri)
//   review_assignments     : papers <-> reviewers çoka-çok ara tablosu (hakem ataması)
//
// Arama / filtre / sayfalama BACKEND'de, tek bir dinamik WHERE ile yapılır.
// Kullanıcıdan gelen değerler HİÇBİR ZAMAN SQL metnine eklenmez; hep "?" ile bağlanır.
const { pool, query } = require('../config/db');

const STATUSES = [
  'Taslak', 'Gönderildi', 'Hakem Bekliyor', 'Değerlendiriliyor',
  'Düzeltme İstendi', 'Kabul Edildi', 'Reddedildi',
];

// Listede ve detayda kullanılan sütunlar. authorNames: yazar adları sıralı, virgülle birleşik.
const SELECT = `
  SELECT p.id, p.title, p.abstract, p.keywords, p.status,
         p.conference_id AS conferenceId, c.name AS conferenceName,
         p.owner_author_id AS ownerAuthorId,
         p.original_filename AS originalFilename,
         (p.file_path IS NOT NULL) AS hasFile,
         p.submitted_at AS submittedAt, p.created_at AS createdAt, p.updated_at AS updatedAt,
         (SELECT GROUP_CONCAT(u.full_name ORDER BY pa.author_order SEPARATOR ', ')
            FROM paper_authors pa
            JOIN authors a ON a.id = pa.author_id
            JOIN users u ON u.id = a.user_id
           WHERE pa.paper_id = p.id) AS authorNames
    FROM papers p
    JOIN conferences c ON c.id = p.conference_id`;

/**
 * Rol bazlı görünürlük: kullanıcı yalnızca görmeye hakkı olan bildirileri listeler.
 *   admin    -> hepsi
 *   author   -> yazarları arasında kendisi olanlar
 *   reviewer -> kendisine atanmış olanlar
 */
function scopeCondition(user) {
  if (user.role === 'admin') return { sql: '1 = 1', params: [] };
  if (user.role === 'author') {
    return {
      sql: 'EXISTS (SELECT 1 FROM paper_authors x WHERE x.paper_id = p.id AND x.author_id = ?)',
      params: [user.authorId || 0],
    };
  }
  return {
    sql: 'EXISTS (SELECT 1 FROM review_assignments ra WHERE ra.paper_id = p.id AND ra.reviewer_id = ?)',
    params: [user.reviewerId || 0],
  };
}

/** Filtreli, aranabilir, sayfalı liste. */
async function list(user, f) {
  const scope = scopeCondition(user);
  const where = [scope.sql];
  const params = [...scope.params];

  if (f.search) {
    where.push('p.title LIKE ?');
    params.push(`%${f.search}%`);
  }
  if (f.author) {
    where.push(`EXISTS (SELECT 1 FROM paper_authors sa
                          JOIN authors a2 ON a2.id = sa.author_id
                          JOIN users u2 ON u2.id = a2.user_id
                         WHERE sa.paper_id = p.id AND u2.full_name LIKE ?)`);
    params.push(`%${f.author}%`);
  }
  if (f.conferenceId) {
    where.push('p.conference_id = ?');
    params.push(f.conferenceId);
  }
  if (f.status) {
    where.push('p.status = ?');
    params.push(f.status);
  }
  // Tarih filtresi: gönderim tarihi (taslakta henüz yoksa oluşturulma tarihi) üzerinden.
  if (f.dateFrom) {
    where.push('DATE(COALESCE(p.submitted_at, p.created_at)) >= ?');
    params.push(f.dateFrom);
  }
  if (f.dateTo) {
    where.push('DATE(COALESCE(p.submitted_at, p.created_at)) <= ?');
    params.push(f.dateTo);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  // limit/offset doğrulayıcıda tam sayıya çevrildiği için doğrudan yazılması güvenlidir.
  const rows = await query(
    `${SELECT} ${whereSql} ORDER BY p.created_at DESC, p.id DESC
     LIMIT ${Number(f.limit)} OFFSET ${Number(f.offset)}`,
    params
  );
  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM papers p ${whereSql}`,
    params
  );
  return { rows: rows.map(normalize), total };
}

function normalize(row) {
  return { ...row, hasFile: Boolean(row.hasFile) };
}

async function findById(id) {
  const rows = await query(`${SELECT} WHERE p.id = ?`, [id]);
  return rows[0] ? normalize(rows[0]) : null;
}

/** Dosyanın sunucudaki adı (dışarıya verilen paper nesnesinde yer almaz). */
async function getStoredFile(id) {
  const rows = await query('SELECT file_path AS filePath, original_filename AS originalFilename FROM papers WHERE id = ?', [id]);
  return rows[0] || null;
}

async function getAuthors(paperId) {
  return query(
    `SELECT a.id AS authorId, u.full_name AS fullName, u.email, a.affiliation,
            pa.author_order AS authorOrder, pa.is_corresponding AS isCorresponding
       FROM paper_authors pa
       JOIN authors a ON a.id = pa.author_id
       JOIN users u ON u.id = a.user_id
      WHERE pa.paper_id = ?
      ORDER BY pa.author_order`,
    [paperId]
  );
}

async function isAuthorOf(paperId, authorId) {
  const rows = await query('SELECT 1 FROM paper_authors WHERE paper_id = ? AND author_id = ?', [paperId, authorId || 0]);
  return rows.length > 0;
}

async function isAssignedTo(paperId, reviewerId) {
  const rows = await query('SELECT 1 FROM review_assignments WHERE paper_id = ? AND reviewer_id = ?', [paperId, reviewerId || 0]);
  return rows.length > 0;
}

/** E-posta listesinden yazar profillerini bulur: { email -> authorId }. */
async function findAuthorsByEmails(emails) {
  if (!emails.length) return new Map();
  const marks = emails.map(() => '?').join(', ');
  const rows = await query(
    `SELECT a.id AS authorId, u.email FROM authors a JOIN users u ON u.id = a.user_id WHERE u.email IN (${marks})`,
    emails
  );
  return new Map(rows.map((r) => [r.email, r.authorId]));
}

/** paper_authors satırlarını yeniden yazar: 1. sıra = sorumlu yazar (yükleyen). */
async function writeAuthors(conn, paperId, ownerAuthorId, coAuthorIds) {
  await conn.execute('DELETE FROM paper_authors WHERE paper_id = ?', [paperId]);
  await conn.execute(
    'INSERT INTO paper_authors (paper_id, author_id, author_order, is_corresponding) VALUES (?, ?, 1, 1)',
    [paperId, ownerAuthorId]
  );
  let order = 2;
  for (const authorId of coAuthorIds) {
    await conn.execute(
      'INSERT INTO paper_authors (paper_id, author_id, author_order, is_corresponding) VALUES (?, ?, ?, 0)',
      [paperId, authorId, order++]
    );
  }
}

/** Bildiri + yazar satırları TEK TRANSACTION'da eklenir (biri başarısızsa hiçbiri kaydolmaz). */
async function create(p) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.execute(
      `INSERT INTO papers (title, abstract, keywords, conference_id, owner_author_id,
                           file_path, original_filename, status, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ${p.submit ? 'NOW()' : 'NULL'})`,
      [p.title, p.abstract, p.keywords, p.conferenceId, p.ownerAuthorId,
       p.filePath, p.originalFilename, p.submit ? 'Gönderildi' : 'Taslak']
    );
    await writeAuthors(conn, result.insertId, p.ownerAuthorId, p.coAuthorIds);
    await conn.commit();
    return result.insertId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** Düzenleme: yalnızca değişen alanlar güncellenir. */
async function update(id, p) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const sets = [];
    const params = [];
    const map = {
      title: 'title', abstract: 'abstract', keywords: 'keywords',
      conferenceId: 'conference_id', filePath: 'file_path', originalFilename: 'original_filename',
    };
    for (const [key, col] of Object.entries(map)) {
      if (p[key] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(p[key]);
      }
    }
    if (p.status) {
      sets.push('status = ?');
      params.push(p.status);
    }
    if (p.setSubmittedNow) sets.push('submitted_at = NOW()');
    if (sets.length) {
      await conn.execute(`UPDATE papers SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    }
    if (p.coAuthorIds && p.ownerAuthorId) {
      await writeAuthors(conn, id, p.ownerAuthorId, p.coAuthorIds);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function setStatus(id, status) {
  await query('UPDATE papers SET status = ? WHERE id = ?', [status, id]);
}

async function remove(id) {
  const result = await query('DELETE FROM papers WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

/** Bildirinin değerlendirmeleri. includeReviewer: hakem adını da getirir (sadece admin). */
async function getReviews(paperId, { reviewerId, includeReviewer } = {}) {
  const where = ['r.paper_id = ?'];
  const params = [paperId];
  if (reviewerId) {
    where.push('r.reviewer_id = ?');
    params.push(reviewerId);
  }
  return query(
    `SELECT r.id, r.originality, r.contribution, r.methodology, r.writing, r.overall,
            r.comment, r.suggestions, r.decision, r.created_at AS createdAt
            ${includeReviewer ? ', r.reviewer_id AS reviewerId, u.full_name AS reviewerName' : ''}
       FROM reviews r
       JOIN reviewers rv ON rv.id = r.reviewer_id
       JOIN users u ON u.id = rv.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY r.created_at`,
    params
  );
}

module.exports = {
  STATUSES, list, findById, getStoredFile, getAuthors, isAuthorOf, isAssignedTo,
  findAuthorsByEmails, create, update, setStatus, remove, getReviews,
};
