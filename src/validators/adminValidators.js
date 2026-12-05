const { body } = require('express-validator');

const adminLoginValidator = [
  body('email').isEmail().withMessage('Valid email required'),
  body('password').isString().isLength({ min: 6 }).withMessage('password length >= 6'),
];

const adminCreateSchoolValidator = [
  body('schoolName').isString().trim().isLength({ min: 2, max: 100 }).withMessage('School name must be 2-100 characters'),
  body('schoolAddress').isString().trim().isLength({ min: 5, max: 200 }).withMessage('Address must be 5-200 characters'),
  body('district').isString().trim().isLength({ min: 2, max: 60 }).withMessage('District must be 2-60 characters'),
  body('coordinates').optional().isObject(),
  body('coordinates.lat').optional().isFloat({ min: -90, max: 90 }).withMessage('Latitude must be between -90 and 90'),
  body('coordinates.lng').optional().isFloat({ min: -180, max: 180 }).withMessage('Longitude must be between -180 and 180'),
  body('logoUrl').optional({ values: 'falsy' }).isURL().withMessage('logoUrl must be a valid URL'),
  body('phone').isString().trim().matches(/^\d{10}$/).withMessage('Phone must be exactly 10 digits'),
  body('password').isString().isLength({ min: 6, max: 64 }).withMessage('Password must be 6-64 characters'),
  body('agentId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid agent'),
];

const adminUpdateSchoolValidator = [
  body('schoolName').optional().isString(),
  body('schoolAddress').optional().isString(),
  body('coordinates').optional().isObject(),
  body('coordinates.lat').optional().isFloat({ min: -90, max: 90 }),
  body('coordinates.lng').optional().isFloat({ min: -180, max: 180 }),
  body('logoUrl').optional().isURL(),
  body('phone').not().exists().withMessage('phone cannot be updated'),
  body('agentId').optional().isString(),
];

const adminCountStudentsByBusValidator = [
  body('busNumber').optional().isString().notEmpty(),
];

module.exports = { adminLoginValidator, adminCreateSchoolValidator, adminUpdateSchoolValidator, adminCountStudentsByBusValidator };
