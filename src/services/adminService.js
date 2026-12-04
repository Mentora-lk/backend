const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/adminValidator');
const { sendWeeklySessionReminders } = require('./weeklyReminderService');
const adminRepository = require('../repositories/adminRepository');
const { hashPassword, comparePassword } = require('../utils/passwordHash');

module.exports = {
  triggerWeeklyReminders: async () => {
    const summary = await sendWeeklySessionReminders();
    return { message: 'Weekly reminder run complete', ...summary };
  },

  // GET /api/admin/dashboard
  getDashboard: async () => {
    try {
      const totalUsers    = await adminRepository.countUsers();
      const totalTutors   = await adminRepository.countTutors();
      const totalStudents = await adminRepository.countStudents();
      const totalCourses  = await adminRepository.countCourses();
      return {
        totalUsers:    parseInt(totalUsers.rows[0].count),
        totalTutors:   parseInt(totalTutors.rows[0].count),
        totalStudents: parseInt(totalStudents.rows[0].count),
        totalCourses:  parseInt(totalCourses.rows[0].count),
      };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Dashboard error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // GET /api/admin/tutors
  getTutors: async () => {
    try {
      const result = await adminRepository.listTutors();
      return result.rows;
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Get tutors error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // POST /api/admin/tutors
  createTutor: async (payload) => {
    const { fullName, email, password, subject, city, phone } = payload;
    validators.requireAccountFields(fullName, email, password);
    try {
      const exists = await adminRepository.findUserIdByEmail(email);
      if (exists.rows.length > 0) {
        throw new ApplicationError('invalidInput', { message: 'Email already registered' });
      }
      const password_hash = await hashPassword(password);
      const userResult = await adminRepository.insertTutorAccount(email, password_hash);
      const userId = userResult.rows[0].id;
      await adminRepository.insertTutorProfile({ userId, fullName, email, subject: subject || null, city: city || null, phone: phone || null });
      return { message: 'Tutor created successfully' };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Create tutor error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // GET /api/admin/students
  getStudents: async () => {
  try {
    const result = await adminRepository.listStudents();
    return result.rows;
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    console.error('Get students error:', err);
    throw new ApplicationError('internal', { message: 'Server error' });
  }
},

  // POST /api/admin/students
  createStudent: async (payload) => {
    const { fullName, email, password, gradeLevel, schoolInstitute, phone } = payload;
    validators.requireAccountFields(fullName, email, password);
    try {
      const exists = await adminRepository.findUserIdByEmail(email);
      if (exists.rows.length > 0) {
        throw new ApplicationError('invalidInput', { message: 'Email already registered' });
      }
      const password_hash = await hashPassword(password);
      const userResult = await adminRepository.insertStudentAccount(email, password_hash);
      const userId = userResult.rows[0].id;
      await adminRepository.insertStudentProfile(userId, fullName, gradeLevel || null, schoolInstitute || null, phone || null);
      return { message: 'Student created successfully' };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Create student error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // GET /api/admin/sessions (READ ONLY from enrollments)
  getSessions: async () => {
    try {
      const result = await adminRepository.listSessions();
      return result.rows;
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Get sessions error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // POST /api/admin/sessions
  createSession: async (payload) => {
    const { classId, studentId, fullName, phone, school, grade, email, message, preferredMode, selectedDay, selectedTime } = payload;
    validators.requireSessionFields(classId, studentId, fullName, selectedDay, selectedTime);
    try {
      await adminRepository.insertSession({
        classId: classId || null,
        studentId: studentId || null,
        fullName,
        phone: phone || null,
        school: school || null,
        grade: grade || null,
        email: email || null,
        message: message || null,
        preferredMode: preferredMode || 'online',
        selectedDay,
        selectedTime,
      });
      return { message: 'Session created successfully' };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Create session error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // PUT /api/admin/sessions/:id
  updateSessionStatus: async (payload, routeParams) => {
    const { id } = routeParams;
    const { status } = payload;
    validators.requireSessionStatus(status);
    try {
      const result = await adminRepository.updateSessionStatus(status, id);
      if (result.rows.length === 0) {
        throw new ApplicationError('notFound', { message: 'Session not found' });
      }
      return result.rows[0];
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Update session status error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // GET /api/admin/payments
  getPayments: async () => {
    try {
      const result = await adminRepository.listEnrollmentPayments();
      return result.rows;
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Get payments error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // GET /api/admin/tutor-payments
  // Payments tutors made for advertisement placements (tutor_payments table),
  // joined with tutor_profiles to get the tutor's display name.
  getTutorPayments: async () => {
    try {
      const result = await adminRepository.listTutorPayments();
      return result.rows;
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Get tutor payments error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // GET /api/admin/ads
  getAds: async () => {
    try {
      const result = await adminRepository.listAdvertisements();
      return result.rows;
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Get ads error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // POST /api/admin/ads
  createAd: async (payload) => {
    const { tutorId, title, description, price } = payload;
    validators.requireAdvertisementFields(tutorId, title);
    try {
      await adminRepository.insertAdvertisement(tutorId, title, description || null, price || null);
      return { message: 'Advertisement created successfully' };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Create ad error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // PUT /api/admin/ads/:id
  updateAdStatus: async (payload, routeParams) => {
    const { id } = routeParams;
    const { status } = payload;
    try {
      await adminRepository.updateAdvertisementStatus(status, id);
      return { message: 'Ad status updated' };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Update ad error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // GET /api/admin/me
  getMe: async (actor) => {
    try {
      const result = await adminRepository.findAdminProfile(actor.id);
      if (result.rows.length === 0) {
        throw new ApplicationError('notFound', { message: 'Admin not found' });
      }
      return result.rows[0];
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Get admin profile error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // PUT /api/admin/me
  updateMe: async (payload, actor) => {
    const { fullName, contactNumber, photoUrl } = payload;
    validators.requireAdminFullName(fullName);
    try {
      const result = await adminRepository.updateAdminProfile(fullName.trim(), contactNumber || null, photoUrl || null, actor.id);
      return result.rows[0];
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Update admin profile error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },

  // PUT /api/admin/me/password
  changePassword: async (payload, actor) => {
    const { currentPassword, newPassword } = payload;
    validators.requirePasswordChangeFields(currentPassword, newPassword);
    validators.validateNewPassword(newPassword);
    try {
      const result = await adminRepository.findAdminById(actor.id);
      if (result.rows.length === 0) {
        throw new ApplicationError('notFound', { message: 'Admin not found' });
      }
      const admin = result.rows[0];
      const isMatch = await comparePassword(currentPassword, admin.password_hash);
      if (!isMatch) {
        throw new ApplicationError('unauthorized', { message: 'Current password is incorrect' });
      }
      const password_hash = await hashPassword(newPassword);
      await adminRepository.updateAdminPassword(password_hash, actor.id);
      return { message: 'Password updated successfully' };
    } catch (err) {
      if (err instanceof ApplicationError) throw err;
      console.error('Change password error:', err);
      throw new ApplicationError('internal', { message: 'Server error' });
    }
  },
};
