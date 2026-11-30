// conferences tablosu için veritabanı işlemleri (hepsi parametreli sorgu).
const { query } = require('../config/db');

const FIELDS = `
  id, name, description, location,
  DATE_FORMAT(start_date, '%Y-%m-%d') AS startDate,
  DATE_FORMAT(end_date, '%Y-%m-%d') AS endDate,
  DATE_FORMAT(submission_deadline, '%Y-%m-%d') AS submissionDeadline,
  is_active AS isActive, created_at AS createdAt`;

async function list({ onlyActive = false } = {}) {
  const where = onlyActive ? 'WHERE is_active = 1' : '';
  return query(`SELECT ${FIELDS} FROM conferences ${where} ORDER BY start_date ASC, id ASC`);
}

async function findById(id) {
  const rows = await query(`SELECT ${FIELDS} FROM conferences WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function create(c) {
  const result = await query(
    `INSERT INTO conferences (name, description, location, start_date, end_date, submission_deadline, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [c.name, c.description, c.location, c.startDate, c.endDate, c.submissionDeadline, c.isActive ? 1 : 0]
  );
  return result.insertId;
}

async function update(id, c) {
  await query(
    `UPDATE conferences SET name = ?, description = ?, location = ?, start_date = ?,
            end_date = ?, submission_deadline = ?, is_active = ? WHERE id = ?`,
    [c.name, c.description, c.location, c.startDate, c.endDate, c.submissionDeadline, c.isActive ? 1 : 0, id]
  );
}

async function remove(id) {
  const result = await query('DELETE FROM conferences WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

module.exports = { list, findById, create, update, remove };
