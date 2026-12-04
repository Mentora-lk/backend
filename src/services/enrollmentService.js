const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/enrollmentValidator');
const enrollmentRepository = require('../repositories/enrollmentRepository');
const sendEmail = require('../utils/sendEmail');
const enrollmentEmailTemplate = require('../utils/enrollmentEmailTemplate');
const enrollmentStatusEmailTemplate = require('../utils/enrollmentStatusEmailTemplate');
const { createNotification } = require('./notificationService');

// POST /api/enrollments
const createEnrollment = async (payload, actor, io) => {
  const {
    classId,
    fullName,
    email,
    phone,
    school,
    grade,
    message,
    preferredMode,
    selectedDay,
    selectedTime,
  } = payload;

  validators.requireEnrollmentCourse(classId);

  validators.validateEnrollmentFields({ fullName, email, phone, grade, selectedDay, selectedTime });

  // Use authenticated user's ID, fallback to 1 if not authenticated
  const studentId = actor?.id || 1;

  // Check course exists
  const courseResult = await enrollmentRepository.findCourseById(classId);

  if (courseResult.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Course not found' });
  }

  const course = courseResult.rows[0];

  if (course.status !== 'active') {
    throw new ApplicationError('invalidInput', { message: 'This course is not accepting enrollments' });
  }

  // Block re-enrollment with the same tutor (any of their classes) while a
  // request is pending or already accepted. Only 'rejected'/'cancelled'
  // enrollments leave the student free to re-apply.
  const existingResult = await enrollmentRepository.findOpenTutorEnrollments(studentId, course.tutor_id);

  if (existingResult.rows.length > 0) {
    const existingStatus = existingResult.rows[0].status;
    const message = existingStatus === 'approved' || existingStatus === 'active'
      ? 'You are already enrolled with this tutor'
      : 'You already have a pending request with this tutor';
    throw new ApplicationError('conflict', { message });
  }

  // Check max students
  const enrolledResult = await enrollmentRepository.countEnrolledStudents(classId);

  const enrolledCount = parseInt(enrolledResult.rows[0].count);

  if (enrolledCount >= course.max_students) {
    throw new ApplicationError('invalidInput', { message: 'This class is full' });
  }

  //! Create enrollment
  const bookingResult = await enrollmentRepository.insertEnrollment({
    studentId,
    courseId: classId,
    status: 'requested',
    fullName,
    email,
    phone,
    school: school || null,
    grade,
    message: message || null,
    preferredMode: preferredMode || course.mode,
    selectedDay,
    selectedTime,
  });

  const enrollment = bookingResult.rows[0];

  // ── Notify tutor in-app (real-time via socket + persisted row) ─────────
  try {
    await createNotification({
      io,
      userId: course.tutor_id,
      type: 'enrollment_request',
      title: 'New enrollment request',
      body: `${fullName} requested to join "${course.title}"`,
      related: { related_enrollment_id: enrollment.id },
    });
  } catch (notifErr) {
    // A notification failure must not fail the enrollment request itself.
    console.warn('⚠️ Notification creation failed:', notifErr.message);
  }

  // Tell the tutor's Requests page in real time so a new request appears
  // without a manual refresh — mirrors 'new_membership_request' on the
  // community side. Payload is deliberately minimal (the row's exact
  // display shape — avatar color, "X mins ago" text, etc. — is computed
  // server-side in tutorService.getTutorRequests()); the frontend just
  // refetches on this signal rather than duplicating that formatting here.

  if (io) {
    io.to(`user:${course.tutor_id}`).emit('new_enrollment_request', { enrollmentId: enrollment.id });
  }

  // ── Send email notification to tutor ──────────────────────────────────
  try {
    // Get course info and tutor email/name from tutor_profiles table
    const courseResult = await enrollmentRepository.findCourseTutorContact(classId);

    if (courseResult.rows.length > 0) {
      const { title, tutor_email, tutor_name } = courseResult.rows[0];

      if (tutor_email) {
        // Build HTML email using template
        const html = enrollmentEmailTemplate({
          tutorName:      tutor_name      || 'Tutor',
          studentName:    fullName,
          courseName:     title,
          selectedDay,
          selectedTime,
          preferredMode:  preferredMode   || 'online',
          studentMessage: message         || null,
        });

        // Send using sendEmail helper
        await sendEmail({
          email:   tutor_email,
          subject: `📚 New Enrollment Request — ${title}`,
          message: 'You have a new enrollment request on Mentora.lk', // plain text fallback
          html,
        });

        console.log(`✅ Enrollment email sent to: ${tutor_email}`);
      } else {
        console.warn(`⚠️ Tutor email not found for course: ${classId}`);
      }
    }
  } catch (emailErr) {
    // Email failure does NOT fail the enrollment transaction
    console.warn('⚠️ Email notification failed:', emailErr.message);
  }

  return {
    message: 'Enrollment request submitted successfully',
    enrollment,
  };
};

// GET /api/enrollments/mine
const getMyEnrollments = async (filters, actor) => {
  const { status } = filters;
  const result = await enrollmentRepository.listStudentEnrollments(actor.id, status);
  return result.rows;
};

// GET /api/enrollments/schedule
const getMySchedule = async (actor) => {
  const result = await enrollmentRepository.listStudentSchedule(actor.id);

  // Shape for schedule page
  const sessions = result.rows.map(row => ({
    enrollmentId: row.enrollment_id,
    courseId: row.course_id,
    title: row.title,
    subject: row.subject,
    tutor: row.tutor_name,
    mode: row.preferred_mode || row.mode,
    location: row.location,
    selectedDay: row.selected_day,
    selectedTime: row.selected_time,
    schedule: row.schedule,
  }));

  return sessions;
};

// PATCH /api/enrollments/:id
const updateEnrollmentStatus = async (payload, routeParams, io) => {
  const { status } = payload;

  validators.validateEnrollmentStatus(status);

  const existingResult = await enrollmentRepository.findEnrollmentById(routeParams.id);

  if (existingResult.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Enrollment not found' });
  }

  const updateResult = await enrollmentRepository.updateEnrollmentStatus(status, routeParams.id);

  const enrollment = updateResult.rows[0];

  // ── Notify the student when a tutor makes a decision ──────────────────
  if (status === 'approved' || status === 'rejected') {
    try {
      const courseResult = await enrollmentRepository.findCourseAndTutorName(enrollment.class_id);

      if (courseResult.rows.length > 0 && enrollment.email) {
        const { title, tutor_name } = courseResult.rows[0];

        const html = enrollmentStatusEmailTemplate({
          studentName: enrollment.full_name,
          courseName: title,
          tutorName: tutor_name,
          status,
          selectedDay: enrollment.selected_day,
          selectedTime: enrollment.selected_time,
        });

        await sendEmail({
          email: enrollment.email,
          subject: status === 'approved'
            ? `🎉 You're in! Enrollment approved — ${title}`
            : `Update on your enrollment — ${title}`,
          message: `Your enrollment for ${title} has been ${status}.`,
          html,
        });

        console.log(`✅ Enrollment status email sent to: ${enrollment.email}`);
      }
    } catch (emailErr) {
      // Email failure does NOT fail the status update
      console.warn('⚠️ Enrollment status email failed:', emailErr.message);
    }
  }

  // ── Push a live update to the student's dashboard ──────────────────────

  if (io) {
    io.to(`user:${enrollment.student_id}`).emit('enrollment_status_updated', enrollment);
  }

  // ── Notify student in-app (real-time via socket + persisted row) ───────
  if (status === 'approved' || status === 'rejected') {
    try {
      const courseResult = await enrollmentRepository.findCourseTitle(enrollment.class_id);
      const courseTitle = courseResult.rows[0]?.title || 'the class';
      await createNotification({
        io,
        userId: enrollment.student_id,
        type: 'enrollment_status',
        title: status === 'approved' ? 'Enrollment approved' : 'Enrollment rejected',
        body:
          status === 'approved'
            ? `Your request to join "${courseTitle}" was approved`
            : `Your request to join "${courseTitle}" was rejected`,
        related: { related_enrollment_id: enrollment.id },
      });
    } catch (notifErr) {
      console.warn('⚠️ Notification creation failed:', notifErr.message);
    }
  }

  return {
    message: `Enrollment ${status}`,
    enrollment,
  };
};

// DELETE /api/enrollments/:id
const deleteEnrollment = async (routeParams, actor, io) => {
  // Use authenticated user's ID
  const studentId = actor.id;

  const existingResult = await enrollmentRepository.findEnrollmentWithTutor(routeParams.id);

  if (existingResult.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Enrollment not found' });
  }

  const enrollment = existingResult.rows[0];

  if (enrollment.student_id !== studentId) {
    throw new ApplicationError('forbidden', { message: 'Not your enrollment' });
  }

  await enrollmentRepository.deleteEnrollment(routeParams.id);

  // Tell the tutor's Requests page in real time so a cancelled request
  // disappears from their list/badge immediately instead of only on
  // their next manual refresh.

  if (io) {
    io.to(`user:${enrollment.tutor_id}`).emit('enrollment_cancelled', {
      enrollmentId: enrollment.id,
    });
  }

  return { message: 'Enrollment removed' };
};

// GET /api/enrollments/:id
const getEnrollmentById = async (routeParams, actor) => {
  const enrollment = await enrollmentRepository.findEnrollmentWithCourse(routeParams.id);

  if (!enrollment) {
    throw new ApplicationError('notFound', { message: 'Enrollment not found' });
  }

  if (enrollment.student_id !== actor.id) {
    throw new ApplicationError('forbidden', { message: 'Not your enrollment' });
  }

  return enrollment;
};

// PUT /api/enrollments/:id — edit content fields (not status) while still 'requested'
const updateEnrollmentDetails = async (payload, routeParams, actor) => {
  const studentId = actor.id;
  const { id } = routeParams;
  const {
    fullName,
    email,
    phone,
    school,
    grade,
    message,
    preferredMode,
    selectedDay,
    selectedTime,
  } = payload;

  validators.validateEnrollmentFields({ fullName, email, phone, grade, selectedDay, selectedTime });

  const existingResult = await enrollmentRepository.findEnrollmentById(id);

  if (existingResult.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Enrollment not found' });
  }

  const enrollment = existingResult.rows[0];

  if (enrollment.student_id !== studentId) {
    throw new ApplicationError('forbidden', { message: 'Not your enrollment' });
  }

  if (enrollment.status !== 'requested') {
    throw new ApplicationError('invalidInput', { message: 'This enrollment can no longer be edited' });
  }

  // status re-checked in the WHERE clause to guard against a tutor acting
  // on the enrollment between the check above and this write
  const updateResult = await enrollmentRepository.updatePendingEnrollment({
    fullName,
    email,
    phone,
    school: school || null,
    grade,
    message: message || null,
    preferredMode: preferredMode || enrollment.preferred_mode,
    selectedDay,
    selectedTime,
    enrollmentId: id,
    studentId,
  });

  if (updateResult.rows.length === 0) {
    throw new ApplicationError('conflict', { message: 'Enrollment status changed, please refresh and try again' });
  }

  const updatedEnrollment = await enrollmentRepository.findEnrollmentWithCourse(id);

  return {
    message: 'Enrollment updated successfully',
    enrollment: updatedEnrollment,
  };
};

const testEnrollmentEmail = async (payload) => {
  try {
    const { email } = payload;
    validators.requireTestEmailRecipient(email);

    const html = enrollmentEmailTemplate({
      tutorName:      'Test Tutor',
      studentName:    'John Doe (Postman Test)',
      courseName:     'Advanced Mathematics',
      selectedDay:    'Monday',
      selectedTime:   '10:00 AM',
      preferredMode:  'online',
      studentMessage: 'Hello, this is a test enrollment request sent via Postman.',
    });

    await sendEmail({
      email:   email,
      subject: '📚 [TEST] New Enrollment Request — Advanced Mathematics',
      message: 'You have a new test enrollment request on Mentora.lk',
      html,
    });

    return {
      success: true,
      message: `Test email successfully sent to ${email}`,
    };
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    throw new ApplicationError('internal', {
      success: false,
      message: 'Email sending failed',
      error: err.message,
    });
  }
};

module.exports = {
  createEnrollment,
  getMyEnrollments,
  getMySchedule,
  getEnrollmentById,
  updateEnrollmentStatus,
  updateEnrollmentDetails,
  deleteEnrollment,
  testEnrollmentEmail,
};
