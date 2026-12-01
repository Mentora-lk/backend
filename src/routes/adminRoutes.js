const express = require('express');
const adminController = require('../controllers/adminController');
const jwt = require('jsonwebtoken');
const router = express.Router();

router.use((req, res, next) => {
  try {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    const admin = jwt.verify(token, process.env.JWT_SECRET);
    if (!admin.id || admin.role !== 'admin' || admin.purpose !== 'admin_session') {
      return res.status(403).json({ message: 'Admin access required' });
    }
    req.user = admin;
    next();
  } catch {
    res.status(401).json({ message: 'Not authorized, token failed' });
  }
});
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
