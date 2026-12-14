const mongoose = require("mongoose");
const { config } = require("./env");

async function connectDatabase() {
  if (!config.mongodbUri) {
    console.warn("[db] Skipping MongoDB connect: MONGODB_URI is empty.");
    return false;
  }

  try {
    await mongoose.connect(config.mongodbUri, {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 10,
    });
    console.log("[db] Connected to MongoDB");
    return true;
  } catch (err) {
    console.error("[db] Initial MongoDB connection failed:", err.message);
    return false;
  }
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

function getDatabaseStateLabel() {
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  return states[mongoose.connection.readyState] || "unknown";
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  isDatabaseReady,
  getDatabaseStateLabel,
};
