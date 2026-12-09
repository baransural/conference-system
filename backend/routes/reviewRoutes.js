const express = require('express');
const controller = require('../controllers/reviewController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('admin', 'reviewer'), controller.list);
router.get('/:id', authorize('admin', 'reviewer'), controller.getOne);
router.post('/', authorize('reviewer'), controller.create);
router.put('/:id', authorize('reviewer'), controller.update);

module.exports = router;
