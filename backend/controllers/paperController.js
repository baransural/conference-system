// Bildiri endpoint'leri ve iş kuralları.
//
//   GET    /api/papers              liste + arama/filtre/sayfalama (role göre görünürlük)
//   GET    /api/papers/:id          detay (yazarlar + değerlendirmeler, role göre)
//   GET    /api/papers/:id/file     PDF indirme (görme yetkisi olanlara)
//   POST   /api/papers              yeni bildiri (sadece author, multipart/form-data)
//   PUT    /api/papers/:id          düzenleme (sadece bildiriyi yükleyen yazar; Taslak / Düzeltme İstendi)
//   PUT    /api/papers/:id/status   kabul/ret/durum yönetimi (sadece admin)
//   DELETE /api/papers/:id          silme (yükleyen yazar: sadece Taslak; admin: her zaman)
//
// Durum akışı: Taslak -> Gönderildi -> Hakem Bekliyor -> Değerlendiriliyor
//              -> Düzeltme İstendi (yazar düzenleyip tekrar gönderir -> Gönderildi) / Kabul Edildi / Reddedildi
const paperModel = require('../models/paperModel');
const conferenceModel = require('../models/conferenceModel');
const upload = require('../middleware/upload');
const cache = require('../services/cacheService');
const crypto = require('crypto');
const ApiError = require('../utils/ApiError');
const v = require('../utils/validators');

const EDITABLE = ['Taslak', 'Düzeltme İstendi'];
const REVIEWS_VISIBLE_TO_AUTHOR = ['Düzeltme İstendi', 'Kabul Edildi', 'Reddedildi'];
const ADMIN_SETTABLE = ['Hakem Bekliyor', 'Değerlendiriliyor', 'Düzeltme İstendi', 'Kabul Edildi', 'Reddedildi'];

/** Kullanıcının bu bildiriyi görme hakkı var mı? Yoksa 403 fırlatır. */
async function assertCanView(user, paperId) {
  if (user.role === 'admin') return;
  const allowed =
    user.role === 'author'
      ? await paperModel.isAuthorOf(paperId, user.authorId)
      : await paperModel.isAssignedTo(paperId, user.reviewerId);
  if (!allowed) throw new ApiError(403, 'Bu bildiriye erişim yetkiniz yok.');
}

/** Konferans geçerli mi, aktif mi, gönderim süresi geçmemiş mi? */
async function assertConferenceOpen(conferenceId, { checkDeadline }) {
  const conf = await conferenceModel.findById(conferenceId);
  if (!conf || !conf.isActive) throw new ApiError(400, 'Geçerli bir konferans seçiniz.', { field: 'conferenceId' });
  if (checkDeadline) {
    const today = new Date().toISOString().slice(0, 10);
    if (today > conf.submissionDeadline) {
      throw new ApiError(400, 'Bu konferans için bildiri gönderim süresi dolmuş.');
    }
  }
}

/** "a@x.com, b@y.com" -> ['a@x.com','b@y.com'] ve hepsinin kayıtlı yazar olduğunu doğrular. */
async function resolveCoAuthors(raw, ownerEmail) {
  if (raw === undefined || raw === null || raw === '') return [];
  const emails = [...new Set(String(raw).split(',').map((e) => v.email(e.trim())))].filter((e) => e !== ownerEmail);
  if (emails.length > 10) throw new ApiError(400, 'En fazla 10 ortak yazar eklenebilir.', { field: 'coAuthors' });
  const found = await paperModel.findAuthorsByEmails(emails);
  const missing = emails.filter((e) => !found.has(e));
  if (missing.length) {
    throw new ApiError(400, `Şu e-postalarla kayıtlı yazar bulunamadı: ${missing.join(', ')}`, { field: 'coAuthors' });
  }
  return emails.map((e) => found.get(e));
}

// ------------------------------------------------------------------ LİSTE
async function list(req, res, next) {
  try {
    const { page, limit, offset } = v.pagination(req.query);
    const filters = {
      search: v.text(req.query.search, 'search', { max: 100, required: false }) || undefined,
      author: v.text(req.query.author, 'author', { max: 100, required: false }) || undefined,
      conferenceId: req.query.conferenceId ? v.id(req.query.conferenceId, 'conferenceId') : undefined,
      status: req.query.status ? v.oneOf(req.query.status, paperModel.STATUSES, 'status') : undefined,
      dateFrom: v.date(req.query.dateFrom, 'dateFrom', { required: false }) || undefined,
      dateTo: v.date(req.query.dateTo, 'dateTo', { required: false }) || undefined,
      limit,
      offset,
    };
    // CACHE-ASIDE: anahtar kullanıcıya + filtrelere özeldir (yazar/hakem farklı liste görür).
    // Aynı kullanıcı aynı filtreyle tekrar sorarsa liste Redis'ten gelir.
    const hash = crypto.createHash('sha1').update(JSON.stringify(filters)).digest('hex').slice(0, 16);
    const key = `papers:list:${req.user.role}:${req.user.id}:${hash}`;
    const { value, source } = await cache.getOrSet(key, undefined, async () => {
      const { rows, total } = await paperModel.list(req.user, filters);
      return { data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    });
    res.set('X-Cache', source); // HIT / MISS / BYPASS
    res.status(200).json(value);
  } catch (err) {
    next(err);
  }
}

// ------------------------------------------------------------------ DETAY
async function getOne(req, res, next) {
  try {
    const id = v.id(req.params.id);
    const paper = await paperModel.findById(id);
    if (!paper) throw new ApiError(404, 'Bildiri bulunamadı.');
    await assertCanView(req.user, id);

    paper.authors = await paperModel.getAuthors(id);

    // Değerlendirmeleri kim görebilir?
    //  admin    : hepsini, hakem adlarıyla
    //  reviewer : sadece kendi değerlendirmesini
    //  author   : karar verildikten sonra, hakem kimliği GİZLİ (kör hakemlik)
    if (req.user.role === 'admin') {
      paper.reviews = await paperModel.getReviews(id, { includeReviewer: true });
    } else if (req.user.role === 'reviewer') {
      paper.reviews = await paperModel.getReviews(id, { reviewerId: req.user.reviewerId });
    } else {
      paper.reviews = REVIEWS_VISIBLE_TO_AUTHOR.includes(paper.status) ? await paperModel.getReviews(id) : [];
    }
    res.status(200).json({ paper });
  } catch (err) {
    next(err);
  }
}

// ------------------------------------------------------------------ PDF İNDİR
async function download(req, res, next) {
  try {
    const id = v.id(req.params.id);
    const stored = await paperModel.getStoredFile(id);
    if (!stored) throw new ApiError(404, 'Bildiri bulunamadı.');
    await assertCanView(req.user, id);
    const fullPath = upload.filePath(stored.filePath);
    if (!fullPath) throw new ApiError(404, 'Bu bildiri için yüklenmiş dosya yok.');
    res.download(fullPath, stored.originalFilename || 'bildiri.pdf', (err) => {
      if (err && !res.headersSent) next(new ApiError(404, 'Dosya bulunamadı.'));
    });
  } catch (err) {
    next(err);
  }
}

// ------------------------------------------------------------------ OLUŞTUR
async function create(req, res, next) {
  let savedName = null;
  try {
    if (!req.user.authorId) throw new ApiError(403, 'Yazar profiliniz bulunamadı.');
    const body = req.body || {};
    const submit = v.bool(body.submit);

    const paper = {
      title: v.text(body.title, 'Başlık', { min: 5, max: 255 }),
      abstract: v.text(body.abstract, 'Özet', { min: 50, max: 5000 }),
      keywords: v.text(body.keywords, 'Anahtar kelimeler', { min: 2, max: 255 }),
      conferenceId: v.id(body.conferenceId, 'conferenceId'),
      ownerAuthorId: req.user.authorId,
      coAuthorIds: await resolveCoAuthors(body.coAuthors, req.user.email),
      submit,
    };
    await assertConferenceOpen(paper.conferenceId, { checkDeadline: submit });
    if (submit && !req.file) throw new ApiError(400, 'Bildiriyi göndermek için PDF dosyası yüklemelisiniz.');

    if (req.file) {
      savedName = await upload.savePdf(req.file); // içerik doğrulaması burada
      paper.filePath = savedName;
      paper.originalFilename = v.cleanText(req.file.originalname).slice(0, 255);
    } else {
      paper.filePath = null;
      paper.originalFilename = null;
    }

    const id = await paperModel.create(paper);
    await cache.invalidate('papers:', 'dashboard:'); // liste ve istatistikler değişti
    res.status(201).json({ paper: await paperModel.findById(id) });
  } catch (err) {
    await upload.deleteFile(savedName); // DB hatasında yetim dosya kalmasın
    next(err);
  }
}

// ------------------------------------------------------------------ DÜZENLE
async function update(req, res, next) {
  let newName = null;
  try {
    const id = v.id(req.params.id);
    const existing = await paperModel.findById(id);
    if (!existing) throw new ApiError(404, 'Bildiri bulunamadı.');
    if (!req.user.authorId || existing.ownerAuthorId !== req.user.authorId) {
      throw new ApiError(403, 'Yalnızca bildiriyi gönderen yazar düzenleyebilir.');
    }
    if (!EDITABLE.includes(existing.status)) {
      throw new ApiError(403, `"${existing.status}" durumundaki bildiri düzenlenemez.`);
    }

    const body = req.body || {};
    const submit = v.bool(body.submit);
    const changes = { ownerAuthorId: req.user.authorId };

    if (body.title !== undefined) changes.title = v.text(body.title, 'Başlık', { min: 5, max: 255 });
    if (body.abstract !== undefined) changes.abstract = v.text(body.abstract, 'Özet', { min: 50, max: 5000 });
    if (body.keywords !== undefined) changes.keywords = v.text(body.keywords, 'Anahtar kelimeler', { min: 2, max: 255 });
    if (body.coAuthors !== undefined) changes.coAuthorIds = await resolveCoAuthors(body.coAuthors, req.user.email);

    const confId = body.conferenceId !== undefined ? v.id(body.conferenceId, 'conferenceId') : existing.conferenceId;
    if (confId !== existing.conferenceId) {
      if (existing.status !== 'Taslak') throw new ApiError(400, 'Gönderilmiş bildirinin konferansı değiştirilemez.');
      changes.conferenceId = confId;
    }
    await assertConferenceOpen(confId, { checkDeadline: submit });

    if (submit && !req.file && !existing.hasFile) {
      throw new ApiError(400, 'Bildiriyi göndermek için PDF dosyası yüklemelisiniz.');
    }

    const old = await paperModel.getStoredFile(id);
    if (req.file) {
      newName = await upload.savePdf(req.file);
      changes.filePath = newName;
      changes.originalFilename = v.cleanText(req.file.originalname).slice(0, 255);
    }
    if (submit) {
      changes.status = 'Gönderildi'; // Taslak veya Düzeltme İstendi -> yeniden Gönderildi
      changes.setSubmittedNow = true;
    }

    await paperModel.update(id, changes);
    if (newName && old) await upload.deleteFile(old.filePath); // eski PDF'i temizle
    await cache.invalidate('papers:', 'dashboard:');

    res.status(200).json({ paper: await paperModel.findById(id) });
  } catch (err) {
    await upload.deleteFile(newName);
    next(err);
  }
}

// ------------------------------------------------------------------ DURUM (ADMİN)
async function updateStatus(req, res, next) {
  try {
    const id = v.id(req.params.id);
    const status = v.oneOf((req.body || {}).status, ADMIN_SETTABLE, 'status');
    const paper = await paperModel.findById(id);
    if (!paper) throw new ApiError(404, 'Bildiri bulunamadı.');
    if (paper.status === 'Taslak') throw new ApiError(400, 'Taslak durumundaki bildirinin durumu değiştirilemez.');
    await paperModel.setStatus(id, status);
    await cache.invalidate('papers:', 'dashboard:');
    res.status(200).json({ paper: await paperModel.findById(id) });
  } catch (err) {
    next(err);
  }
}

// ------------------------------------------------------------------ SİL
async function remove(req, res, next) {
  try {
    const id = v.id(req.params.id);
    const paper = await paperModel.findById(id);
    if (!paper) throw new ApiError(404, 'Bildiri bulunamadı.');

    if (req.user.role !== 'admin') {
      if (!req.user.authorId || paper.ownerAuthorId !== req.user.authorId) {
        throw new ApiError(403, 'Yalnızca bildiriyi gönderen yazar silebilir.');
      }
      if (paper.status !== 'Taslak') throw new ApiError(403, 'Yalnızca taslak bildiriler silinebilir.');
    }

    const stored = await paperModel.getStoredFile(id);
    await paperModel.remove(id);
    if (stored) await upload.deleteFile(stored.filePath);
    await cache.invalidate('papers:', 'dashboard:');
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, download, create, update, updateStatus, remove };
