// Shared management logic for admin (any school) and school (own scope).
// All handlers assume Mongo (MONGODB_URI) is configured.

const MDriver = require('../models/mongoose/Driver');
const MUser = require('../models/mongoose/User');
const MSchool = require('../models/mongoose/School');
const MLocation = require('../models/mongoose/Location');
const { hashPassword } = require('../utils/crypto');

function requireMongo(req, res) {
  if (!process.env.MONGODB_URI) {
    res.status(500).json({ error: 'MongoDB is not configured on this server' });
    return false;
  }
  return true;
}

// Resolve the school the request targets. Admin passes schoolId in params,
// school role is scoped to its own id from the token.
async function resolveSchool(req, res, schoolId) {
  const school = await MSchool.findById(schoolId).lean();
  if (!school) {
    res.status(404).json({ error: 'School not found' });
    return null;
  }
  return school;
}

const driverFields = 'schoolName schoolId schoolCity name phone busNumber isSharingLocation currentStopIndex';

function mapDriver(d) {
  return {
    id: String(d._id),
    name: d.name,
    phone: d.phone,
    busNumber: d.busNumber,
    schoolName: d.schoolName,
    schoolCity: d.schoolCity,
    schoolId: d.schoolId ? String(d.schoolId) : null,
    isSharingLocation: !!d.isSharingLocation,
  };
}

function mapStudent(u) {
  return {
    id: String(u._id),
    name: u.name,
    fatherName: u.fatherName,
    gender: u.gender,
    phone: u.phone,
    busNumber: u.busNumber,
    class: u.class,
    section: u.section,
    schoolName: u.schoolName,
    schoolId: u.schoolId ? String(u.schoolId) : null,
    stopIndex: u.stopIndex,
  };
}

// ---------- DRIVERS ----------

async function listDrivers(req, res, schoolId) {
  if (!requireMongo(req, res)) return;
  try {
    const docs = await MDriver.find({ schoolId }).sort({ busNumber: 1, name: 1 });
    return res.json(docs.map(mapDriver));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

async function createDriver(req, res, schoolId) {
  if (!requireMongo(req, res)) return;
  const { name, phone, busNumber, schoolCity } = req.body || {};
  if (!name || !phone || !busNumber) {
    return res.status(400).json({ error: 'name, phone and busNumber are required' });
  }
  try {
    const school = await resolveSchool(req, res, schoolId);
    if (!school) return;
    const existing = await MDriver.findOne({ phone });
    if (existing) return res.status(400).json({ error: 'A driver with this phone already exists' });
    const busTaken = await MDriver.findOne({ schoolId, busNumber });
    if (busTaken) {
      return res.status(400).json({ error: `Bus ${busNumber} already has a driver (${busTaken.name})` });
    }
    const doc = await MDriver.create({
      schoolName: school.schoolName,
      schoolId: school._id,
      schoolCity: schoolCity || school.district || 'N/A',
      name,
      phone,
      busNumber,
      role: 'driver',
    });
    return res.status(201).json(mapDriver(doc));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

async function updateDriver(req, res, driverId, expectedSchoolId) {
  if (!requireMongo(req, res)) return;
  const { name, phone, busNumber, isSharingLocation } = req.body || {};
  try {
    const doc = await MDriver.findById(driverId);
    if (!doc) return res.status(404).json({ error: 'Driver not found' });
    if (expectedSchoolId && String(doc.schoolId) !== String(expectedSchoolId)) {
      return res.status(403).json({ error: 'Not allowed' });
    }
    if (name !== undefined) doc.name = name;
    if (phone !== undefined) doc.phone = phone;
    if (busNumber !== undefined) doc.busNumber = busNumber;
    if (isSharingLocation !== undefined) doc.isSharingLocation = !!isSharingLocation;
    await doc.save();
    return res.json(mapDriver(doc));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

async function deleteDriver(req, res, driverId, expectedSchoolId) {
  if (!requireMongo(req, res)) return;
  try {
    const doc = await MDriver.findById(driverId);
    if (!doc) return res.json({ ok: true });
    if (expectedSchoolId && String(doc.schoolId) !== String(expectedSchoolId)) {
      return res.status(403).json({ error: 'Not allowed' });
    }
    await doc.deleteOne();
    return res.json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

// ---------- STUDENTS ----------

async function listStudents(req, res, schoolId) {
  if (!requireMongo(req, res)) return;
  try {
    const { busNumber } = req.query;
    const query = { schoolId };
    if (busNumber) query.busNumber = busNumber;
    const docs = await MUser.find(query).sort({ busNumber: 1, class: 1, section: 1, name: 1 });
    return res.json(docs.map(mapStudent));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

async function createStudent(req, res, schoolId) {
  if (!requireMongo(req, res)) return;
  const { name, fatherName, gender, phone, busNumber, class: studentClass, section, stopIndex } = req.body || {};
  if (!name || !phone || !busNumber || !studentClass || !section) {
    return res.status(400).json({ error: 'name, phone, busNumber, class and section are required' });
  }
  try {
    const school = await resolveSchool(req, res, schoolId);
    if (!school) return;
    const existing = await MUser.findOne({ phone });
    if (existing) return res.status(400).json({ error: 'A student with this phone already exists' });
    const busDriver = await MDriver.findOne({ schoolId, busNumber });
    if (!busDriver) {
      return res.status(400).json({ error: `Bus ${busNumber} does not exist for this school. Create the bus/driver first.` });
    }
    const doc = await MUser.create({
      city: school.district || '',
      schoolName: school.schoolName,
      schoolId: school._id,
      name,
      fatherName: fatherName || '',
      gender: gender || 'other',
      phone,
      busNumber,
      class: studentClass,
      section,
      role: 'user',
      stopIndex: typeof stopIndex === 'number' ? stopIndex : 0,
    });
    return res.status(201).json(mapStudent(doc));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

async function updateStudent(req, res, studentId, expectedSchoolId) {
  if (!requireMongo(req, res)) return;
  const { name, fatherName, gender, phone, busNumber, class: studentClass, section, stopIndex } = req.body || {};
  try {
    const doc = await MUser.findById(studentId);
    if (!doc) return res.status(404).json({ error: 'Student not found' });
    if (expectedSchoolId && String(doc.schoolId) !== String(expectedSchoolId)) {
      return res.status(403).json({ error: 'Not allowed' });
    }
    if (name !== undefined) doc.name = name;
    if (fatherName !== undefined) doc.fatherName = fatherName;
    if (gender !== undefined) doc.gender = gender;
    if (phone !== undefined) doc.phone = phone;
    if (busNumber !== undefined) doc.busNumber = busNumber;
    if (studentClass !== undefined) doc.class = studentClass;
    if (section !== undefined) doc.section = section;
    if (stopIndex !== undefined) doc.stopIndex = stopIndex;
    await doc.save();
    return res.json(mapStudent(doc));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

async function deleteStudent(req, res, studentId, expectedSchoolId) {
  if (!requireMongo(req, res)) return;
  try {
    const doc = await MUser.findById(studentId);
    if (!doc) return res.json({ ok: true });
    if (expectedSchoolId && String(doc.schoolId) !== String(expectedSchoolId)) {
      return res.status(403).json({ error: 'Not allowed' });
    }
    await doc.deleteOne();
    return res.json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

// ---------- BUSES (derived from drivers) ----------

async function listBuses(req, res, schoolId) {
  if (!requireMongo(req, res)) return;
  try {
    const mongoose = require('mongoose');
    const drivers = await MDriver.find({ schoolId }).lean();
    const match = mongoose.isValidObjectId(schoolId)
      ? { schoolId: new mongoose.Types.ObjectId(schoolId) }
      : { schoolId: null };
    const counts = await MUser.aggregate([
      { $match: match },
      { $group: { _id: '$busNumber', count: { $sum: 1 } } },
    ]);
    const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));

    // Latest location per bus
    const buses = await Promise.all(
      drivers.map(async (d) => {
        let location = null;
        try {
          const loc = await MLocation.findOne({ busNumber: d.busNumber }).sort({ updatedAtIso: -1 }).lean();
          if (loc) {
            location = { lat: loc.lat, lng: loc.lng, updatedAt: loc.updatedAtIso };
          }
        } catch { /* ignore */ }
        return {
          busNumber: d.busNumber,
          driver: { id: String(d._id), name: d.name, phone: d.phone },
          studentCount: countMap[d.busNumber] || 0,
          isSharingLocation: !!d.isSharingLocation,
          location,
        };
      })
    );
    return res.json(buses);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

// ---------- SCHOOL PASSWORD RESET (admin only) ----------

async function resetSchoolPassword(req, res, schoolId) {
  if (!requireMongo(req, res)) return;
  const { newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'newPassword (min 6 chars) is required' });
  }
  try {
    const school = await MSchool.findById(schoolId);
    if (!school) return res.status(404).json({ error: 'School not found' });
    school.passwordHash = await hashPassword(newPassword);
    await school.save();
    return res.json({ success: true, message: 'Password updated. The school can now log in with the new password.' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

// ---------- ADMIN WRAPPERS ----------

const adminSchoolId = (req) => req.params.schoolId;

module.exports = {
  // admin: schoolId comes from URL
  adminListDrivers: (req, res) => listDrivers(req, res, adminSchoolId(req)),
  adminCreateDriver: (req, res) => createDriver(req, res, adminSchoolId(req)),
  adminUpdateDriver: (req, res) => updateDriver(req, res, req.params.driverId, null),
  adminDeleteDriver: (req, res) => deleteDriver(req, res, req.params.driverId, null),
  adminListStudents: (req, res) => listStudents(req, res, adminSchoolId(req)),
  adminCreateStudent: (req, res) => createStudent(req, res, adminSchoolId(req)),
  adminUpdateStudent: (req, res) => updateStudent(req, res, req.params.studentId, null),
  adminDeleteStudent: (req, res) => deleteStudent(req, res, req.params.studentId, null),
  adminListBuses: (req, res) => listBuses(req, res, adminSchoolId(req)),
  adminResetSchoolPassword: (req, res) => resetSchoolPassword(req, res, adminSchoolId(req)),

  // school: scope everything to own id from token
  schoolListDrivers: (req, res) => listDrivers(req, res, req.user.id),
  schoolCreateDriver: (req, res) => createDriver(req, res, req.user.id),
  schoolUpdateDriver: (req, res) => updateDriver(req, res, req.params.driverId, req.user.id),
  schoolDeleteDriver: (req, res) => deleteDriver(req, res, req.params.driverId, req.user.id),
  schoolListStudents: (req, res) => listStudents(req, res, req.user.id),
  schoolCreateStudent: (req, res) => createStudent(req, res, req.user.id),
  schoolUpdateStudent: (req, res) => updateStudent(req, res, req.params.studentId, req.user.id),
  schoolDeleteStudent: (req, res) => deleteStudent(req, res, req.params.studentId, req.user.id),
  schoolListBuses: (req, res) => listBuses(req, res, req.user.id),
};
