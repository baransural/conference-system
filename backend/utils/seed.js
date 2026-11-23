// Örnek (demo) kullanıcıları ekler. Şifreler bcrypt ile hashlenerek kaydedilir.
// Çalıştırmak için: npm run db:seed   (birden fazla çalıştırmak güvenlidir)
const bcrypt = require('bcrypt');
const config = require('../config/env');
const { pool } = require('../config/db');
const userModel = require('../models/userModel');

const DEMO_USERS = [
  { fullName: 'Sistem Yöneticisi', email: 'admin@konferans.local', password: 'Admin1234', role: 'admin', institution: 'Konferans Sekreteryası' },
  { fullName: 'Ayşe Yazar', email: 'yazar@konferans.local', password: 'Yazar1234', role: 'author', institution: 'Örnek Üniversitesi' },
  { fullName: 'Mehmet Hakem', email: 'hakem@konferans.local', password: 'Hakem1234', role: 'reviewer', institution: 'Örnek Üniversitesi' },
  { fullName: 'Zeynep Hakem', email: 'hakem2@konferans.local', password: 'Hakem1234', role: 'reviewer', institution: 'Teknoloji Enstitüsü' },
];

async function seed() {
  for (const u of DEMO_USERS) {
    const exists = await userModel.findByEmailWithHash(u.email);
    if (exists) {
      console.log(`- Zaten var, atlandı: ${u.email}`);
      continue;
    }
    const passwordHash = await bcrypt.hash(u.password, config.bcryptRounds);
    await userModel.create({ ...u, passwordHash });
    console.log(`+ Eklendi: ${u.email} (${u.role})`);
  }
  await pool.end();
}

seed().catch((err) => {
  console.error('Seed hatası:', err.message);
  process.exit(1);
});
