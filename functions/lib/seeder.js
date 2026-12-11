"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedDemoData = void 0;
exports.buildDemoData = buildDemoData;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const functions = __importStar(require("firebase-functions"));
function buildDemoData() {
    const recruiter = {
        email: "demo_recruiter@presift.app",
        credits: 5,
        companyName: "Acme Corp (Demo)",
        vatId: "DE123456789",
        totalSpent: 40,
        totalPurchased: 13,
        role: "recruiter",
    };
    const adminUser = {
        email: "prokopios@presift.app",
        credits: 999,
        companyName: "PreSift Admin",
        vatId: "",
        totalSpent: 0,
        totalPurchased: 0,
        role: "admin",
    };
    const assessments = [
        { active: true, roleTitle: "Senior Frontend Engineer" },
        { active: true, roleTitle: "Backend Developer" },
        { active: true, roleTitle: "Product Designer" },
    ];
    // Demo rows only (emulator). Scores are IPIP-EI facet means on the 1-5 answer
    // scale plus a smile accuracy, mirroring the real persisted shape. No fit
    // badge: the product issues profiles, not verdicts.
    const score = (level) => {
        const facet = (n) => ({ mean: Math.max(1, Math.min(5, level + n * 0.1)), count: 4 });
        return {
            ipip: {
                form: "IPIP-EI-24-GR-v1.1",
                facets: {
                    PROS: { code: "PROS", ...facet(0), items: ["IPIP-EI-01", "IPIP-EI-02", "IPIP-EI-03", "IPIP-EI-04"] },
                    CARE: { code: "CARE", ...facet(0.2), items: ["IPIP-EI-05", "IPIP-EI-06", "IPIP-EI-07", "IPIP-EI-08"] },
                    JOY: { code: "JOY", ...facet(0.1), items: ["IPIP-EI-09", "IPIP-EI-10", "IPIP-EI-11"] },
                    DIST: { code: "DIST", ...facet(-0.2), items: ["IPIP-EI-12", "IPIP-EI-13", "IPIP-EI-14"] },
                    POSEX: { code: "POSEX", ...facet(-0.1), items: ["IPIP-EI-15", "IPIP-EI-16", "IPIP-EI-17"] },
                    NEGEX: { code: "NEGEX", ...facet(-0.3), items: ["IPIP-EI-18", "IPIP-EI-19", "IPIP-EI-20"] },
                    EBDM: { code: "EBDM", ...facet(0), items: ["IPIP-EI-21", "IPIP-EI-22", "IPIP-EI-23", "IPIP-EI-24"] },
                },
                directionalMean: level,
                answered: 24,
                expected: 24,
                scaleMin: 1,
                scaleMax: 5,
                ranked: false,
            },
            smile: { accuracy: Math.max(0, Math.min(1, level / 5)), correct: Math.round(level * 4), total: 20, trials: 20 },
        };
    };
    const now = new Date().toISOString();
    const candidates = [
        // high profile
        { name: "Alice Strong", appliedRole: "Senior Frontend Engineer", status: "Completed", completionDate: now, duration: 1800, isLocked: false, email: "alice@example.com", integrityEvents: [], fitBadge: null, scoreResult: score(5) },
        { name: "Bob Stronger", appliedRole: "Backend Developer", status: "Completed", completionDate: now, duration: 2000, isLocked: false, email: "bob@example.com", integrityEvents: [], fitBadge: null, scoreResult: score(4.8) },
        // mid profile
        { name: "Charlie Conditional", appliedRole: "Product Designer", status: "Completed", completionDate: now, duration: 1500, isLocked: false, email: "charlie@example.com", integrityEvents: [], fitBadge: null, scoreResult: score(4) },
        { name: "Dave Conditional", appliedRole: "Senior Frontend Engineer", status: "Completed", completionDate: now, duration: 1600, isLocked: false, email: "dave@example.com", integrityEvents: [], fitBadge: null, scoreResult: score(3.8) },
        { name: "Eve Conditional", appliedRole: "Backend Developer", status: "Completed", completionDate: now, duration: 1700, isLocked: false, email: "eve@example.com", integrityEvents: [], fitBadge: null, scoreResult: score(3.4) },
        // low profile
        { name: "Grace Low", appliedRole: "Product Designer", status: "Completed", completionDate: now, duration: 1900, isLocked: false, email: "grace@example.com", integrityEvents: [], fitBadge: null, scoreResult: score(2) },
        { name: "Ivan Low", appliedRole: "Backend Developer", status: "Completed", completionDate: now, duration: 2100, isLocked: false, email: "ivan@example.com", integrityEvents: [], fitBadge: null, scoreResult: score(1.8) },
        // 1x 🔒 Paywall/Locked
        { name: "Frank Pending", appliedRole: "Senior Frontend Engineer", status: "Pending", completionDate: now, duration: 0, isLocked: true, email: "frank@example.com", integrityEvents: [], fitBadge: null, scoreResult: score(3) },
        // 1x ⚠️ Integrity Flag
        { name: "Harry Flag", appliedRole: "Senior Frontend Engineer", status: "Completed", completionDate: now, duration: 1850, isLocked: false, email: "harry@example.com", integrityEvents: [{ type: "blur", at: Date.now() - 10000 }, { type: "blur", at: Date.now() - 5000 }, { type: "blur", at: Date.now() - 1000 }], fitBadge: null, scoreResult: score(2.4) },
    ];
    return { recruiter, adminUser, assessments, candidates };
}
exports.seedDemoData = functions.https.onCall(async (_data, _context) => {
    // Destructive seeder: it batch-deletes every candidate for demo_recruiter
    // before writing demo rows. It must NEVER be able to run against production,
    // so refuse to execute unless running inside the local Firestore emulator.
    if (process.env.FUNCTIONS_EMULATOR !== "true") {
        throw new functions.https.HttpsError("failed-precondition", "seedDemoData is disabled outside the local emulator.");
    }
    const db = admin.firestore();
    const demo = buildDemoData();
    const recruiterId = "demo_recruiter";
    await db.collection("users").doc(recruiterId).set(demo.recruiter);
    await db.collection("users").doc("admin_prokopios").set(demo.adminUser);
    const batch = db.batch();
    demo.assessments.forEach((a, i) => {
        const docRef = db.collection("assessments").doc(`demo_assessment_${i}`);
        batch.set(docRef, { ...a, recruiterId, createdAt: firestore_1.FieldValue.serverTimestamp() });
    });
    const oldCandidates = await db.collection("candidates").where("recruiterId", "==", recruiterId).get();
    oldCandidates.docs.forEach(doc => batch.delete(doc.ref));
    demo.candidates.forEach((c, i) => {
        const docRef = db.collection("candidates").doc(`demo_cand_${i}`);
        batch.set(docRef, { ...c, recruiterId, clientIds: [recruiterId] });
    });
    await batch.commit();
    return { success: true, count: demo.candidates.length };
});
//# sourceMappingURL=seeder.js.map