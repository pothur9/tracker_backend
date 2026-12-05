const express = require('express');
const { schoolSignup, schoolLogin, listSchools, listSchoolsWithStats, mapSchoolToUser, mapSchoolToDriver, listDriversBySchool, schoolOverview, schoolOverviewById, countStudentsByBusBySchoolName, busStatsBySchoolName, updateSchool } = require('../controllers/schoolController');
const { schoolSignupValidator, schoolLoginValidator, mapSchoolValidator } = require('../validators/schoolValidators');
const auth = require('../middleware/auth');
const manage = require('../controllers/manageController');

const router = express.Router();

router.post('/signup', schoolSignupValidator, schoolSignup);
router.post('/login', schoolLoginValidator, schoolLogin);

router.get('/', listSchools);

// Public: List all schools with totals of drivers and students
router.get('/stats', listSchoolsWithStats);

router.get('/by-name/:schoolName/bus/:busNumber/students/count', countStudentsByBusBySchoolName);

// Public: Bus stats (total buses and students per bus) by schoolName
router.get('/by-name/:schoolName/bus-stats', busStatsBySchoolName);

// Map a school to the authenticated user
router.post('/map/user', auth('user'), mapSchoolValidator, mapSchoolToUser);

// Map a school to the authenticated driver
router.post('/map/driver', auth('driver'), mapSchoolValidator, mapSchoolToDriver);

// School overview for authenticated school
router.get('/overview', auth('school'), schoolOverview);

// List drivers for a given school (bus numbers, public)
router.get('/:schoolId/drivers', listDriversBySchool);

// Public: school overview by id
router.get('/:schoolId/overview', schoolOverviewById);

// Update school information
router.put('/:schoolId', updateSchool);

// ---- Self-managed drivers (school token) ----
router.get('/drivers/list', auth('school'), manage.schoolListDrivers);
router.post('/drivers', auth('school'), manage.schoolCreateDriver);
router.patch('/drivers/:driverId', auth('school'), manage.schoolUpdateDriver);
router.delete('/drivers/:driverId', auth('school'), manage.schoolDeleteDriver);

// ---- Self-managed students (school token) ----
router.get('/students', auth('school'), manage.schoolListStudents);
router.post('/students', auth('school'), manage.schoolCreateStudent);
router.patch('/students/:studentId', auth('school'), manage.schoolUpdateStudent);
router.delete('/students/:studentId', auth('school'), manage.schoolDeleteStudent);

// ---- Buses (derived from drivers) ----
router.get('/buses', auth('school'), manage.schoolListBuses);

// School: get their own driver locations (live tracking)
router.get('/drivers/locations', auth('school'), async (req, res) => {
  const schoolId = req.user.id;
  if (!schoolId) return res.status(400).json({ error: 'Invalid school context' });

  try {
    const MDriver = require('../models/mongoose/Driver');
    const MLocation = require('../models/mongoose/Location');
    const MSchool = require('../models/mongoose/School');

    const drivers = await MDriver.find({ schoolId }).lean();
    if (!drivers || drivers.length === 0) {
      return res.json({ schoolId, drivers: [], schoolLocation: null });
    }

    const driverLocations = await Promise.all(
      drivers.map(async (driver) => {
        const location = await MLocation.findOne({ driverId: String(driver._id) })
          .sort({ updatedAtIso: -1 })
          .lean();

        return {
          driverId: String(driver._id),
          name: driver.name,
          phone: driver.phone,
          busNumber: driver.busNumber,
          isSharingLocation: driver.isSharingLocation,
          currentStopIndex: driver.currentStopIndex,
          stops: driver.stops || [],
          location: location ? {
            lat: location.lat,
            lng: location.lng,
            updatedAt: location.updatedAtIso,
          } : null,
        };
      })
    );

    const school = await MSchool.findById(schoolId).lean();
    const schoolLocation = school && school.location && Array.isArray(school.location.coordinates)
      ? { lat: school.location.coordinates[1], lng: school.location.coordinates[0] }
      : null;

    return res.json({
      schoolId,
      schoolLocation,
      drivers: driverLocations,
    });
  } catch (error) {
    console.error('[schoolDriverLocations] Error:', error);
    return res.status(500).json({ error: 'Failed to fetch driver locations' });
  }
});

// School: get their own route history by date
router.get('/route-history', auth('school'), async (req, res) => {
  const schoolId = req.user.id;
  const { date } = req.query; // Expected format: YYYY-MM-DD

  if (!schoolId) return res.status(400).json({ error: 'Invalid school context' });

  try {
    const MTripHistory = require('../models/mongoose/TripHistory');
    const MDriver = require('../models/mongoose/Driver');

    if (!MTripHistory || !MDriver) {
      return res.status(503).json({ error: 'Trip history not available' });
    }

    // Get all drivers for this school
    const drivers = await MDriver.find({ schoolId }).lean();

    // Build date filter
    let dateFilter = {};
    if (date) {
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);
      dateFilter = { startTime: { $gte: startOfDay, $lte: endOfDay } };
    }

    // Get trips for each driver
    const driversWithTrips = await Promise.all(
      drivers.map(async (driver) => {
        const trips = await MTripHistory.find({
          driverId: driver._id,
          ...dateFilter
        }).sort({ startTime: -1 }).lean();

        return {
          driver: {
            _id: driver._id,
            name: driver.name,
            phone: driver.phone,
            busNumber: driver.busNumber,
          },
          trips,
          tripCount: trips.length,
          locationCount: trips.reduce((sum, t) => sum + (t.locations?.length || 0), 0),
        };
      })
    );

    // Summary statistics
    const summary = {
      totalDrivers: drivers.length,
      driversWithTrips: driversWithTrips.filter(d => d.tripCount > 0).length,
      totalTrips: driversWithTrips.reduce((sum, d) => sum + d.tripCount, 0),
      totalLocations: driversWithTrips.reduce((sum, d) => sum + d.locationCount, 0),
    };

    return res.json({
      date: date || 'all',
      drivers: driversWithTrips,
      summary,
    });
  } catch (error) {
    console.error('[School Route History] Error:', error);
    return res.status(500).json({ error: 'Failed to get route history' });
  }
});

module.exports = router;
