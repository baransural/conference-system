const express = require('express');
const controller = require('../controllers/assignmentController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('admin', 'reviewer'), controller.list);
router.post('/', authorize('admin'), controller.create);
router.delete('/:id', authorize('admin'), controller.remove);

module.exports = router;
