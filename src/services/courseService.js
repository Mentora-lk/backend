const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/courseValidator');
const courseRepository = require('../repositories/courseRepository');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');

const { toScheduleJsonb } = require('../utils/courseSchedule');

// GET /api/courses
const getCourses = async (filters) => {
  const {
    subject, mode, location,
    minRating = 0, maxFee = 99999,
    sortBy = 'rating', page = 1, limit = 6,
    q = '',
  } = filters;

  const minRatingNum = Number(minRating);
  const maxFeeNum = Number(maxFee);
  const pageNum = Number(page);
  const limitNum = Number(limit);

  const { count, courses } = await courseRepository.getCoursePage({
    q,
    subject,
    mode,
    location,
    minRatingNum,
    maxFeeNum,
    sortBy,
    limitNum,
    offset: (pageNum - 1) * limitNum,
  });
  const total = parseInt(count);

  return {
    courses,
    total,
    totalPages: Math.ceil(total / limitNum),
    currentPage: pageNum,
  };
};

// POST /api/courses (Tutor only)
const createCourse = async (payload, actor, uploadFile) => {
  const { title, subject, description, fee, schedule, medium, mode, location, max_students, image, grade } = payload;

  // Validate required fields (fee === 0 is a legitimate free-course value,
  // so check for missing rather than falsy)
  validators.requireCourseFields(title, subject, fee);

  const tutorId = actor.id; // From authMiddleware

  let imageUrl = image || '';
  if (uploadFile) {
    imageUrl = await uploadToCloudinary(uploadFile.buffer, 'mentora/course-banners');
  }

  const result = await courseRepository.insertCourse({
    tutorId,
    title,
    subject,
    description,
    fee,
    schedule: toScheduleJsonb(schedule),
    mode: mode || 'both',
    location: location || 'Remote',
    maxStudents: max_students || 50,
    status: 'active',
    image: imageUrl,
    grade: grade || '',
    medium: medium || '',
  });

  return result.rows[0];
};

// DELETE /api/courses/:id (Tutor only)
const deleteCourse = async (routeParams, actor) => {
  const courseId = routeParams.id;
  const tutorId = actor.id; // From authMiddleware

  // Verify course belongs to tutor
  const courseResult = await courseRepository.findOwnedCourse(courseId, tutorId);

  if (courseResult.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Course not found or unauthorized' });
  }

  // Delete enrollments for this course first due to foreign key constraints
  await courseRepository.deleteCourseEnrollments(courseId);
  await courseRepository.deleteCourseReviews(courseId);
  await courseRepository.deleteCourse(courseId);

  return { message: 'Course deleted successfully' };
};

// GET /api/courses/:id
const getCourseById = async (routeParams) => {
  try {
    const result = await courseRepository.findCourseById(routeParams.id);

    if (result.rows.length === 0) {
      throw new ApplicationError('notFound', { message: 'Course not found' });
    }

    const course = result.rows[0];

    const tutorResult = await courseRepository.findTutorProfile(course.tutor_id);

    const tutor = tutorResult.rows[0] || null;

    const enrolledResult = await courseRepository.countEnrolledStudents(course.id);

    return {
      id:             course.id,
      tutor_id:       course.tutor_id,
      title:          course.title,
      subject:        course.subject,
      description:    course.description,
      fee:            course.fee,
      mode:           course.mode,
      location:       course.location,
      schedule:       course.schedule,
      what_you_learn: course.what_you_learn,
      max_students:   course.max_students,
      status:         course.status,
      average_rating: course.average_rating,
      review_count:   course.review_count,
      badge:          course.badge,
      image:          course.image,
      enrolledCount:  parseInt(enrolledResult.rows[0].count),
      tutor_name:           tutor?.full_name           || 'Unknown Tutor',
      tutor_avatar:         tutor?.profile_picture_url || null,
      tutor_bio:            tutor?.description         || '',
      tutor_qualifications: tutor?.degree_title        || '',
      tutor_university:     tutor?.university          || '',
      tutor_experience:     tutor?.experience          || '',
      tutor_medium:         tutor?.medium              || '',
      tutor_subjects:       tutor?.subjects            || [],
      tutor_city:           tutor?.city                || '',
      tutor_is_verified:    tutor?.status === 'active',
      tutor_average_rating: Number(course.average_rating) || 0,
      tutor_total_students: 0,
    };
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    console.error('getCourseById error:', err.message);
    throw err;
  }
};

// GET reviews
const getCourseReviews = async (routeParams) => {
  const result = await courseRepository.listCourseReviews(routeParams.id);

  const reviews = result.rows.map(r => ({
    ...r,
    student: { name: r.student_name || 'Student' },
  }));

  return reviews;
};

// POST review
const addReview = async (payload, routeParams, actor) => {
  const { rating, comment } = payload;
  const courseId = Number(routeParams.id);

  validators.validateReviewRating(rating);

  // Get tutor_id from course
  const courseResult = await courseRepository.findCourseTutor(courseId);

  if (courseResult.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Course not found' });
  }

  const tutorId = courseResult.rows[0].tutor_id;

  const exists = await courseRepository.findStudentEnrollment(actor.id, courseId, 'approved', 'active');

  if (exists.rows.length === 0) {
    throw new ApplicationError('forbidden', { message: 'Must be enrolled' });
  }

  const duplicate = await courseRepository.findStudentReview(actor.id, courseId);

  if (duplicate.rows.length > 0) {
    throw new ApplicationError('conflict', { message: 'You have already reviewed this course' });
  }

  const inserted = await courseRepository.insertReview(actor.id, tutorId, courseId, rating, comment);

  await courseRepository.updateCourseRating(courseId);

  return inserted.rows[0];
};

// PUT /api/courses/:id (Tutor only)
const updateCourse = async (payload, routeParams, actor, uploadFile) => {
  const courseId = routeParams.id;
  const tutorId = actor.id;
  const { title, subject, description, fee, schedule, medium, mode, location, max_students, grade } = payload;

  // Verify course belongs to tutor
  const check = await courseRepository.findOwnedCourse(courseId, tutorId);
  if (check.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Course not found or unauthorized' });
  }

  // The edit form sends a new banner as a `banner` file (multer parses it
  // into req.file — see upload.single('banner') in courseRoutes.js), not
  // as a plain `image` text field, so req.body.image is always empty.
  // Upload the new file if one was attached; otherwise keep whatever
  // image the course already had instead of wiping it out.
  let imageUrl = check.rows[0].image;
  if (uploadFile) {
    imageUrl = await uploadToCloudinary(uploadFile.buffer, 'mentora/ad-banners', uploadFile.originalname);
  }

  // `mode` has a NOT NULL + CHECK(online|offline|both) constraint, but the
  // edit form has no such selector — guard against an absent/invalid value
  // (e.g. a stray "English") by keeping the course's existing mode instead
  // of letting the UPDATE fail or silently corrupt the field.
  const VALID_MODES = ['online', 'offline', 'both'];
  const modeValue = VALID_MODES.includes(mode) ? mode : check.rows[0].mode;

  // The edit form also has no location/max_students fields at all, so
  // these would otherwise be silently wiped to NULL on every save.
  const locationValue = location ?? check.rows[0].location;
  const maxStudentsValue = max_students ?? check.rows[0].max_students;

  const result = await courseRepository.updateCourse({
    title,
    subject,
    description,
    fee,
    schedule: toScheduleJsonb(schedule),
    medium,
    mode: modeValue,
    location: locationValue,
    maxStudents: maxStudentsValue,
    image: imageUrl,
    grade,
    courseId,
    tutorId,
  });

  return result.rows[0];
};

// PATCH /api/courses/:id/financials (Tutor only)
//
// Narrow, additive endpoint for the Revenue Analytics "Class Profitability"
// table — lets a tutor set/update just the fee, days-taught-per-month
// (informational only), and monthly spend/expenses for one of their own
// classes, without touching any of the other course fields the full
// updateCourse endpoint requires (title, subject, schedule, etc).
const updateCourseFinancials = async (payload, routeParams, actor) => {
  const courseId = routeParams.id;
  const tutorId = actor.id;
  const { fee, daysPerMonth, monthlySpend } = payload;

  validators.validateFee(fee);
  validators.validateDaysPerMonth(daysPerMonth);
  validators.validateMonthlySpend(monthlySpend);

  const check = await courseRepository.findOwnedCourseId(courseId, tutorId);
  if (check.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Course not found or unauthorized' });
  }

  const result = await courseRepository.updateCourseFinancials(fee !== undefined && fee !== null && fee !== '' ? Number(fee) : null, daysPerMonth !== undefined && daysPerMonth !== null && daysPerMonth !== '' ? Number(daysPerMonth) : null, monthlySpend !== undefined && monthlySpend !== null && monthlySpend !== '' ? Number(monthlySpend) : null, courseId, tutorId);

  return result.rows[0];
};

// GET /api/courses/stats
const getPlatformStats = async () => {
  const { rows: [stats] } = await courseRepository.getPlatformStatistics('student');
  const totalTutors = Number(stats.tutors);
  const totalStudents = Number(stats.students);

  return {
    totalCourses: Number(stats.courses),
    totalTutors,
    totalStudents,
    totalReviews: Number(stats.reviews),
    activeLearners: '5k+',
    successRate: '98%',
    // Landing page stat cards read these exact field names (src/services/classService.ts getPlatformStats)
    activeTutors: totalTutors,
    studentsEnrolled: totalStudents,
    subjectsAvailable: Number(stats.subjects),
  };
};

module.exports = {
  getCourses,
  getCourseById,
  getCourseReviews,
  addReview,
  createCourse,
  deleteCourse,
  updateCourse,
  updateCourseFinancials,
  getPlatformStats,
};
