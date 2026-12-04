const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/authValidator');
const { EMAIL_OTP_VALIDITY_MS } = require('../constants/email');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const userRepository = require('../repositories/userRepository');
const { generateToken } = require('../utils/jwtHelper');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');
const crypto = require('crypto');
const sendOtpEmail = require('../utils/sendOtpEmail');
const emailVerificationRepository = require('../repositories/emailVerificationRepository');
const {
    loginWithGoogleIdToken,
    verifyGoogleEmailForSignup,
    GoogleAccountNotFoundError,
    GoogleAccountExistsError,
    InvalidRoleError,
} = require('../services/googleAuthService');

// Verifies a signup ticket minted by verifyGoogleEmailForSignup (see
// googleAuthService.js) and returns its decoded payload, or null if the
// ticket is missing/invalid/expired/for the wrong role. Shared by
// registerStudent/registerTutor so a Google-verified signup can skip the
// password entirely while still proving the email was really verified.
const verifySignupTicket = (googleSignupToken, expectedRole) => {
    if (!googleSignupToken) return null;
    try {
        const decoded = jwt.verify(googleSignupToken, process.env.JWT_SECRET);
        if (decoded.purpose !== 'google_signup' || decoded.role !== expectedRole) {
            return null;
        }
        return decoded;
    } catch {
        return null;
    }
};

// Google-linked accounts never log in with a password — generate a random
// unguessable hash purely to satisfy users.password_hash NOT NULL, matching
// the exact same pattern googleAuthService.createUserFromGoogle already uses
// for the login-page's first-time-Google-user path.
const randomPasswordHash = async () => {
    const randomPassword = crypto.randomBytes(32).toString('hex');
    const salt = await bcrypt.genSalt(10);
    return bcrypt.hash(randomPassword, salt);
};

const registerStudent = async (payload) => {
    try {
        let { email, password, fullName, school, age, language, gradeLevel, address, googleSignupToken } = payload;

        const ticket = verifySignupTicket(googleSignupToken, 'student');
        if (googleSignupToken && !ticket) {
            throw new ApplicationError('invalidInput', { message: 'Invalid or expired Google verification. Please verify again.' });
        }
        if (ticket) {
            // The ticket's email is the one Google actually verified — never
            // trust a client-supplied email once a ticket is present.
            email = ticket.email;
            fullName = fullName || ticket.name || email;
        } else {
            validators.requireStudentPassword(password);
        }

        const existingUser = await userRepository.findUserByEmail(email);
        if (existingUser) throw new ApplicationError('invalidInput', { message: 'Email already exists' });

        if (!ticket && !(await emailVerificationRepository.isEmailCurrentlyVerified(email))) {
            throw new ApplicationError('invalidInput', { message: 'Please verify your email address before completing registration.' });
        }

        let passwordHash;
        if (ticket) {
            passwordHash = await randomPasswordHash();
        } else {
            const salt = await bcrypt.genSalt(10);
            passwordHash = await bcrypt.hash(password, salt);
        }

        // Transaction simulation (Ideally use BEGIN/COMMIT via pg client)
        const user = await userRepository.createUserAccount(email, passwordHash, 'student');
        const profile = await userRepository.createStudentProfile(user.id, { fullName, school, age, language, gradeLevel, address });

        // Best-effort cleanup — don't fail a successful registration over this.
        emailVerificationRepository.clearEmailVerification(email).catch((err) =>
            console.warn('[registerStudent] Failed to clear email_verifications row:', err.message)
        );

        return {
            token: generateToken(user.id, user.role),
            user: {
                id: user.id,
                email: user.email,
                role: user.role,
            },
            profile,
        };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[registerStudent] Error:', error.message);
        console.error(error.stack);
        throw new ApplicationError('internal', { message: error.message || 'Server error' });
    }
};

const registerTutor = async (payload, uploadedFiles) => {
    try {
        let {
            email, password, fullName, dob, gender, city, address,
            university, degreeTitle, graduationYear, experience, subjects,
            gradeRange, level, medium, classType, description, googleSignupToken
        } = payload;

        const ticket = verifySignupTicket(googleSignupToken, 'tutor');
        if (googleSignupToken && !ticket) {
            throw new ApplicationError('invalidInput', { message: 'Invalid or expired Google verification. Please verify again.' });
        }
        if (ticket) {
            email = ticket.email;
            fullName = fullName || ticket.name || email;
        }

        // Validate required fields
        validators.requireTutorRegistrationFields(fullName, ticket, email, password);

        const existingUser = await userRepository.findUserByEmail(email);
        if (existingUser) throw new ApplicationError('invalidInput', { message: 'Email already exists' });

        if (!ticket && !(await emailVerificationRepository.isEmailCurrentlyVerified(email))) {
            throw new ApplicationError('invalidInput', { message: 'Please verify your email address before completing registration.' });
        }

        let profilePictureUrl = null;
        let bannerUrl = null;

        if (uploadedFiles && uploadedFiles.profilePicture && uploadedFiles.profilePicture[0]) {
            try {
                profilePictureUrl = await uploadToCloudinary(uploadedFiles.profilePicture[0].buffer, 'mentora/profiles');
            } catch (uploadErr) {
                console.warn('[registerTutor] Profile picture upload failed:', uploadErr.message);
            }
        }

        if (uploadedFiles && uploadedFiles.banner && uploadedFiles.banner[0]) {
            try {
                bannerUrl = await uploadToCloudinary(uploadedFiles.banner[0].buffer, 'mentora/banners');
            } catch (uploadErr) {
                console.warn('[registerTutor] Banner upload failed:', uploadErr.message);
            }
        }

        let passwordHash;
        if (ticket) {
            passwordHash = await randomPasswordHash();
        } else {
            const salt = await bcrypt.genSalt(10);
            passwordHash = await bcrypt.hash(password, salt);
        }

        const user = await userRepository.createUserAccount(email, passwordHash, 'tutor');
        const profile = await userRepository.createTutorProfile(user.id, {
          fullName,
          dob: dob || null,
          gender: gender || null,
          city: city || null,
          email,
          address: address || null,
          profilePictureUrl,
          bannerUrl,
          university: university || null,
          degreeTitle: degreeTitle || null,
          graduationYear: graduationYear || null,
          experience: experience || null,
          subjects: subjects || null,
          gradeRange: gradeRange || null,
          level: level || null,
          medium: medium || null,
          classType: classType || null,
          description: description || null,
        });

        // Best-effort cleanup — don't fail a successful registration over this.
        emailVerificationRepository.clearEmailVerification(email).catch((err) =>
            console.warn('[registerTutor] Failed to clear email_verifications row:', err.message)
        );

        return {
            token: generateToken(user.id, user.role),
            user: {
                id: user.id,
                email: user.email,
                role: user.role,
            },
            profile,
        };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[registerTutor] Error:', error.message);
        console.error(error.stack);
        throw new ApplicationError('internal', { message: error.message || 'Server error' });
    }
};

const loginUser = async (payload) => {
    try {
        const { email, password } = payload;

        console.log('[loginUser] Attempting login for email:', email);

        const user = await userRepository.findUserByEmail(email);
        if (!user) {
            console.log('[loginUser] No user found with email:', email);
            throw new ApplicationError('invalidInput', { message: 'Invalid credentials' });
        }

        console.log('[loginUser] User found, id:', user.id, 'role:', user.role);

        const isMatch = await bcrypt.compare(password, user.password_hash);

        if (!isMatch) {
            throw new ApplicationError('invalidInput', { message: 'Invalid credentials' });
        }

        const fullName = await userRepository.findFullNameByUser(user.id, user.role);

        return {
            token: generateToken(user.id, user.role),
            user: {
                id: user.id,
                email: user.email,
                role: user.role,
                fullName,
            },
        };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[loginUser] Error:', error.message);
        throw new ApplicationError('internal', { message: error.message || 'Server error' });
    }
};

// Google Sign-In: logs in an existing user whose email matches the verified
// Google account. If no account exists and `role` ('student'|'tutor') is
// provided, a new account + minimal profile is created automatically —
// see googleAuthService.js.
const loginWithGoogle = async (payload) => {
    try {
        const { idToken, role } = payload;

        validators.requireGoogleIdToken(idToken);

        const result = await loginWithGoogleIdToken(idToken, role);
        return result;
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        if (error instanceof GoogleAccountNotFoundError) {
            throw new ApplicationError('notFound', { message: error.message });
        }
        if (error instanceof InvalidRoleError) {
            throw new ApplicationError('invalidInput', { message: error.message });
        }
        console.error('[loginWithGoogle] Error:', error.message);
        throw new ApplicationError('unauthorized', { message: 'Google authentication failed' });
    }
};

// Deletes the logged-in user's own account. `req.user` comes from the
// `protect` middleware (decoded JWT payload: { id, role }).
const deleteAccount = async (actor) => {
    try {
        const deleted = await userRepository.deleteUserAccount(actor.id, actor.role);
        if (!deleted) {
            throw new ApplicationError('notFound', { message: 'Account not found' });
        }
        return { message: 'Account deleted successfully' };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[deleteAccount] Error:', error.message);
        throw new ApplicationError('internal', { message: 'Server error' });
    }
};

// Google Sign-UP: identity check only, creates nothing. Used by the "Sign up
// with Google" button on the student/tutor detail forms — on success the
// frontend switches the form into "Google mode" (email locked, password
// fields hidden) and the account is only actually created once that form is
// submitted with the returned googleSignupToken (see registerStudent/
// registerTutor above).
const googleVerifyForSignup = async (payload) => {
    try {
        const { idToken, role } = payload;

        validators.requireGoogleIdToken(idToken);

        const result = await verifyGoogleEmailForSignup(idToken, role);
        return result;
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        if (error instanceof GoogleAccountExistsError) {
            throw new ApplicationError('conflict', { message: error.message });
        }
        if (error instanceof InvalidRoleError) {
            throw new ApplicationError('invalidInput', { message: error.message });
        }
        console.error('[googleVerifyForSignup] Error:', error.message);
        throw new ApplicationError('unauthorized', { message: 'Google verification failed' });
    }
};

const forgotPassword = async (payload) => {
    try {
        const { email } = payload;
        const user = await userRepository.findUserByEmail(email);

        // Always answer the same way whether or not the address is registered —
        // a 404 here would let anyone enumerate which emails have accounts.
        const genericResponse = { message: 'If an account exists for that email, a verification code has been sent.' };

        if (!user) {
            // The response stays deliberately uninformative, but the server log
            // tells the truth so this isn't a silent no-op while developing.
            console.log('[forgotPassword] no account for:', email);
            return genericResponse;
        }

        // Generate a 6-digit OTP
        const otp = crypto.randomInt(0, 1000000).toString().padStart(6, '0');

        // Hash OTP and set expiration
        const resetPasswordToken = crypto.createHash('sha256').update(otp).digest('hex');

        // Expiration: 10 minutes from now
        const resetPasswordExpires = new Date(Date.now() + EMAIL_OTP_VALIDITY_MS);

        // Save to database
        await userRepository.savePasswordResetToken(email, resetPasswordToken, resetPasswordExpires);

        try {
            await sendOtpEmail(user.email, otp);
            return genericResponse;
        } catch (error) {
            if (error instanceof ApplicationError) throw error;
            console.error('[forgotPassword] Error sending email:', error.message);
            await userRepository.savePasswordResetToken(email, null, null);
            throw new ApplicationError('internal', { message: 'Email could not be sent' });
        }

    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[forgotPassword] Error:', error.message);
        throw new ApplicationError('internal', { message: 'Server error' });
    }
};

const resetPassword = async (payload) => {
    try {
        const { email, otp, newPassword } = payload;

        validators.requireEmail(email);

        validators.requireVerificationCode(otp);

        validators.validateResetPassword(newPassword);

        // Hash OTP to compare with DB
        const resetPasswordToken = crypto.createHash('sha256').update(otp).digest('hex');

        const user = await userRepository.findUserByEmailAndResetToken(email, resetPasswordToken);

        if (!user) {
            // Distinguish an aged-out code from a wrong one. A correct-but-expired
            // code isn't a guessing attempt, so it must not count against the
            // attempt limit — otherwise a slow user burns their own valid code.
            const expired = await userRepository.findUserByEmailAndResetTokenIgnoringExpiry(email, resetPasswordToken);
            if (expired) {
                throw new ApplicationError('invalidInput', { message: 'That code has expired. Request a new one and try again.' });
            }

            // Count the miss so a wrong code can't be guessed repeatedly; once
            // the limit is hit the model clears the code outright.
            await userRepository.incrementResetAttempts(email);
            throw new ApplicationError('invalidInput', {
                message: 'That is not the current code. Use the code from the most recent email, or request a new one.',
            });
        }

        // Hash new password
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(newPassword, salt);

        // Update password and clear token
        await userRepository.updatePassword(user.id, passwordHash);

        return { message: 'Password reset successfully' };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[resetPassword] Error:', error.message);
        throw new ApplicationError('internal', { message: 'Server error' });
    }
};

const sendEmailVerification = async (payload) => {
    try {
        const { email } = payload;
        validators.requireEmail(email);

        // Unlike forgotPassword, no anti-enumeration reason to hide this —
        // registerStudent/registerTutor already reveal "Email already exists"
        // at submit time, so surfacing it here too isn't a new leak.
        const existingUser = await userRepository.findUserByEmail(email);
        if (existingUser) {
            throw new ApplicationError('invalidInput', { message: 'An account with this email already exists.' });
        }

        const otp = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
        const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
        const otpExpires = new Date(Date.now() + EMAIL_OTP_VALIDITY_MS);

        await emailVerificationRepository.saveEmailVerificationOtp(email, otpHash, otpExpires);

        try {
            await sendOtpEmail(email, otp, 'verify-email');
            return { message: 'Verification code sent to your email.' };
        } catch (error) {
            if (error instanceof ApplicationError) throw error;
            console.error('[sendEmailVerification] Error sending email:', error.message);
            await emailVerificationRepository.saveEmailVerificationOtp(email, null, null);
            throw new ApplicationError('internal', { message: 'Email could not be sent' });
        }
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[sendEmailVerification] Error:', error.message);
        throw new ApplicationError('internal', { message: 'Server error' });
    }
};

const verifyEmailCode = async (payload) => {
    try {
        const { email, otp } = payload;
        validators.requireEmail(email);
        validators.requireVerificationCode(otp);

        const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
        const record = await emailVerificationRepository.findVerificationByEmailAndOtp(email, otpHash);

        if (!record) {
            const expired = await emailVerificationRepository.findVerificationByEmailAndOtpIgnoringExpiry(email, otpHash);
            if (expired) {
                throw new ApplicationError('invalidInput', { message: 'That code has expired. Request a new one and try again.' });
            }

            await emailVerificationRepository.incrementVerificationAttempts(email);
            throw new ApplicationError('invalidInput', {
                message: 'That is not the current code. Use the code from the most recent email, or request a new one.',
            });
        }

        await emailVerificationRepository.markEmailVerified(email);
        return { message: 'Email verified.', verified: true };
    } catch (error) {
        if (error instanceof ApplicationError) throw error;
        console.error('[verifyEmailCode] Error:', error.message);
        throw new ApplicationError('internal', { message: 'Server error' });
    }
};

module.exports = { registerStudent, registerTutor, loginUser, loginWithGoogle, googleVerifyForSignup, deleteAccount, forgotPassword, resetPassword, sendEmailVerification, verifyEmailCode };
