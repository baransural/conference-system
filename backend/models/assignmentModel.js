// review_assignments: bildiri <-> hakem çoka-çok ilişkisi (admin atar).
//   UNIQUE(paper_id, reviewer_id)  -> aynı hakem aynı bildiriye iki kez atanamaz
//   Bir bildiriye çok hakem, bir hakeme çok bildiri atanabilir.
const { pool, query } = require('../config/db');

const SELECT = `
  SELECT ra.id, ra.paper_id AS paperId, p.title AS paperTitle, p.status AS paperStatus,
         ra.reviewer_id AS reviewerId, u.full_name AS reviewerName, u.email AS reviewerEmail,
         ra.status, ra.assigned_at AS assignedAt,
         rv.id AS reviewId
    FROM review_assignments ra
    JOIN papers p    ON p.id = ra.paper_id
    JOIN reviewers r ON r.id = ra.reviewer_id
    JOIN users u     ON u.id = r.user_id
    LEFT JOIN reviews rv ON rv.assignment_id = ra.id`;

async function list({ paperId, reviewerId, status, limit, offset }) {
  const where = [];
  const params = [];
  if (paperId) { where.push('ra.paper_id = ?'); params.push(paperId); }
  if (reviewerId) { where.push('ra.reviewer_id = ?'); params.push(reviewerId); }
  if (status) { where.push('ra.status = ?'); params.push(status); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `${SELECT} ${whereSql} ORDER BY ra.assigned_at DESC, ra.id DESC
     LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
    params
  );
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM review_assignments ra ${whereSql}`, params);
  return { rows, total };
}

async function findById(id) {
  const rows = await query(`${SELECT} WHERE ra.id = ?`, [id]);
  return rows[0] || null;
}

/** Atanabilir (rolü gerçekten 'reviewer' olan) hakem mi? */
async function reviewerExists(reviewerId) {
  const rows = await query(
    `SELECT r.id FROM reviewers r JOIN users u ON u.id = r.user_id WHERE r.id = ? AND u.role = 'reviewer'`,
    [reviewerId]
  );
  return rows.length > 0;
}

/** Çıkar çatışması: hakem aynı zamanda bildirinin yazarı mı? */
async function isReviewerAuthorOfPaper(paperId, reviewerId) {
  const rows = await query(
    `SELECT 1 FROM paper_authors pa
       JOIN authors a   ON a.id = pa.author_id
       JOIN reviewers r ON r.user_id = a.user_id
      WHERE pa.paper_id = ? AND r.id = ?`,
    [paperId, reviewerId]
  );
  return rows.length > 0;
}

/** Atamayı ekler; bildiri "Gönderildi" ise durumunu "Hakem Bekliyor"a çeker (tek transaction). */
async function create({ paperId, reviewerId, assignedBy }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.execute(
      'INSERT INTO review_assignments (paper_id, reviewer_id, assigned_by) VALUES (?, ?, ?)',
      [paperId, reviewerId, assignedBy]
    );
    await conn.execute(
      "UPDATE papers SET status = 'Hakem Bekliyor' WHERE id = ? AND status = 'Gönderildi'",
      [paperId]
    );
    await conn.commit();
    return result.insertId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** Atamayı siler; bildirinin başka ataması kalmadıysa durumunu "Gönderildi"ye geri alır. */
async function remove(id, paperId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('DELETE FROM review_assignments WHERE id = ?', [id]);
    const [[{ remaining }]] = await conn.execute(
      'SELECT COUNT(*) AS remaining FROM review_assignments WHERE paper_id = ?',
      [paperId]
    );
    if (remaining === 0) {
      await conn.execute(
        "UPDATE papers SET status = 'Gönderildi' WHERE id = ? AND status = 'Hakem Bekliyor'",
        [paperId]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { list, findById, reviewerExists, isReviewerAuthorOfPaper, create, remove };
