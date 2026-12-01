const { pool } = require('../config/db');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');

// `courses.schedule` is a jsonb column expected to hold a {day: string[]}
// object, but the tutor "Post Ad"/"Edit Ad" forms still submit a single
// free-text string (e.g. "Saturdays 9AM – 12PM") — a bare string like that
// isn't valid JSON on its own, so Postgres would reject the INSERT/UPDATE
// with a jsonb-cast error. Wrap it as a JSON string scalar instead so the
// write always succeeds; if the value is already valid JSON (a future
// structured {day:[times]} payload), pass it through unchanged.
// NOTE: courses created via the current free-text form will still show an
// unusable schedule to students (same underlying limitation as before) —
// a proper day/time-slot picker for tutors is a separate follow-up.
const toScheduleJsonb = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return JSON.stringify(value);
  try {
    JSON.parse(value);
    return value; // already valid JSON text
  } catch {
    return JSON.stringify(value); // wrap raw text as a JSON string scalar
  }
};

//! GET /api/courses
const getCourses = async (req, res, next) => {
  try {
    const {
      subject, mode, location,
      minRating = 0, maxFee = 99999,
      sortBy = 'rating', page = 1, limit = 6,
      q = '',
    } = req.query;

    const minRatingNum = Number(minRating);
    const maxFeeNum = Number(maxFee);
    const pageNum = Number(page);
    const limitNum = Number(limit);

    let where = [];
    let params = [];
    let index = 1;

    if (q) {
      where.push(`c.title ILIKE $${index++}`);
      params.push(`%${q}%`);
    }

    if (subject) {
      where.push(`c.subject = $${index++}`);
      params.push(subject);
    }

    if (mode) {
      where.push(`c.mode = $${index++}`);
      params.push(mode);
    }

    if (location) {
      where.push(`c.location = $${index++}`);
      params.push(location);
    }

    if (minRatingNum > 0) {
      where.push(`c.average_rating >= $${index++}`);
      params.push(minRatingNum);
    }

    if (maxFeeNum < 99999) {
      where.push(`c.fee <= $${index++}`);
      params.push(maxFeeNum);
    }

    where.push(`c.status = $${index++}`);
    params.push('active');

    if (where.length === 0) {
      where.push("1=1");
    }

    const orderMap = {
      rating: 'average_rating DESC',
      fee_asc: 'fee ASC',
      fee_desc: 'fee DESC',
      reviews: 'review_count DESC',
    };

    const orderBy = orderMap[sortBy] || orderMap.rating;
    const offset = (pageNum - 1) * limitNum;

    // Count
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM courses c WHERE ${where.join(' AND ')}`,
      params
    );

    const total = parseInt(countResult.rows[0].count);

    // Courses with tutor info
    const coursesResult = await pool.query(
      `SELECT c.*, t.full_name as tutor_name
       FROM courses c
       LEFT JOIN tutor_profiles t ON c.tutor_id = t.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY c.${orderBy}
       LIMIT $${index} OFFSET $${index + 1}`,
      [...params, limitNum, offset]
    );

    res.json({
      courses: coursesResult.rows,
      total,
      totalPages: Math.ceil(total / limitNum),
      currentPage: pageNum,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/courses (Tutor only)
const createCourse = async (req, res, next) => {
  try {
    const { title, subject, description, fee, schedule, medium, mode, location, max_students, image, grade } = req.body;

    // Validate required fields (fee === 0 is a legitimate free-course value,
    // so check for missing rather than falsy)
    if (!title || !subject || fee === undefined || fee === null || fee === '') {
      return res.status(400).json({ message: 'Title, subject, and fee are required' });
    }

    const tutorId = req.user.id; // From authMiddleware

    let imageUrl = image || '';
    if (req.file) {
      imageUrl = await uploadToCloudinary(req.file.buffer, 'mentora/course-banners');
    }

    const result = await pool.query(
      `INSERT INTO courses
       (tutor_id, title, subject, description, fee, schedule, mode, location, max_students, status, image, grade, medium, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW()) RETURNING *`,
      [tutorId, title, subject, description, fee, toScheduleJsonb(schedule), mode || 'both', location || 'Remote', max_students || 50, 'active', imageUrl, grade || '', medium || '']
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
};

// DELETE /api/courses/:id (Tutor only)
const deleteCourse = async (req, res, next) => {
  try {
    const courseId = req.params.id;
    const tutorId = req.user.id; // From authMiddleware

    // Verify course belongs to tutor
    const courseResult = await pool.query('SELECT * FROM courses WHERE id = $1 AND tutor_id = $2', [courseId, tutorId]);

    if (courseResult.rows.length === 0) {
      return res.status(404).json({ message: 'Course not found or unauthorized' });
    }

    // Delete enrollments for this course first due to foreign key constraints
    await pool.query('DELETE FROM enrollments WHERE class_id = $1', [courseId]);
    await pool.query('DELETE FROM reviews WHERE course_id = $1', [courseId]);
    await pool.query('DELETE FROM courses WHERE id = $1', [courseId]);

    res.json({ message: 'Course deleted successfully' });
  } catch (err) {
    next(err);
  }
};

// GET /api/courses/:id
const getCourseById = async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT * FROM courses WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Course not found' });
    }

    const course = result.rows[0];

    const tutorResult = await pool.query(
      'SELECT * FROM tutor_profiles WHERE user_id = $1',
      [course.tutor_id]
    );

    const tutor = tutorResult.rows[0] || null;

    const enrolledResult = await pool.query(
      `SELECT COUNT(*) FROM enrollments 
       WHERE class_id = $1 AND status IN ('approved','active')`,
      [course.id]
    );

    res.json({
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
    });
  } catch (err) {
    console.error('getCourseById error:', err.message);
    next(err);
  }
};

//! GET reviews
const getCourseReviews = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        r.*,
        sp.full_name AS student_name
       FROM reviews r
       LEFT JOIN student_profiles sp ON r.student_id = sp.user_id
       WHERE r.course_id = $1
       ORDER BY r."createdAt" DESC`,
      [req.params.id]
    );

    const reviews = result.rows.map(r => ({
      ...r,
      student: { name: r.student_name || 'Student' },
    }));

    res.json(reviews);
  } catch (err) {
    next(err);
  }
};

//! POST review
const addReview = async (req, res, next) => {
  try {
    const { rating, comment } = req.body;
    const courseId = Number(req.params.id);

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be 1-5' });
    }

    // Get tutor_id from course
    const courseResult = await pool.query(
      'SELECT tutor_id FROM courses WHERE id = $1',
      [courseId]
    );

    if (courseResult.rows.length === 0) {
      return res.status(404).json({ message: 'Course not found' });
    }

    const tutorId = courseResult.rows[0].tutor_id;

    const exists = await pool.query(
      'SELECT * FROM enrollments WHERE student_id = $1 AND class_id = $2 AND status IN ($3,$4)',
      [req.user.id, courseId, 'approved', 'active']
    );

    if (exists.rows.length === 0) {
      return res.status(403).json({ message: 'Must be enrolled' });
    }

    const duplicate = await pool.query(
      'SELECT id FROM reviews WHERE student_id = $1 AND course_id = $2',
      [req.user.id, courseId]
    );

    if (duplicate.rows.length > 0) {
      return res.status(409).json({ message: 'You have already reviewed this course' });
    }

    const inserted = await pool.query(
      `INSERT INTO reviews (student_id, tutor_id, course_id, rating, comment, "createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,NOW(),NOW()) RETURNING *`,
      [req.user.id, tutorId, courseId, rating, comment]
    );

    await pool.query(
      `UPDATE courses
       SET average_rating = (SELECT COALESCE(AVG(rating), 0) FROM reviews WHERE course_id = $1),
           review_count = (SELECT COUNT(*) FROM reviews WHERE course_id = $1)
       WHERE id = $1`,
      [courseId]
    );

    res.status(201).json(inserted.rows[0]);
  } catch (err) {
    next(err);
  }
};

// PUT /api/courses/:id (Tutor only)
const updateCourse = async (req, res, next) => {
  try {
    const courseId = req.params.id;
    const tutorId = req.user.id;
    const { title, subject, description, fee, schedule, medium, mode, location, max_students, grade } = req.body;

    // Verify course belongs to tutor
    const check = await pool.query('SELECT * FROM courses WHERE id = $1 AND tutor_id = $2', [courseId, tutorId]);
    if (check.rows.length === 0) {
      return res.status(404).json({ message: 'Course not found or unauthorized' });
    }

    // The edit form sends a new banner as a `banner` file (multer parses it
    // into req.file — see upload.single('banner') in courseRoutes.js), not
    // as a plain `image` text field, so req.body.image is always empty.
    // Upload the new file if one was attached; otherwise keep whatever
    // image the course already had instead of wiping it out.
    let imageUrl = check.rows[0].image;
    if (req.file) {
      imageUrl = await uploadToCloudinary(req.file.buffer, 'mentora/ad-banners', req.file.originalname);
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

    const result = await pool.query(
      `UPDATE courses
       SET title = $1, subject = $2, description = $3, fee = $4, schedule = $5,
           medium = $6, mode = $7, location = $8, max_students = $9, image = $10,
           grade = $11, "updatedAt" = NOW()
       WHERE id = $12 AND tutor_id = $13 RETURNING *`,
      [title, subject, description, fee, toScheduleJsonb(schedule), medium, modeValue, locationValue, maxStudentsValue, imageUrl, grade, courseId, tutorId]
    );

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
};

// PATCH /api/courses/:id/financials (Tutor only)
//
// Narrow, additive endpoint for the Revenue Analytics "Class Profitability"
// table — lets a tutor set/update just the fee, days-taught-per-month
// (informational only), and monthly spend/expenses for one of their own
// classes, without touching any of the other course fields the full
// updateCourse endpoint requires (title, subject, schedule, etc).
const updateCourseFinancials = async (req, res, next) => {
  try {
    const courseId = req.params.id;
    const tutorId = req.user.id;
    const { fee, daysPerMonth, monthlySpend } = req.body;

    if (fee !== undefined && fee !== null && (isNaN(Number(fee)) || Number(fee) < 0)) {
      return res.status(400).json({ message: 'Fee must be a non-negative number' });
    }
    if (daysPerMonth !== undefined && daysPerMonth !== null && daysPerMonth !== '' &&
        (isNaN(Number(daysPerMonth)) || Number(daysPerMonth) < 0 || Number(daysPerMonth) > 31)) {
      return res.status(400).json({ message: 'Days per month must be between 0 and 31' });
    }
    if (monthlySpend !== undefined && monthlySpend !== null && (isNaN(Number(monthlySpend)) || Number(monthlySpend) < 0)) {
      return res.status(400).json({ message: 'Monthly spend must be a non-negative number' });
    }

    const check = await pool.query('SELECT id FROM courses WHERE id = $1 AND tutor_id = $2', [courseId, tutorId]);
    if (check.rows.length === 0) {
      return res.status(404).json({ message: 'Course not found or unauthorized' });
    }

    const result = await pool.query(
      `UPDATE courses
       SET fee = COALESCE($1, fee),
           days_per_month = $2,
           monthly_expenses = COALESCE($3, 0),
           "updatedAt" = NOW()
       WHERE id = $4 AND tutor_id = $5
       RETURNING id, fee, days_per_month AS "daysPerMonth", monthly_expenses AS "monthlyExpenses"`,
      [
        fee !== undefined && fee !== null && fee !== '' ? Number(fee) : null,
        daysPerMonth !== undefined && daysPerMonth !== null && daysPerMonth !== '' ? Number(daysPerMonth) : null,
        monthlySpend !== undefined && monthlySpend !== null && monthlySpend !== '' ? Number(monthlySpend) : null,
        courseId,
        tutorId,
      ]
    );

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
};

// GET /api/courses/stats
const getPlatformStats = async (req, res, next) => {
  try {
    const courseCount = await pool.query('SELECT COUNT(*) FROM courses');
    const tutorCount = await pool.query('SELECT COUNT(*) FROM tutor_profiles');
    const studentCount = await pool.query('SELECT COUNT(*) FROM users WHERE role = $1', ['student']);
    const reviewCount = await pool.query('SELECT COUNT(*) FROM reviews');
    const subjectCount = await pool.query(`SELECT COUNT(DISTINCT subject) FROM courses WHERE status = 'active'`);

    res.json({
      totalCourses: parseInt(courseCount.rows[0].count),
      totalTutors: parseInt(tutorCount.rows[0].count),
      totalStudents: parseInt(studentCount.rows[0].count),
      totalReviews: parseInt(reviewCount.rows[0].count),
      activeLearners: '5k+',
      successRate: '98%',
      // Landing page stat cards read these exact field names (src/services/classService.ts getPlatformStats)
      activeTutors: parseInt(tutorCount.rows[0].count),
      studentsEnrolled: parseInt(studentCount.rows[0].count),
      subjectsAvailable: parseInt(subjectCount.rows[0].count),
    });
  } catch (err) {
    next(err);
  }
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
  toScheduleJsonb,
};