const express = require('express');
const adminController = require('../controllers/adminController');
const { protectAdmin } = require('../middleware/authMiddleware');
const router = express.Router();

router.use(protectAdmin);
router.get('/dashboard', adminController.getDashboard);

router.get('/tutors',    adminController.getTutors);
router.post('/tutors',   adminController.createTutor);

router.get('/students',  adminController.getStudents);
router.post('/students', adminController.createStudent);

router.get('/sessions',  adminController.getSessions);
router.post('/sessions', adminController.createSession);
router.put('/sessions/:id', adminController.updateSessionStatus);

router.get('/payments',       adminController.getPayments);
router.get('/tutor-payments', adminController.getTutorPayments);

router.get('/ads',       adminController.getAds);
router.post('/ads',      adminController.createAd);
router.put('/ads/:id',   adminController.updateAdStatus);

router.get('/me',          adminController.getMe);
router.put('/me',          adminController.updateMe);
router.put('/me/password', adminController.changePassword);

router.post('/trigger-weekly-reminders', adminController.triggerWeeklyReminders);

module.exports = router;
