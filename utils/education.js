// ═══════════════════════════════════════════════════════════════════
//  EDUCATION — worker ki sabse oonchi padhai (adhoori ho tab bhi)
// ═══════════════════════════════════════════════════════════════════
// DB me sirf key jaati hai; app / admin panel apni bhasha me label
// dikhate hain. Naya level jodna ho to yahan, app ke
// `education_levels.dart` aur admin ke `EducationField.jsx` me bhi.
const EDUCATION_LEVELS = [
  'below_10th',
  '12th_pass',
  'diploma',
  'iti',
  'graduate',
  'post_graduate',
];

/**
 * Request ki value ko DB key me badlo.
 *  - '' / null  → null (education hata do)
 *  - valid key  → wahi key
 *  - kuch aur   → undefined (caller 400 de)
 */
function normalizeEducation(value) {
  if (value === null || value === undefined) return null;
  const v = String(value).trim().toLowerCase();
  if (!v) return null;
  return EDUCATION_LEVELS.includes(v) ? v : undefined;
}

module.exports = { EDUCATION_LEVELS, normalizeEducation };
