const express = require('express');
const auth = require('../middleware/auth');
const manage = require('../controllers/manageController');
const { adminLogin, adminCreateSchool, adminListSchools, adminDeleteSchool, adminListSchoolsFull, adminUpdateSchool, adminCountStudentsByBus, adminGetSchoolDriverLocations } = require('../controllers/adminController');
const { adminLoginValidator, adminCreateSchoolValidator, adminUpdateSchoolValidator } = require('../validators/adminValidators');

const router = express.Router();

// Admin login -> returns token with role 'admin'
router.post('/login', adminLoginValidator, adminLogin);

// Admin school management
router.post('/schools', auth('admin'), adminCreateSchoolValidator, adminCreateSchool);
router.get('/schools', auth('admin'), adminListSchools);
router.delete('/schools/:id', auth('admin'), adminDeleteSchool);

// Admin: full school data
router.get('/schools/full', auth('admin'), adminListSchoolsFull);

// Admin: update school (excluding phone)
router.patch('/schools/:id', auth('admin'), adminUpdateSchoolValidator, adminUpdateSchool);

// Admin: count students under a particular bus for a given school
router.get('/schools/:id/buses/:busNumber/students/count', adminCountStudentsByBus);

// Admin: get all driver locations for a particular school
router.get('/schools/:schoolId/drivers/locations', auth('admin'), adminGetSchoolDriverLocations);

// Admin: get route history for all drivers in a school by date
router.get('/schools/:schoolId/route-history', auth('admin'), async (req, res) => {
  const { getSchoolRouteHistoryByDate } = require('../controllers/tripHistoryController');
  return getSchoolRouteHistoryByDate(req, res);
});

// Admin: get route history for a specific driver by date
router.get('/drivers/:driverId/route-history', auth('admin'), async (req, res) => {
  const { getDriverRouteHistoryByDate } = require('../controllers/tripHistoryController');
  return getDriverRouteHistoryByDate(req, res);
});

// ---- Drivers (per school) ----
router.get('/schools/:schoolId/drivers', auth('admin'), manage.adminListDrivers);
router.post('/schools/:schoolId/drivers', auth('admin'), manage.adminCreateDriver);
router.patch('/drivers/:driverId', auth('admin'), manage.adminUpdateDriver);
router.delete('/drivers/:driverId', auth('admin'), manage.adminDeleteDriver);

// ---- Students (per school) ----
router.get('/schools/:schoolId/students', auth('admin'), manage.adminListStudents);
router.post('/schools/:schoolId/students', auth('admin'), manage.adminCreateStudent);
router.patch('/students/:studentId', auth('admin'), manage.adminUpdateStudent);
router.delete('/students/:studentId', auth('admin'), manage.adminDeleteStudent);

// ---- Buses (per school, derived from drivers) ----
router.get('/schools/:schoolId/buses', auth('admin'), manage.adminListBuses);

// ---- Reset a school's password (admin only) ----
router.post('/schools/:schoolId/reset-password', auth('admin'), manage.adminResetSchoolPassword);

module.exports = router;
