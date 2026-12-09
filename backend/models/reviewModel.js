// reviews: hakemin yaptığı değerlendirme. Her atama için TEK kayıt (UNIQUE assignment_id).
// Her değerlendirme hem bildiriyle (paper_id) hem hakemle (reviewer_id) ilişkilidir.
const { pool, query } = require('../config/db');

const SELECT = `
  SELECT r.id, r.assignment_id AS assignmentId, r.paper_id AS paperId, p.title AS paperTitle,
         p.status AS paperStatus, r.reviewer_id AS reviewerId, u.full_name AS reviewerName,
         r.originality, r.contribution, r.methodology, r.writing, r.overall,
         r.comment, r.suggestions, r.decision,
         r.created_at AS createdAt, r.updated_at AS updatedAt
    FROM reviews r
    JOIN papers p    ON p.id = r.paper_id
    JOIN reviewers rv ON rv.id = r.reviewer_id
    JOIN users u     ON u.id = rv.user_id`;

async function list({ reviewerId, paperId, limit, offset }) {
  const where = [];
  const params = [];
  if (reviewerId) { where.push('r.reviewer_id = ?'); params.push(reviewerId); }
  if (paperId) { where.push('r.paper_id = ?'); params.push(paperId); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `${SELECT} ${whereSql} ORDER BY r.created_at DESC, r.id DESC
     LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
    params
  );
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM reviews r ${whereSql}`, params);
  return { rows, total };
}

async function findById(id) {
  const rows = await query(`${SELECT} WHERE r.id = ?`, [id]);
  return rows[0] || null;
}

/**
 * Değerlendirmeyi kaydeder. TEK TRANSACTION içinde:
 *   1) reviews'e satır eklenir
 *   2) atamanın durumu "Tamamlandı" olur
 *   3) bildiri "Hakem Bekliyor" ise "Değerlendiriliyor"a geçer
 */
async function create(r) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.execute(
      `INSERT INTO reviews (assignment_id, paper_id, reviewer_id, originality, contribution,
                            methodology, writing, overall, comment, suggestions, decision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.assignmentId, r.paperId, r.reviewerId, r.originality, r.contribution,
       r.methodology, r.writing, r.overall, r.comment, r.suggestions, r.decision]
    );
    await conn.execute("UPDATE review_assignments SET status = 'Tamamlandı' WHERE id = ?", [r.assignmentId]);
    await conn.execute(
      "UPDATE papers SET status = 'Değerlendiriliyor' WHERE id = ? AND status = 'Hakem Bekliyor'",
      [r.paperId]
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

async function update(id, r) {
  await query(
    `UPDATE reviews SET originality = ?, contribution = ?, methodology = ?, writing = ?,
            overall = ?, comment = ?, suggestions = ?, decision = ? WHERE id = ?`,
    [r.originality, r.contribution, r.methodology, r.writing, r.overall,
     r.comment, r.suggestions, r.decision, id]
  );
}

module.exports = { list, findById, create, update };
