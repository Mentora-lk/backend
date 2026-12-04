const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/tutorValidator');
const tutorRepository = require('../repositories/tutorRepository');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');

// schedule is stored as jsonb, e.g. {"Friday": ["5:00 PM","7:00 PM"]} — never render it
// directly as a React child on the frontend, always summarize it into a string first.
const formatScheduleSummary = (schedule) => {
  if (!schedule || typeof schedule !== 'object') return 'TBD';
  const days = Object.keys(schedule);
  if (days.length === 0) return 'TBD';
  const firstDay = days[0];
  const times = Array.isArray(schedule[firstDay]) ? schedule[firstDay] : [];
  const timeStr = times.length > 0 ? times[0] : '';
  const daysStr = days.length > 1 ? `${firstDay} +${days.length - 1} more` : firstDay;
  return timeStr ? `${daysStr}, ${timeStr}` : daysStr;
};

const getDashboardData = async (actor) => {
  // The dashboard belongs to the authenticated tutor.
  const userId = actor.id;

  // Get tutor's courses with enrolled student count
  const coursesResult = await tutorRepository.listDashboardCourses(userId);

  const classes = coursesResult.rows.map(c => ({
    ...c,
    nextSession: formatScheduleSummary(c.schedule),
  }));

  // Get recent requests
  const requestsResult = await tutorRepository.listDashboardRequests(userId);

  const recentRequests = requestsResult.rows.map(req => {
    // Calculate time ago
    const diffMs = new Date() - new Date(req.createdAt);
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);
    let timeStr = 'just now';
    if (diffDays > 0) timeStr = `${diffDays} days ago`;
    else if (diffHours > 0) timeStr = `${diffHours} hours ago`;
    else if (diffMins > 0) timeStr = `${diffMins} mins ago`;

    const colors = ['#8B5CF6', '#F59E0B', '#10B981', '#3B82F6', '#EF4444'];
    const color = colors[req.id % colors.length];

    return {
      id: req.id,
      name: req.name,
      subject: req.subject,
      time: timeStr,
      avatar: req.name ? req.name.charAt(0).toUpperCase() : 'U',
      color: color
    };
  });

  // Upcoming sessions
  const upcomingSessions = classes
    .filter(c => c.status === 'active' && c.studentsEnrolled > 0)
    .slice(0, 3)
    .map((c, i) => {
      const colors = ['#8B5CF6', '#F59E0B', '#10B981', '#3B82F6', '#EF4444'];
      return {
        id: c.id,
        subject: c.subject,
        students: c.studentsEnrolled,
        time: c.nextSession || 'TBD',
        color: colors[i % colors.length]
      };
    });

  return {
    classes,
    recentRequests,
    upcomingSessions
  };

};

const getTutorRequests = async (actor) => {
  const userId = actor.id;

  const requestsResult = await tutorRepository.listTutorRequests(userId);

  const requests = requestsResult.rows.map(req => {
    // Calculate time ago
    const diffMs = new Date() - new Date(req.date);
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);
    let timeStr = 'just now';
    if (diffDays > 0) timeStr = `${diffDays} days ago`;
    else if (diffHours > 0) timeStr = `${diffHours} hours ago`;
    else if (diffMins > 0) timeStr = `${diffMins} mins ago`;

    const colors = ['#8B5CF6', '#F59E0B', '#10B981', '#3B82F6', '#EC4899'];
    const color = colors[req.id % colors.length];

    return {
      id: req.id,
      name: req.name,
      subject: req.subject,
      class: req.class,
      date: new Date(req.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
      time: timeStr,
      message: req.message || 'I would like to join this class.',
      status: req.status === 'requested' ? 'pending' : req.status, // Map 'requested' to 'pending' for UI
      avatar: req.name ? req.name.charAt(0).toUpperCase() : 'U',
      color: color,
      // Added details
      email: req.email,
      phone: req.phone,
      school: req.school,
      grade: req.grade,
      preferredMode: req.preferred_mode,
      selectedDay: req.selected_day,
      selectedTime: req.selected_time
    };
  });

  return requests;

};

// GET /api/tutors/revenue-analytics (tutor only)
//
// Revenue is fully manual — the tutor logs their own income/outcome
// (expense) entries in `tutor_transactions` (a general ledger, not tied to
// any specific class) via the endpoints below, and this just aggregates
// those entries. Nothing here is derived from enrollments/course fees.
const getRevenueAnalytics = async (filters, actor) => {
  const userId = actor.id;
  const months = Math.min(Math.max(parseInt(filters.months, 10) || 6, 1), 12);

  const chartResult = await tutorRepository.getRevenueChart(userId, months);

  const monthlyChart = chartResult.rows.map(r => ({
    month: r.month,
    year: r.year,
    income: Number(r.income),
    outcome: Number(r.outcome),
  }));

  const currentMonthIncome = monthlyChart.length > 0 ? monthlyChart[monthlyChart.length - 1].income : 0;
  const previousMonthIncome = monthlyChart.length > 1 ? monthlyChart[monthlyChart.length - 2].income : 0;
  const revenueGrowthPercent = previousMonthIncome > 0
    ? ((currentMonthIncome - previousMonthIncome) / previousMonthIncome) * 100
    : (currentMonthIncome > 0 ? 100 : 0);

  const totalsResult = await tutorRepository.getRevenueTotals(userId);
  const { totalRevenue, totalOutcome } = totalsResult.rows[0];

  const transactionsResult = await tutorRepository.listTransactions(userId);

  return {
    totalRevenue,
    totalOutcome,
    netProfit: totalRevenue - totalOutcome,
    monthlyRevenue: currentMonthIncome,
    revenueGrowthPercent,
    monthlyChart,
    transactions: transactionsResult.rows,
  };
};

// POST /api/tutors/transactions (tutor only) — add one manual income or
// outcome (expense) entry to the tutor's ledger.
const addTransaction = async (payload, actor) => {
  const userId = actor.id;
  const { type, amount, description, date } = payload;

  validators.validateTransactionType(type);
  validators.validateTransactionAmount(amount);

  const result = await tutorRepository.insertTransaction(userId, type, Number(amount), description || null, date || null);

  return result.rows[0];
};

// DELETE /api/tutors/transactions/:id (tutor only)
const deleteTransaction = async (routeParams, actor) => {
  const userId = actor.id;
  const { id } = routeParams;

  const result = await tutorRepository.deleteTransaction(id, userId);

  if (result.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Transaction not found' });
  }

  return { message: 'Transaction deleted' };
};


// Get tutor profile data
const getProfile = async (actor) => {
  try {
    const userId = actor.id;

    // Fetch profile data joining users and tutor_profiles (using LEFT JOIN in case profile doesn't exist yet)
    const result = await tutorRepository.findTutorProfile(userId);

    if (result.rows.length === 0) {
      throw new ApplicationError('notFound', { message: 'User not found' });
    }

    const profile = result.rows[0];

    // Real teaching stats for the profile page's summary cards — replaces the
    // hardcoded "5 classes / 60 students / 4.8★" placeholders that used to be
    // shown for every tutor regardless of actual data.
    const statsResult = await tutorRepository.getProfileStatistics(userId);

    const stats = statsResult.rows[0];

    return {
      name: profile.name || '',
      email: profile.email,
      phone: profile.phone || '',
      subject: profile.subject || '',
      location: profile.location || '',
      experience: profile.experience || '',
      education: profile.university || '',
      bio: profile.bio || '',
      fee: profile.fee || '',
      profilePictureUrl: profile.profile_picture_url || null,
      verified: profile.verification_status === 'active',
      stats: {
        classesCount: stats.classesCount,
        activeClassesCount: stats.activeClassesCount,
        avgRating: Number(stats.avgRating) || 0,
        totalStudents: stats.totalStudents,
        pendingRequests: stats.pendingRequests,
      },
    };
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    console.error('Error in getProfile:', err);
    throw err;
  }
};

const updateProfile = async (payload, actor) => {
  try {
    const userId = actor.id;
    const { name, phone, subject, location, experience, education, bio, fee } = payload;

    // Check if profile exists
    const checkProfile = await tutorRepository.findTutorProfileId(userId);

    if (checkProfile.rows.length > 0) {
      // Update existing
      await tutorRepository.updateTutorProfile({ name, city: location, experience, bio, subject, phone, fee, university: education, userId });
    } else {
      // Create new
      await tutorRepository.insertTutorProfile({ userId, name, city: location, experience, bio, subject, phone, fee, university: education });
    }

    return { message: 'Profile updated successfully' };
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    console.error('Error in updateProfile:', err);
    throw err;
  }
};

// POST /api/tutors/profile-picture (tutor only) — same Cloudinary pattern
// already used for the tutor-registration profile picture and class ad
// banners: upload the file buffer to Cloudinary, then save the returned
// secure_url on tutor_profiles.profile_picture_url so it displays wherever
// that column is already read (this profile page, course detail pages, etc).
const updateProfilePicture = async (actor, uploadFile) => {
  try {
    const userId = actor.id;

    validators.requireProfileImage(uploadFile);

    const imageUrl = await uploadToCloudinary(uploadFile.buffer, 'mentora/profiles', uploadFile.originalname);

    const checkProfile = await tutorRepository.findTutorProfileId(userId);

    if (checkProfile.rows.length > 0) {
      await tutorRepository.updateTutorPicture(imageUrl, userId);
    } else {
      await tutorRepository.insertTutorPicture(userId, imageUrl);
    }

    return { profilePictureUrl: imageUrl };
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    console.error('Error in updateProfilePicture:', err);
    throw err;
  }
};

// GET /api/tutors/todos (tutor only) — the Profile page's "To Do List" tab.
// Each row is a task the tutor is tracking for themselves (not tied to a
// class or student): what to do, when it's due, how long it'll take.
const getTodos = async (actor) => {
  const userId = actor.id;
  const result = await tutorRepository.listTodos(userId);
  return result.rows;
};

// POST /api/tutors/todos (tutor only)
const addTodo = async (payload, actor) => {
  const userId = actor.id;
  const { task, finishTime, durationMinutes } = payload;

  validators.requireTodoTask(task);
  validators.validateTodoDuration(durationMinutes);

  const result = await tutorRepository.insertTodo(userId, task.trim(), finishTime || null, durationMinutes !== undefined && durationMinutes !== null && durationMinutes !== '' ? Number(durationMinutes) : null);

  return result.rows[0];
};

// PATCH /api/tutors/todos/:id (tutor only) — toggles between pending/completed.
const updateTodoStatus = async (payload, routeParams, actor) => {
  const userId = actor.id;
  const { id } = routeParams;
  const { status } = payload;

  validators.validateTodoStatus(status);

  const result = await tutorRepository.updateTodoStatus(status, id, userId);

  if (result.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Task not found' });
  }

  return result.rows[0];
};

// DELETE /api/tutors/todos/:id (tutor only)
const deleteTodo = async (routeParams, actor) => {
  const userId = actor.id;
  const { id } = routeParams;

  const result = await tutorRepository.deleteTodo(id, userId);

  if (result.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Task not found' });
  }

  return { message: 'Task deleted' };
};

module.exports = {
  getDashboardData,
  getTutorRequests,
  getProfile,
  updateProfile,
  updateProfilePicture,
  getRevenueAnalytics,
  addTransaction,
  deleteTransaction,
  getTodos,
  addTodo,
  updateTodoStatus,
  deleteTodo,
};
