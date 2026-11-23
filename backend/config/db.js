// MySQL bağlantı havuzu (connection pool).
// Havuz kullanmak, her istekte yeni bağlantı açma maliyetini ortadan kaldırır.
// Tüm sorgular "?" yer tutucularıyla (parametreli) çalıştırılır -> SQL Injection koruması.
const mysql = require('mysql2/promise');
const config = require('./env');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  dateStrings: false,
});

/**
 * Parametreli sorgu çalıştırır.
 * pool.execute() "prepared statement" kullanır; değerler SQL metninden ayrı gönderilir.
 */
async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

module.exports = { pool, query };
