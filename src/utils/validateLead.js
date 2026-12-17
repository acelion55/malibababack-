const crypto = require("crypto");
const { FORM_TYPES } = require("../models/Lead");

const PREFIX_MAP = {
  consultation: "CON",
  nursery_partner: "NUR",
  student_program: "STU",
  garden_installation: "INS",
  garden_maintenance: "MNT",
  irrigation_systems: "IRR",
  plant_supply: "SUP",
  newsletter: "NWS",
};

function cleanStr(val, maxLen = 500) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function digitCount(phone) {
  return String(phone || "").replace(/\D/g, "").length;
}

function sanitizeSourcePage(raw) {
  const cleaned = cleanStr(raw, 200) || "/";
  return cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
}

function generateReferenceCode(formType) {
  const prefix = PREFIX_MAP[formType] || "LED";
  const rand = crypto.randomInt(10000, 99999);
  return `MLB-${prefix}-${rand}`;
}

function validateAndNormalizeLead(body) {
  if (!body || typeof body !== "object") {
    return { error: "Invalid request payload." };
  }

  const formType = cleanStr(body.formType, 60);
  if (!FORM_TYPES.includes(formType)) {
    return { error: "Unsupported formType submitted." };
  }

  const sourcePage = sanitizeSourcePage(body.sourcePage);
  const name = cleanStr(body.name, 140);
  const phone = cleanStr(body.phone, 40);
  const email = cleanStr(body.email, 180).toLowerCase();
  const serviceType = cleanStr(body.serviceType, 140);
  const propertyType = cleanStr(body.propertyType, 140);
  const area = cleanStr(body.area, 120);
  const message = cleanStr(body.message, 3000);

  if (formType === "newsletter") {
    if (!email || !isValidEmail(email)) {
      return { error: "Please enter a valid email address to subscribe." };
    }
    return {
      data: {
        referenceCode: generateReferenceCode(formType),
        formType,
        sourcePage,
        status: "new",
        name: name || "Newsletter Subscriber",
        phone,
        email,
        serviceType: "Newsletter Subscription",
        propertyType,
        message,
      },
    };
  }

  if (email && !isValidEmail(email)) {
    return { error: "Please provide a valid email address." };
  }

  if (formType === "nursery_partner") {
    const rawNursery = body.nurseryDetails;
    if (!rawNursery || typeof rawNursery !== "object") {
      return { error: "Nursery details are required." };
    }

    const nurseryName = cleanStr(rawNursery.nurseryName, 160);
    const streetAddress = cleanStr(rawNursery.streetAddress, 300);
    const locality = cleanStr(rawNursery.locality, 120);
    const city = cleanStr(rawNursery.city, 100);
    const pinCode = cleanStr(rawNursery.pinCode, 12);
    const mapLinkRaw = cleanStr(rawNursery.mapLink, 500);
    const nurseryScale = cleanStr(rawNursery.nurseryScale, 120);
    const specialties = Array.isArray(rawNursery.specialties)
      ? rawNursery.specialties
          .map((item) => cleanStr(item, 80))
          .filter(Boolean)
          .slice(0, 15)
      : [];

    if (!nurseryName || !name) {
      return { error: "Please enter both nursery name and owner name." };
    }
    if (digitCount(phone) < 10) {
      return { error: "Please enter a valid 10-digit mobile or WhatsApp number." };
    }
    if (!streetAddress || !locality || !city || !/^\d{6}$/.test(pinCode)) {
      return {
        error:
          "Please provide complete nursery location address, locality, city, and a 6-digit PIN code.",
      };
    }

    let mapLink = "";
    if (mapLinkRaw) {
      if (!/^https?:\/\//i.test(mapLinkRaw)) {
        return { error: "Google Maps link must start with http:// or https://." };
      }
      mapLink = mapLinkRaw;
    }

    return {
      data: {
        referenceCode: generateReferenceCode(formType),
        formType,
        sourcePage,
        status: "new",
        name,
        phone,
        email,
        serviceType: serviceType || "Nursery Partnership",
        propertyType: nurseryScale || "Partner Nursery",
        area: area || locality,
        message,
        nurseryDetails: {
          nurseryName,
          streetAddress,
          locality,
          city,
          pinCode,
          mapLink,
          nurseryScale,
          specialties,
        },
      },
    };
  }

  if (formType === "student_program") {
    const rawStudent =
      body.studentDetails && typeof body.studentDetails === "object"
        ? body.studentDetails
        : {};
    const course = cleanStr(rawStudent.course || serviceType, 120);
    const college = cleanStr(rawStudent.college, 200);
    const currentYear = cleanStr(rawStudent.currentYear || propertyType, 60);
    const city = cleanStr(rawStudent.city || area, 100);
    const resumeFileName = cleanStr(rawStudent.resumeFileName, 180);

    if (!name) {
      return { error: "Please enter your full name." };
    }
    if (digitCount(phone) < 10) {
      return { error: "Please enter a valid 10-digit phone or WhatsApp number." };
    }
    if (!course || !college || !currentYear) {
      return {
        error: "Please fill in your course, current year, and college / university.",
      };
    }

    const summaryMessage =
      message ||
      [
        `${course} (${currentYear})`,
        college,
        city ? `City: ${city}` : "",
        resumeFileName ? `Resume: ${resumeFileName}` : "",
      ]
        .filter(Boolean)
        .join(" · ");

    return {
      data: {
        referenceCode: generateReferenceCode(formType),
        formType,
        sourcePage: sourcePage === "/" ? "/student-program" : sourcePage,
        status: "new",
        name,
        phone,
        email,
        serviceType: course,
        propertyType: currentYear,
        area: city,
        message: summaryMessage,
        studentDetails: {
          course,
          college,
          currentYear,
          city,
          resumeFileName,
        },
      },
    };
  }

  // Standard consultation & service inquiry forms
  if (!name) {
    return { error: "Please enter your name." };
  }
  if (digitCount(phone) < 10) {
    return { error: "Please enter a valid 10-digit phone number." };
  }

  return {
    data: {
      referenceCode: generateReferenceCode(formType),
      formType,
      sourcePage,
      status: "new",
      name,
      phone,
      email,
      serviceType,
      propertyType,
      area,
      message,
    },
  };
}

module.exports = {
  validateAndNormalizeLead,
};
