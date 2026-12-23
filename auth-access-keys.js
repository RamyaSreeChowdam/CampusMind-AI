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

export function hashAccessKey(value) {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export function hashRegistrationAccessKey(value) {
  const pepper = process.env.ACCESS_KEY_HASH_SECRET || process.env.JWT_SECRET || 'campusmind-local-development-access-key-pepper'
  return crypto.createHmac('sha256', pepper).update(value).digest('hex')
}

export function matchesRegistrationAccessKey(candidate, expectedHash) {
  if (typeof candidate !== 'string' || candidate.length > 256
    || typeof expectedHash !== 'string' || !/^[a-f\d]{64}$/i.test(expectedHash)) return false
  const candidateHash = Buffer.from(hashRegistrationAccessKey(candidate), 'hex')
  const expected = Buffer.from(expectedHash, 'hex')
  return crypto.timingSafeEqual(candidateHash, expected)
}

function keysEqual(candidate, expected) {
  return typeof expected === 'string' && matchesRegistrationAccessKey(candidate, hashRegistrationAccessKey(expected))
}

export function matchesAccessKey(candidate, expected) {
  return Boolean(expected) && keysEqual(candidate, expected)
}

export function configuredAccessKeys(env = process.env) {
  const configured = []
  if (env[ADMIN_ACCESS_KEY_ENV]) configured.push({
    keyId: ADMIN_ACCESS_KEY_ENV,
    role: 'admin',
    department: '',
    value: env[ADMIN_ACCESS_KEY_ENV],
    oneTime: false,
  })
  for (const [department, variable] of Object.entries(DEPARTMENT_ACCESS_KEY_ENV)) {
    const value = env[variable]
    if (value) configured.push({
      keyId: variable,
      role: 'department',
      department,
      value,
      oneTime: false,
    })
  }
  for (const [variable, value] of Object.entries(env)) {
    if (!variable.startsWith(FACULTY_ACCESS_KEY_PREFIX) || !value) continue
    const suffix = variable.slice(FACULTY_ACCESS_KEY_PREFIX.length)
    const department = env[`${FACULTY_ACCESS_DEPARTMENT_PREFIX}${suffix}`]
      || INITIAL_FACULTY_DEPARTMENTS[suffix]
    if (!DEPARTMENTS.includes(department)) {
      throw new Error(`Set FACULTY_ACCESS_DEPARTMENT_${suffix} to a supported department`)
    }
    configured.push({
      keyId: variable,
      role: 'faculty',
      department,
      value,
      oneTime: true,
    })
  }
  const hashes = new Set()
  for (const key of configured) {
    if (key.value.length > 256) throw new Error(`${key.keyId} must be no longer than 256 characters`)
    const hash = hashAccessKey(key.value)
    if (hashes.has(hash)) throw new Error('Configured faculty and department access keys must be unique')
    hashes.add(hash)
  }
  return configured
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
