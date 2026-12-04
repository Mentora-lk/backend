
function validateProfileFields({ name, phone }) {
  if (!name || !name.trim()) {
    return 'Full name is required';
  }
  if (name.trim().length > 100) {
    return 'Full name is too long';
  }

  if (phone) {
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 9 || phoneDigits.length > 15) {
      return 'Please provide a valid phone number';
    }
  }

  return null;
}

// GET /api/students/profile
// Mirrors tutorController.getProfile — real name/contact/academic info plus
// real teaching... err, learning stats, replacing what used to be a fully
// hardcoded form + fake stat cards on the frontend (fake name, fake index
// number, fake "5 classes / 25 sessions / 4.8★" stats shown for every student).
module.exports = {
  validateProfileFields,
};
