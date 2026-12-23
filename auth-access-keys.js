import crypto from 'crypto'

export const DEPARTMENTS = Object.freeze(['CSE', 'CSE (AI & ML)', 'ECE', 'EEE', 'Data Science'])

export const DEPARTMENT_ACCESS_KEY_ENV = Object.freeze({
  CSE: 'DEPARTMENT_ACCESS_KEY_CSE',
  'CSE (AI & ML)': 'DEPARTMENT_ACCESS_KEY_CSE_AI_ML',
  ECE: 'DEPARTMENT_ACCESS_KEY_ECE',
  EEE: 'DEPARTMENT_ACCESS_KEY_EEE',
  'Data Science': 'DEPARTMENT_ACCESS_KEY_DATA_SCIENCE',
})

export const ADMIN_ACCESS_KEY_ENV = 'ADMIN_MASTER_ACCESS_KEY'

const FACULTY_ACCESS_KEY_PREFIX = 'FACULTY_ACCESS_KEY_'
const FACULTY_ACCESS_DEPARTMENT_PREFIX = 'FACULTY_ACCESS_DEPARTMENT_'
const INITIAL_FACULTY_DEPARTMENTS = Object.freeze({
  CSE01: 'CSE',
  CSE02: 'CSE',
  AIML01: 'CSE (AI & ML)',
  ECE01: 'ECE',
  EEE01: 'EEE',
  DS01: 'Data Science',
})

function keysEqual(candidate, expected) {
  if (typeof candidate !== 'string' || candidate.length > 256 || typeof expected !== 'string') return false
  const candidateHash = crypto.createHash('sha256').update(candidate).digest()
  const expectedHash = crypto.createHash('sha256').update(expected).digest()
  return crypto.timingSafeEqual(candidateHash, expectedHash)
}

export function matchesAccessKey(candidate, expected) {
  return Boolean(expected) && keysEqual(candidate, expected)
}

export function matchesDepartmentId(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string') return false
  const normalizedCandidate = candidate.trim().toUpperCase()
  return normalizedCandidate.length > 0
    && normalizedCandidate.length <= 50
    && normalizedCandidate === expected.trim().toUpperCase()
}

export function validateDepartmentAccessKey(candidate, department, env = process.env) {
  const environmentVariable = DEPARTMENT_ACCESS_KEY_ENV[department]
  if (!environmentVariable) return { status: 'invalid' }

  const expected = env[environmentVariable]
  if (typeof expected !== 'string' || !expected || expected.length > 256) {
    return { status: 'unconfigured', environmentVariable }
  }

  const duplicate = Object.entries(DEPARTMENT_ACCESS_KEY_ENV).some(([otherDepartment, otherVariable]) => (
    otherDepartment !== department
    && env[otherVariable]
    && keysEqual(expected, env[otherVariable])
  ))
  if (duplicate) return { status: 'misconfigured', environmentVariable }
  return keysEqual(candidate, expected)
    ? { status: 'matched', environmentVariable }
    : { status: 'invalid', environmentVariable }
}

export function matchFacultyAccessKey(candidate, department, env = process.env) {
  const entries = Object.entries(env)
    .filter(([name, value]) => name.startsWith(FACULTY_ACCESS_KEY_PREFIX) && typeof value === 'string' && value)
    .map(([name, value]) => {
      const suffix = name.slice(FACULTY_ACCESS_KEY_PREFIX.length)
      const configuredDepartment = env[`${FACULTY_ACCESS_DEPARTMENT_PREFIX}${suffix}`]
        || INITIAL_FACULTY_DEPARTMENTS[suffix]
      return { name, value, department: configuredDepartment }
    })
  if (!entries.length) return { status: 'unconfigured' }

  const matches = entries.filter(entry => keysEqual(candidate, entry.value))
  if (!matches.length) return { status: 'invalid' }
  if (matches.length > 1 || matches.some(entry => !DEPARTMENTS.includes(entry.department))) {
    return { status: 'misconfigured' }
  }

  const [match] = matches
  return match.department === department
    ? { status: 'matched', environmentVariable: match.name }
    : { status: 'wrong-department', environmentVariable: match.name }
}
