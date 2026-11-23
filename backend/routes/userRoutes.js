const express = require('express');
const userController = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Bu dosyadaki tüm route'lar giriş gerektirir.
router.use(authenticate);

router.get('/', authorize('admin'), userController.list); // tüm kullanıcılar: sadece admin
router.get('/:id', userController.getOne); // admin veya kendisi (controller kontrol eder)
router.put('/:id', userController.update); // admin veya kendisi
router.delete('/:id', authorize('admin'), userController.remove);

module.exports = router;
