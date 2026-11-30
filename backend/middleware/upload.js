// Güvenli PDF yükleme.
//
// GÜVENLİK KATMANLARI (sözlü anlatım için):
//   1. Boyut sınırı        : multer limits.fileSize (.env: MAX_FILE_SIZE_MB)
//   2. Tek dosya, tek alan : sadece "file" alanı, en fazla 1 dosya
//   3. Uzantı + MIME türü  : .pdf ve application/pdf olmalı (fileFilter)
//   4. İçerik doğrulaması  : dosyanın ilk baytları "%PDF-" olmalı ("magic bytes").
//                            Uzantısı .pdf yapılmış bir .exe bu kontrolden geçemez.
//   5. Rastgele dosya adı  : kullanıcının verdiği ad diske YAZILMAZ (path traversal önlemi);
//                            sunucuda crypto ile üretilen rastgele ad kullanılır.
//   Dosya önce BELLEKTE tutulur, tüm kontroller geçerse diske yazılır.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config/env');
const ApiError = require('../utils/ApiError');

fs.mkdirSync(config.upload.dir, { recursive: true }); // klasör yoksa oluştur

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.upload.maxFileSizeBytes, files: 1, fields: 20 },
  fileFilter: (req, file, cb) => {
    const okExt = path.extname(file.originalname).toLowerCase() === '.pdf';
    const okMime = file.mimetype === 'application/pdf';
    if (!okExt || !okMime) return cb(new ApiError(400, 'Yalnızca PDF dosyası yüklenebilir.'));
    cb(null, true);
  },
}).single('file');

/** multer'ı çalıştırır ve hatalarını Türkçe ApiError'a çevirir. */
function parseUpload(req, res, next) {
  upload(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new ApiError(413, `Dosya boyutu en fazla ${config.upload.maxFileSizeBytes / 1024 / 1024} MB olabilir.`));
      }
      return next(new ApiError(400, 'Dosya yüklenirken hata oluştu. Yalnızca "file" alanıyla tek PDF gönderin.'));
    }
    next(err);
  });
}

/** Bellekteki dosyanın gerçekten PDF olduğunu içeriğinden doğrular. */
function assertPdfContent(file) {
  if (file.size === 0 || file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new ApiError(400, 'Dosya geçerli bir PDF değil.');
  }
}

/** Doğrulanmış dosyayı rastgele adla diske yazar, kaydedilen adı döner. */
async function savePdf(file) {
  assertPdfContent(file);
  const storedName = `${crypto.randomBytes(16).toString('hex')}.pdf`;
  await fs.promises.writeFile(path.join(config.upload.dir, storedName), file.buffer, { flag: 'wx' });
  return storedName;
}

/** Diskteki dosyayı siler; dosya zaten yoksa hata vermez. */
async function deleteFile(storedName) {
  if (!storedName) return;
  // Sadece beklenen biçimdeki adlar silinir (başka yola kaçış olmasın).
  if (!/^[a-f0-9]{32}\.pdf$/.test(storedName)) return;
  await fs.promises.unlink(path.join(config.upload.dir, storedName)).catch(() => {});
}

function filePath(storedName) {
  if (!/^[a-f0-9]{32}\.pdf$/.test(storedName || '')) return null;
  return path.join(config.upload.dir, storedName);
}

module.exports = { parseUpload, savePdf, deleteFile, filePath };
