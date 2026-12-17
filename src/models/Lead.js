const mongoose = require("mongoose");

const FORM_TYPES = [
  "consultation",
  "nursery_partner",
  "student_program",
  "garden_installation",
  "garden_maintenance",
  "irrigation_systems",
  "plant_supply",
  "newsletter",
];

const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "converted",
  "archived",
];

const nurseryDetailsSchema = new mongoose.Schema(
  {
    nurseryName: { type: String, trim: true, maxlength: 160 },
    streetAddress: { type: String, trim: true, maxlength: 300 },
    locality: { type: String, trim: true, maxlength: 120 },
    city: { type: String, trim: true, maxlength: 100 },
    pinCode: { type: String, trim: true, maxlength: 12 },
    mapLink: { type: String, trim: true, maxlength: 500 },
    nurseryScale: { type: String, trim: true, maxlength: 120 },
    specialties: { type: [String], default: [] },
  },
  { _id: false }
);

const studentDetailsSchema = new mongoose.Schema(
  {
    course: { type: String, trim: true, maxlength: 120 },
    college: { type: String, trim: true, maxlength: 200 },
    currentYear: { type: String, trim: true, maxlength: 60 },
    city: { type: String, trim: true, maxlength: 100 },
    resumeFileName: { type: String, trim: true, maxlength: 180 },
  },
  { _id: false }
);

const leadSchema = new mongoose.Schema(
  {
    referenceCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    formType: {
      type: String,
      enum: FORM_TYPES,
      required: true,
      index: true,
    },
    sourcePage: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
      index: true,
      default: "/",
    },
    status: {
      type: String,
      enum: LEAD_STATUSES,
      default: "new",
      index: true,
    },
    name: {
      type: String,
      trim: true,
      maxlength: 140,
      default: "",
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 40,
      default: "",
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 180,
      default: "",
    },
    serviceType: {
      type: String,
      trim: true,
      maxlength: 140,
      default: "",
    },
    propertyType: {
      type: String,
      trim: true,
      maxlength: 140,
      default: "",
    },
    area: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
    },
    message: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: "",
    },
    nurseryDetails: {
      type: nurseryDetailsSchema,
      default: undefined,
    },
    studentDetails: {
      type: studentDetailsSchema,
      default: undefined,
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: "",
    },
    statusUpdatedAt: {
      type: Date,
    },
    ipHash: {
      type: String,
      select: false,
    },
    userAgent: {
      type: String,
      maxlength: 300,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

leadSchema.index({ createdAt: -1 });
leadSchema.index({ formType: 1, createdAt: -1 });
leadSchema.index({ status: 1, createdAt: -1 });

const Lead = mongoose.models.Lead || mongoose.model("Lead", leadSchema);

module.exports = {
  Lead,
  FORM_TYPES,
  LEAD_STATUSES,
};
