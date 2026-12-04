const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const tutorRoutes = require('./routes/tutorRoutes');
const courseRoutes = require('./routes/courseRoutes');
const enrollmentRoutes = require('./routes/enrollmentRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const adminAuthRoutes = require('./routes/adminAuthRoutes');
const studentCommunityRoutes = require('./routes/studentCommunityRoutes');
const studentRoutes = require('./routes/studentRoutes');
const recommendationRoutes = require('./routes/recommendationRoutes');
const messageRoutes = require('./routes/messageRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const tutorCommunityRoutes = require('./routes/tutorCommunityRoutes');
const systemController = require('./controllers/systemController');
const errorMiddleware = require('./middleware/errorMiddleware');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.text());

// Request logging middleware
app.use((req, res, next) => {
  console.log(`\n📍 ${req.method} ${req.path}`);
  console.log('  Headers:', Object.keys(req.headers));
  console.log('  Authorization:', req.headers.authorization ? 'YES' : 'NO');
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tutors', tutorRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin/auth', adminAuthRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/tutor', tutorCommunityRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/notifications', notificationRoutes);

// Community Module
app.use('/api/student', studentCommunityRoutes);

app.get('/api/health', systemController.health);
app.get('/', systemController.apiInfo);

// Keep the existing fallback ahead of the legacy diagnostic routes.
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

app.get('/api/debug/check-user/:email', systemController.checkUser);
app.get('/api/db-status', systemController.getDatabaseStatus);

app.use(errorMiddleware);

module.exports = app;
