// Hakem değerlendirme endpoint'leri.
//   GET  /api/reviews       admin: hepsi | hakem: sadece kendi değerlendirmeleri
//   GET  /api/reviews/:id   admin veya değerlendirmeyi yazan hakem
//   POST /api/reviews       hakem: kendisine ATANMIŞ bildiri için değerlendirme yazar
//   PUT  /api/reviews/:id   hakem: kendi değerlendirmesini günceller (bildiri karara bağlanmadan önce)
//
// YETKİ KURALI: Bir hakem sadece kendisine atanmış bildiriyi değerlendirebilir.
// Bildirinin kendisi değil, ATAMA (assignment) üzerinden kontrol edilir: assignment.reviewerId === req.user.reviewerId.
const reviewModel = require('../models/reviewModel');
const assignmentModel = require('../models/assignmentModel');
const cache = require('../services/cacheService');
const ApiError = require('../utils/ApiError');
const v = require('../utils/validators');

const DECISIONS = ['Kabul', 'Düzeltme', 'Ret'];
const OPEN_STATUSES = ['Hakem Bekliyor', 'Değerlendiriliyor']; // değerlendirme yazılabilen bildiri durumları

/** Gövdedeki puanları, yorumu ve kararı doğrulayıp temiz nesne döner. */
function parseReview(body) {
  return {
    originality: v.score(body.originality, 'Özgünlük'),
    contribution: v.score(body.contribution, 'Bilimsel katkı'),
    methodology: v.score(body.methodology, 'Yöntem'),
    writing: v.score(body.writing, 'Yazım kalitesi'),
    overall: v.score(body.overall, 'Genel değerlendirme'),
    comment: v.text(body.comment, 'Hakem yorumu', { min: 10, max: 5000 }),
    suggestions: v.text(body.suggestions, 'Yazara öneriler', { max: 5000, required: false }),
    decision: v.oneOf(body.decision, DECISIONS, 'decision'),
  };
}

async function list(req, res, next) {
  try {
    const { page, limit, offset } = v.pagination(req.query);
    const filters = {
      paperId: req.query.paperId ? v.id(req.query.paperId, 'paperId') : undefined,
      limit,
      offset,
    };
    if (req.user.role === 'reviewer') filters.reviewerId = req.user.reviewerId || 0;
    const { rows, total } = await reviewModel.list(filters);
    res.status(200).json({ data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) {
    next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const review = await reviewModel.findById(v.id(req.params.id));
    if (!review) throw new ApiError(404, 'Değerlendirme bulunamadı.');
    if (req.user.role === 'reviewer' && review.reviewerId !== req.user.reviewerId) {
      throw new ApiError(403, 'Bu değerlendirmeye erişim yetkiniz yok.');
    }
    res.status(200).json({ review });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const body = req.body || {};
    const assignmentId = v.id(body.assignmentId, 'assignmentId');
    const data = parseReview(body);

    const assignment = await assignmentModel.findById(assignmentId);
    if (!assignment) throw new ApiError(404, 'Atama bulunamadı.');
    // Hakem sadece KENDİNE atanmış bildiriyi değerlendirebilir.
    if (assignment.reviewerId !== req.user.reviewerId) {
      throw new ApiError(403, 'Bu bildiri size atanmamış.');
    }
    if (!OPEN_STATUSES.includes(assignment.paperStatus)) {
      throw new ApiError(400, `"${assignment.paperStatus}" durumundaki bildiri için değerlendirme yapılamaz.`);
    }

    const id = await reviewModel.create({
      ...data,
      assignmentId,
      paperId: assignment.paperId,
      reviewerId: assignment.reviewerId,
    });
    await cache.invalidate('papers:', 'dashboard:'); // bildiri durumu ve istatistikler değişti
    res.status(201).json({ review: await reviewModel.findById(id) });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = v.id(req.params.id);
    const data = parseReview(req.body || {});
    const review = await reviewModel.findById(id);
    if (!review) throw new ApiError(404, 'Değerlendirme bulunamadı.');
    if (review.reviewerId !== req.user.reviewerId) {
      throw new ApiError(403, 'Yalnızca kendi değerlendirmenizi güncelleyebilirsiniz.');
    }
    if (!OPEN_STATUSES.includes(review.paperStatus)) {
      throw new ApiError(400, 'Karara bağlanmış bildirinin değerlendirmesi değiştirilemez.');
    }
    await reviewModel.update(id, data);
    await cache.invalidate('papers:', 'dashboard:');
    res.status(200).json({ review: await reviewModel.findById(id) });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, create, update };
