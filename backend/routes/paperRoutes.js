const express = require('express');
const controller = require('../controllers/paperController');
const { authenticate, authorize } = require('../middleware/auth');
const { parseUpload } = require('../middleware/upload');

const router = express.Router();

router.use(authenticate);

router.get('/', controller.list);
router.get('/:id', controller.getOne);
router.get('/:id/file', controller.download);

// Yazar: oluştur / düzenle. parseUpload, multipart/form-data içindeki PDF'i okur.
// Sıra önemli: önce yetki, sonra dosya işleme (yetkisiz kullanıcının dosyası işlenmesin).
router.post('/', authorize('author'), parseUpload, controller.create);
router.put('/:id', authorize('author'), parseUpload, controller.update);

// Admin: durum yönetimi
router.put('/:id/status', authorize('admin'), controller.updateStatus);

// Yazar (kendi taslağı) veya admin: silme. Ayrıntılı kontrol controller içinde.
router.delete('/:id', authorize('author', 'admin'), controller.remove);

module.exports = router;
