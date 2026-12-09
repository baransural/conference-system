// Dashboard istatistikleri (role göre farklı). Bu sorgular pahalı olduğu için
// controller'da Redis ile önbelleğe alınır (Cache-Aside).
const { query } = require('../config/db');

/** [{status, count}] satırlarını { 'Taslak': 2, ... } nesnesine çevirir. */
function toMap(rows) {
  return Object.fromEntries(rows.map((r) => [r.key, Number(r.count)]));
}

async function adminStats() {
  const [[users], papersByStatus, [conf], [rev], [pending]] = await Promise.all([
    query(`SELECT COUNT(*) AS total,
                  SUM(role = 'author') AS authors, SUM(role = 'reviewer') AS reviewers,
                  SUM(role = 'admin') AS admins FROM users`).then((r) => [r]),
    query('SELECT status AS `key`, COUNT(*) AS count FROM papers GROUP BY status'),
    query('SELECT COUNT(*) AS total, SUM(is_active = 1) AS active FROM conferences'),
    query('SELECT COUNT(*) AS total FROM reviews'),
    query("SELECT COUNT(*) AS total FROM review_assignments WHERE status = 'Bekliyor'"),
  ]);
  const byStatus = toMap(papersByStatus);
  return {
    role: 'admin',
    users: { total: Number(users[0].total), authors: Number(users[0].authors), reviewers: Number(users[0].reviewers), admins: Number(users[0].admins) },
    papers: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus },
    conferences: { total: Number(conf.total), active: Number(conf.active || 0) },
    reviews: { total: Number(rev.total), pendingAssignments: Number(pending.total) },
  };
}

async function authorStats(authorId) {
  const rows = await query(
    `SELECT p.status AS \`key\`, COUNT(*) AS count FROM papers p
      JOIN paper_authors pa ON pa.paper_id = p.id WHERE pa.author_id = ? GROUP BY p.status`,
    [authorId || 0]
  );
  const byStatus = toMap(rows);
  return { role: 'author', papers: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus } };
}

async function reviewerStats(reviewerId) {
  const rows = await query(
    'SELECT status AS `key`, COUNT(*) AS count FROM review_assignments WHERE reviewer_id = ? GROUP BY status',
    [reviewerId || 0]
  );
  const m = toMap(rows);
  return {
    role: 'reviewer',
    assignments: { total: (m['Bekliyor'] || 0) + (m['Tamamlandı'] || 0), pending: m['Bekliyor'] || 0, completed: m['Tamamlandı'] || 0 },
  };
}

module.exports = { adminStats, authorStats, reviewerStats };
