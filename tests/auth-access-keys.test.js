import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ADMIN_ACCESS_KEY_ENV,
  DEPARTMENT_ACCESS_KEY_ENV,
  DEPARTMENTS,
  configuredAccessKeys,
  matchFacultyAccessKey,
  matchesAccessKey,
  matchesDepartmentId,
  validateDepartmentAccessKey,
} from '../auth-access-keys.js'

const departmentKeys = {
  DEPARTMENT_ACCESS_KEY_CSE: 'test-department-key-cse',
  DEPARTMENT_ACCESS_KEY_CSE_AI_ML: 'test-department-key-ai-ml',
  DEPARTMENT_ACCESS_KEY_ECE: 'test-department-key-ece',
  DEPARTMENT_ACCESS_KEY_EEE: 'test-department-key-eee',
  DEPARTMENT_ACCESS_KEY_DATA_SCIENCE: 'test-department-key-data',
}

const facultyKeys = {
  FACULTY_ACCESS_KEY_CSE01: 'test-faculty-key-cse-01',
  FACULTY_ACCESS_KEY_CSE02: 'test-faculty-key-cse-02',
  FACULTY_ACCESS_KEY_AIML01: 'test-faculty-key-ai-ml-01',
  FACULTY_ACCESS_KEY_ECE01: 'test-faculty-key-ece-01',
  FACULTY_ACCESS_KEY_EEE01: 'test-faculty-key-eee-01',
  FACULTY_ACCESS_KEY_DS01: 'test-faculty-key-data-01',
}

test('administrator key uses its own configured variable', () => {
  const env = { [ADMIN_ACCESS_KEY_ENV]: 'test-admin-key', ...departmentKeys, ...facultyKeys }
  const adminKey = configuredAccessKeys(env).find(key => key.role === 'admin')
  assert.equal(adminKey.keyId, ADMIN_ACCESS_KEY_ENV)
  assert.equal(adminKey.department, '')
  assert.equal(matchesAccessKey('test-admin-key', env[ADMIN_ACCESS_KEY_ENV]), true)
  assert.equal(matchesAccessKey(departmentKeys.DEPARTMENT_ACCESS_KEY_CSE, env[ADMIN_ACCESS_KEY_ENV]), false)
})

test('department keys match only their configured department', () => {
  const env = { ...departmentKeys }
  for (const [department, variable] of Object.entries(DEPARTMENT_ACCESS_KEY_ENV)) {
    assert.equal(validateDepartmentAccessKey(env[variable], department, env).status, 'matched')
    const otherDepartment = DEPARTMENTS.find(item => item !== department)
    assert.equal(validateDepartmentAccessKey(env[variable], otherDepartment, env).status, 'invalid')
  }
  assert.equal(validateDepartmentAccessKey('wrong', 'CSE', env).status, 'invalid')
})

test('faculty keys are department-bound and reject cross-department use', () => {
  const env = { ...facultyKeys }
  const cases = [
    [facultyKeys.FACULTY_ACCESS_KEY_CSE01, 'CSE'],
    [facultyKeys.FACULTY_ACCESS_KEY_CSE02, 'CSE'],
    [facultyKeys.FACULTY_ACCESS_KEY_AIML01, 'CSE (AI & ML)'],
    [facultyKeys.FACULTY_ACCESS_KEY_ECE01, 'ECE'],
    [facultyKeys.FACULTY_ACCESS_KEY_EEE01, 'EEE'],
    [facultyKeys.FACULTY_ACCESS_KEY_DS01, 'Data Science'],
  ]
  for (const [key, department] of cases) {
    assert.equal(matchFacultyAccessKey(key, department, env).status, 'matched')
    const otherDepartment = DEPARTMENTS.find(item => item !== department)
    assert.equal(matchFacultyAccessKey(key, otherDepartment, env).status, 'wrong-department')
  }
  assert.equal(matchFacultyAccessKey('invalid', 'CSE', env).status, 'invalid')
})

test('additional faculty keys can declare their department through environment', () => {
  const env = {
    FACULTY_ACCESS_KEY_CSE03: 'test-extra-faculty-key-cse-03',
    FACULTY_ACCESS_DEPARTMENT_CSE03: 'CSE',
  }
  assert.equal(matchFacultyAccessKey('test-extra-faculty-key-cse-03', 'CSE', env).status, 'matched')
})

test('missing and duplicate department configuration fails closed', () => {
  assert.equal(validateDepartmentAccessKey(departmentKeys.DEPARTMENT_ACCESS_KEY_CSE, 'CSE', {}).status, 'unconfigured')
  assert.equal(validateDepartmentAccessKey('same', 'CSE', {
    DEPARTMENT_ACCESS_KEY_CSE: 'same',
    DEPARTMENT_ACCESS_KEY_ECE: 'same',
  }).status, 'misconfigured')
})

test('department ID comparison is required, case-insensitive, and bounded', () => {
  assert.equal(matchesDepartmentId('ece01', 'ECE01'), true)
  assert.equal(matchesDepartmentId('', 'ECE01'), false)
  assert.equal(matchesDepartmentId('ECE02', 'ECE01'), false)
  assert.equal(matchesDepartmentId('A'.repeat(51), 'A'.repeat(51)), false)
})
