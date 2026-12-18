const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const bcrypt = require("bcryptjs");

const { validateAndNormalizeLead } = require("../src/utils/validateLead");
const { validateBlogPayload } = require("../src/routes/blogs");
const { validateBulkReviewsPayload } = require("../src/routes/reviews");
const {
  generateCloudinarySignature,
  sanitizePublicIdSegment,
} = require("../src/utils/cloudinary");
const {
  resolveHealthUrl,
  pingHealth,
  startHealthKeepAlive,
} = require("../src/utils/keepAlive");
const { config } = require("../src/config/env");
const {
  hashPassword,
  verifyPassword,
  createAdminToken,
  verifyAdminToken,
} = require("../src/utils/auth");
const { Admin } = require("../src/models/Admin");
const { createApp } = require("../src/app");

test("validateAndNormalizeLead validates consultation lead cleanly", () => {
  const res = validateAndNormalizeLead({
    formType: "consultation",
    sourcePage: "/about",
    name: "Priya Sharma",
    phone: "+91 98291 12345",
    serviceType: "Landscape Design",
    propertyType: "Villa",
    area: "Kishangarh Ring Road",
    notes: "",
    message: "Lawn and courtyard trees",
  });
  assert.ok(res.data);
  assert.match(res.data.referenceCode, /^MLB-CON-\d{5}$/);
  assert.equal(res.data.sourcePage, "/about");
  assert.equal(res.data.area, "Kishangarh Ring Road");
  assert.equal(res.data.name, "Priya Sharma");
});

test("validateAndNormalizeLead validates nursery_partner location & PIN code", () => {
  const bad = validateAndNormalizeLead({
    formType: "nursery_partner",
    sourcePage: "/join-us",
    name: "Mahendra Singh",
    phone: "9829122334",
    nurseryDetails: {
      nurseryName: "Aravalli Nursery",
      streetAddress: "Tonk Road",
      locality: "Sanganer",
      city: "Jaipur",
      pinCode: "3020",
    },
  });
  assert.ok(bad.error);

  const ok = validateAndNormalizeLead({
    formType: "nursery_partner",
    sourcePage: "/join-us",
    name: "Mahendra Singh",
    phone: "9829122334",
    nurseryDetails: {
      nurseryName: "Aravalli Nursery",
      streetAddress: "Plot 12, Tonk Road",
      locality: "Sanganer",
      city: "Jaipur",
      pinCode: "302029",
      specialties: ["Flowering Shrubs", "Avenue & Shade Trees"],
    },
  });
  assert.ok(ok.data);
  assert.match(ok.data.referenceCode, /^MLB-NUR-\d{5}$/);
  assert.equal(ok.data.nurseryDetails.pinCode, "302029");
});

test("validateAndNormalizeLead validates newsletter email", () => {
  const bad = validateAndNormalizeLead({
    formType: "newsletter",
    sourcePage: "/blog",
    email: "not-an-email",
  });
  assert.ok(bad.error);

  const ok = validateAndNormalizeLead({
    formType: "newsletter",
    sourcePage: "/blog",
    email: "Gardener@Example.com",
  });
  assert.ok(ok.data);
  assert.equal(ok.data.email, "gardener@example.com");
  assert.match(ok.data.referenceCode, /^MLB-NWS-\d{5}$/);
});

test("Admin password hashing (bcrypt) and JWT roundtrip", async () => {
  const hash = await hashPassword("correct horse battery staple");
  assert.match(hash, /^\$2[aby]\$/);
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);
  assert.equal(await verifyPassword("wrong-password", hash), false);
  assert.equal(await verifyPassword("anything", "not-a-bcrypt-hash"), false);
  assert.equal(await verifyPassword("anything", ""), false);

  const token = createAdminToken({
    id: "64b7f0c2a1b2c3d4e5f6a7b8",
    email: config.adminEmail,
    role: "admin",
  });
  const payload = verifyAdminToken(token);
  assert.ok(payload);
  assert.equal(payload.sub, "64b7f0c2a1b2c3d4e5f6a7b8");
  assert.equal(payload.email, config.adminEmail);
  assert.equal(payload.role, "admin");

  assert.equal(verifyAdminToken(`${token}tampered`), null);
  assert.equal(verifyAdminToken(""), null);
});

test("Express app serves /api/health, /api/admin/login, and guards /api/admin/leads", async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  const originalFindOne = Admin.findOne;
  const originalUpdateOne = Admin.updateOne;
  const fakeAdmin = {
    _id: "64b7f0c2a1b2c3d4e5f6a7b8",
    email: config.adminEmail,
    role: "admin",
    isActive: true,
    passwordHash: bcrypt.hashSync(config.adminPassword, 4),
  };
  Admin.findOne = () => ({ select: async () => fakeAdmin });
  Admin.updateOne = async () => ({ acknowledged: true });

  try {
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, "ok");
    assert.equal(healthJson.service, "malibaba-backend");

    const unauthRes = await fetch(`${base}/api/admin/leads`);
    assert.equal(unauthRes.status, 401);

    const invalidTokenRes = await fetch(`${base}/api/admin/me`, {
      headers: { Authorization: "Bearer not-a-real-jwt" },
    });
    assert.equal(invalidTokenRes.status, 401);

    const badLogin = await fetch(`${base}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: config.adminEmail, password: "wrong" }),
    });
    assert.equal(badLogin.status, 401);

    const okLogin = await fetch(`${base}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: config.adminEmail,
        password: config.adminPassword,
      }),
    });
    assert.equal(okLogin.status, 200);
    const { token, admin } = await okLogin.json();
    assert.ok(token);
    assert.equal(admin.email, config.adminEmail);
    assert.equal(admin.role, "admin");

    const meRes = await fetch(`${base}/api/admin/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    assert.equal(meJson.admin.email, config.adminEmail);
    assert.equal(meJson.admin.id, fakeAdmin._id);

    // Without live DB connected, leads and blogs admin endpoints fail gracefully with 503
    const leadsRes = await fetch(`${base}/api/admin/leads`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(leadsRes.status, 503);

    const blogsUnauthRes = await fetch(`${base}/api/admin/blogs`);
    assert.equal(blogsUnauthRes.status, 401);

    const blogsRes = await fetch(`${base}/api/admin/blogs`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(blogsRes.status, 503);
  } finally {
    Admin.findOne = originalFindOne;
    Admin.updateOne = originalUpdateOne;
    await new Promise((resolve) => server.close(resolve));
  }
});

test("validateBlogPayload parses paragraphs, slug, and validates required fields", () => {
  const bad = validateBlogPayload({ title: "", summary: "x", body: "para" }, false);
  assert.ok(bad.error);

  const ok = validateBlogPayload(
    {
      title: "Terrace Care Tips in Jaipur!",
      category: "Plant Care",
      topicId: "plant-care",
      summary: "Keep rooftop greens thriving in Rajasthan summers.",
      body: "First paragraph here.\n\nSecond paragraph here.",
      readTime: "4 min read",
      featured: true,
      status: "published",
    },
    false
  );
  assert.ok(ok.data);
  assert.equal(ok.data.slug, "terrace-care-tips-in-jaipur");
  assert.deepEqual(ok.data.body, [
    "First paragraph here.",
    "Second paragraph here.",
  ]);
  assert.equal(ok.data.featured, true);
});

test("generateCloudinarySignature produces deterministic SHA-1 signatures", () => {
  const sig = generateCloudinarySignature(
    {
      timestamp: 1700000000,
      folder: "malibaba/uploads",
      public_id: "garden-test",
      file: "ignored",
      api_key: "ignored",
    },
    "my-secret"
  );
  assert.match(sig, /^[a-f0-9]{40}$/);
  assert.equal(sanitizePublicIdSegment("My Garden Photo!.png"), "my-garden-photo");
});

test("Admin media routes require auth and validate upload/delete input", async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const unauth = await fetch(`${base}/api/admin/media`);
    assert.equal(unauth.status, 401);

    const token = createAdminToken(config.adminEmail);
    const badUpload = await fetch(`${base}/api/admin/media/upload`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dataUrl: "not-an-image", fileName: "x.jpg" }),
    });
    assert.equal(badUpload.status, 400);

    const badDelete = await fetch(`${base}/api/admin/media?publicId=other/foo`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(badDelete.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Health keep-alive resolves URLs, pings /api/health, and schedules 15-minute intervals", async () => {
  assert.equal(resolveHealthUrl(8080, ""), "http://127.0.0.1:8080/api/health");
  assert.equal(
    resolveHealthUrl(8080, "https://api.malibaba.in/"),
    "https://api.malibaba.in/api/health"
  );
  assert.equal(
    resolveHealthUrl(8080, "https://api.malibaba.in/api/health"),
    "https://api.malibaba.in/api/health"
  );

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const result = await pingHealth(`http://127.0.0.1:${port}/api/health`, {
      logger: { log: () => {}, warn: () => {} },
    });
    assert.equal(result.ok, true);
    assert.equal(result.status, 200);

    const handle = startHealthKeepAlive({
      enabled: true,
      port,
      intervalMinutes: 15,
      logger: { log: () => {}, warn: () => {} },
    });
    assert.equal(handle.enabled, true);
    assert.equal(handle.intervalMs, 15 * 60 * 1000);
    handle.stop();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("validateBulkReviewsPayload normalizes rows, skips short/duplicate entries, and sets pending status", () => {
  const empty = validateBulkReviewsPayload({ reviews: [] });
  assert.ok(empty.error);

  const res = validateBulkReviewsPayload({
    batchName: "jaipur-batch.xlsx",
    reviews: [
      { text: "Great lawn work by Malibaba in Jaipur!", category: "Landscaping", tag: "Villa" },
      { text: "Great lawn work by Malibaba in Jaipur!", category: "Landscaping" },
      { text: "ok" },
      "Fresh indoor plants delivered from Malibaba nursery Sanganer.",
    ],
  });

  assert.equal(res.error, undefined);
  assert.equal(res.data.length, 2);
  assert.equal(res.skippedDuplicatesInFile, 1);
  assert.equal(res.skippedEmpty, 1);
  assert.equal(res.data[0].status, "pending");
  assert.equal(res.data[0].copiedAt, null);
  assert.equal(res.data[0].batchName, "jaipur-batch.xlsx");
});

test("Admin reviews endpoint requires auth and public review routes mount cleanly", async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const unauth = await fetch(`${base}/api/admin/reviews`);
    assert.equal(unauth.status, 401);

    const token = createAdminToken(config.adminEmail);
    const authedNoDb = await fetch(`${base}/api/admin/reviews`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(authedNoDb.status, 503);

    const nextNoDb = await fetch(`${base}/api/reviews/next`);
    assert.equal(nextNoDb.status, 503);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("validateAndNormalizeLead validates student_program applications cleanly", () => {
  const missingPhone = validateAndNormalizeLead({
    formType: "student_program",
    sourcePage: "/student-program",
    name: "Aman Verma",
    phone: "1234",
    studentDetails: {
      course: "B.Sc Horticulture",
      college: "SKN Agriculture University",
      currentYear: "3rd Year",
      city: "Jaipur",
    },
  });
  assert.ok(missingPhone.error);

  const ok = validateAndNormalizeLead({
    formType: "student_program",
    sourcePage: "/student-program",
    name: "Aman Verma",
    phone: "9829112233",
    studentDetails: {
      course: "B.Sc Horticulture",
      college: "SKN Agriculture University",
      currentYear: "3rd Year",
      city: "Jaipur",
      resumeFileName: "aman-cv.pdf",
    },
  });
  assert.ok(ok.data);
  assert.match(ok.data.referenceCode, /^MLB-STU-\d{5}$/);
  assert.equal(ok.data.sourcePage, "/student-program");
  assert.equal(ok.data.studentDetails.course, "B.Sc Horticulture");
  assert.equal(ok.data.studentDetails.college, "SKN Agriculture University");
});
