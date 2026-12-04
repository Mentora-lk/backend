const express = require('express');
const router = express.Router();
const multer = require('multer');
const {
    registerStudent, registerTutor, loginUser, loginWithGoogle, googleVerifyForSignup,
    deleteAccount, forgotPassword, resetPassword, sendEmailVerification, verifyEmailCode,
    tutorDashboard, studentDashboard,
} = require('../controllers/authController');
const { protect, authorize } = require('../middleware/authMiddleware');

const upload = multer({ storage: multer.memoryStorage() });

router.post('/send-verification', sendEmailVerification);
router.post('/verify-email', verifyEmailCode);
router.post('/register/student', registerStudent);
router.post(
    '/register/tutor', 
    upload.fields([{ name: 'profilePicture', maxCount: 1 }, { name: 'banner', maxCount: 1 }]), 
    registerTutor
);
router.post('/login', loginUser);
router.post('/google', loginWithGoogle);
router.post('/google/verify-signup', googleVerifyForSignup);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.delete('/account', protect, deleteAccount);

router.get('/tutor-dashboard', protect, authorize('tutor'), tutorDashboard);
router.get('/student-dashboard', protect, authorize('student'), studentDashboard);

module.exports = router;
