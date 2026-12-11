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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteClient = exports.getCandidateStatus = exports.integrity = exports.archiveCandidate = exports.archiveClient = exports.updateClient = exports.adjustClientCredits = exports.updateCandidateClients = exports.checkAbandonedSessions = exports.submitAssessment = exports.startSession = exports.bulkDeleteCandidates = exports.updateCandidate = exports.updateCandidateStatus = exports.getReferenceMeans = exports.getCandidateSelf = exports.deleteCandidateSelf = exports.deleteCandidate = exports.createAssessmentLink = exports.topUpCredits = exports.generateB2BInvoice = exports.createClient = exports.registerRecruiter = void 0;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const functions = __importStar(require("firebase-functions"));
const session_1 = require("./session");
const submission_1 = require("./submission");
const smile_1 = require("./smile");
const presift_bank_1 = require("./data/presift-bank");
const pdfkit_1 = __importDefault(require("pdfkit"));
const mailer_1 = require("./mailer");
// Outbound e-mail transport lives in ./mailer. It reads SMTP_* from the
// environment (functions/.env locally and on deploy) and THROWS when a
// credential is missing — no mock fallback.
// Initialize Firebase Admin
if (admin.apps.length === 0) {
    admin.initializeApp();
}
// Demo bypass: allow anonymous callers when enabled via functions config
// (set with: firebase functions:config:set demo.allow_anon=true) or when
// running under the local emulator.
function demoConfig() {
    try {
        return functions.config().demo || {};
    }
    catch {
        return {};
    }
}
const allowAnonDemo = () => process.env.FUNCTIONS_EMULATOR === "true" || demoConfig().allow_anon === "true";
// Pilot onboarding: free candidate credits granted to each NEW recruiter.
// 0 disables the grant. Cap is enforced by simply granting this many credits once.
const PILOT_SIGNUP_CREDITS = (() => {
    const n = Number(process.env.PILOT_SIGNUP_CREDITS ?? "15");
    return Number.isFinite(n) && n >= 0 ? n : 15;
})();
__exportStar(require("./seeder"), exports);
__exportStar(require("./stripe"), exports);
const auth_1 = require("./utils/auth");
exports.registerRecruiter = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo()) {
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in or running in demo mode");
    }
    const { name, email, companyName, vatId, billingAddress, uid: clientUid, authMethod } = data || {};
    const isEmailLink = authMethod === "email-link";
    // Validate name (optional only on passwordless email-link path)
    if (!isEmailLink) {
        if (!name || typeof name !== "string" || !name.trim()) {
            throw new functions.https.HttpsError("invalid-argument", "Full name is required");
        }
    }
    else if (name !== undefined && name !== null && typeof name !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Invalid name");
    }
    const trimmedName = typeof name === "string" ? name.trim() : "";
    // Validate email
    if (!email || typeof email !== "string" || !email.trim()) {
        throw new functions.https.HttpsError("invalid-argument", "Business email is required");
    }
    const trimmedEmail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
        throw new functions.https.HttpsError("invalid-argument", "Invalid email format");
    }
    // Optional companyName — empty/absent stores ""
    if (companyName !== undefined && companyName !== null && typeof companyName !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Invalid companyName");
    }
    const trimmedCompanyName = typeof companyName === "string" ? companyName.trim() : "";
    // Optional fields validation
    if (vatId !== undefined && typeof vatId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Invalid vatId");
    }
    const trimmedVatId = typeof vatId === "string" ? vatId.trim() : "";
    if (billingAddress !== undefined && typeof billingAddress !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Invalid billingAddress");
    }
    const trimmedBillingAddress = typeof billingAddress === "string" ? billingAddress.trim() : "";
    // Resolve UID (caller-provided, context auth uid, or newly generated)
    let uid = "";
    if (clientUid !== undefined) {
        if (typeof clientUid !== "string" || !clientUid.trim()) {
            throw new functions.https.HttpsError("invalid-argument", "Invalid uid");
        }
        const trimmedClientUid = clientUid.trim();
        if (_context.auth && trimmedClientUid !== _context.auth.uid) {
            throw new functions.https.HttpsError("permission-denied", "Cannot register a different user UID");
        }
        uid = trimmedClientUid;
    }
    else if (_context.auth?.uid) {
        uid = _context.auth.uid;
    }
    else {
        uid = crypto.randomUUID();
    }
    const db = admin.firestore();
    const userRef = db.collection("users").doc(uid);
    // Adoption logic: look for existing admin-created doc by email
    const existingUsersQuery = await db.collection("users")
        .where("email", "==", trimmedEmail)
        .get();
    let adoptionCandidate = null;
    for (const doc of existingUsersQuery.docs) {
        if (doc.id === uid)
            continue;
        const data = doc.data();
        if (data.archived === true)
            continue;
        if (data.mergedInto)
            continue; // Idempotency check
        if (!adoptionCandidate) {
            adoptionCandidate = doc;
        }
        else {
            const currentCreatedAt = data.createdAt?.toMillis() || 0;
            const bestCreatedAt = adoptionCandidate.data()?.createdAt?.toMillis() || 0;
            if (currentCreatedAt > bestCreatedAt) {
                adoptionCandidate = doc;
            }
        }
    }
    if (adoptionCandidate) {
        const candidateData = adoptionCandidate.data();
        const adoptedUpdates = {
            name: candidateData.name || trimmedName,
            email: trimmedEmail,
            companyName: candidateData.companyName || trimmedCompanyName,
            vatId: candidateData.vatId || trimmedVatId,
            billingAddress: candidateData.billingAddress || trimmedBillingAddress,
            credits: candidateData.credits || 0,
            totalSpent: candidateData.totalSpent || 0,
            totalPurchased: candidateData.totalPurchased || 0,
            role: candidateData.role || "recruiter",
            adoptedFrom: adoptionCandidate.id,
            adoptedAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
            createdAt: candidateData.createdAt || firestore_1.FieldValue.serverTimestamp()
        };
        await userRef.set(adoptedUpdates, { merge: true });
        await adoptionCandidate.ref.update({
            archived: true,
            archivedAt: firestore_1.FieldValue.serverTimestamp(),
            mergedInto: uid
        });
        const auditLogs = await adoptionCandidate.ref.collection("creditAuditLog").get();
        if (!auditLogs.empty) {
            const batch = db.batch();
            for (const logDoc of auditLogs.docs) {
                const newLogRef = userRef.collection("creditAuditLog").doc(logDoc.id);
                batch.set(newLogRef, logDoc.data());
                batch.delete(logDoc.ref);
            }
            await batch.commit();
        }
        const profile = {
            uid,
            name: adoptedUpdates.name,
            email: adoptedUpdates.email,
            companyName: adoptedUpdates.companyName,
            vatId: adoptedUpdates.vatId,
            billingAddress: adoptedUpdates.billingAddress,
            credits: adoptedUpdates.credits,
            totalSpent: adoptedUpdates.totalSpent,
            totalPurchased: adoptedUpdates.totalPurchased,
            role: adoptedUpdates.role
        };
        return { uid, created: false, profile, adopted: true };
    }
    const userDoc = await userRef.get();
    if (userDoc.exists) {
        const existingData = userDoc.data() || {};
        const resolvedName = trimmedName || existingData.name || "";
        const resolvedCompanyName = trimmedCompanyName || existingData.companyName || "";
        const resolvedVatId = trimmedVatId || existingData.vatId || "";
        const resolvedBillingAddress = trimmedBillingAddress || existingData.billingAddress || "";
        const updates = {
            name: resolvedName,
            email: trimmedEmail,
            companyName: resolvedCompanyName,
            vatId: resolvedVatId,
            billingAddress: resolvedBillingAddress,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        };
        if (!existingData.role) {
            updates.role = "recruiter";
        }
        await userRef.set(updates, { merge: true });
        const profile = {
            uid,
            name: resolvedName,
            email: trimmedEmail,
            companyName: resolvedCompanyName,
            vatId: resolvedVatId,
            billingAddress: resolvedBillingAddress,
            credits: existingData.credits ?? 0,
            totalSpent: existingData.totalSpent ?? 0,
            totalPurchased: existingData.totalPurchased ?? 0,
            role: existingData.role || "recruiter",
        };
        return { uid, created: false, profile };
    }
    else {
        const pilotCredits = PILOT_SIGNUP_CREDITS;
        const newUserData = {
            name: trimmedName,
            email: trimmedEmail,
            companyName: trimmedCompanyName,
            vatId: trimmedVatId,
            billingAddress: trimmedBillingAddress,
            role: "recruiter",
            credits: pilotCredits,
            totalSpent: 0,
            totalPurchased: 0,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        };
        await userRef.set(newUserData);
        const profile = {
            uid,
            name: trimmedName,
            email: trimmedEmail,
            companyName: trimmedCompanyName,
            vatId: trimmedVatId,
            billingAddress: trimmedBillingAddress,
            credits: pilotCredits,
            totalSpent: 0,
            totalPurchased: 0,
            role: "recruiter",
        };
        return { uid, created: true, profile };
    }
});
exports.createClient = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo()) {
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in or running in demo mode");
    }
    if (_context.auth?.token?.admin !== true && !allowAnonDemo()) {
        throw new functions.https.HttpsError("permission-denied", "Must be an admin to create a client");
    }
    const { name, companyName, email, vatId, credits, reason } = data || {};
    if (!name || typeof name !== "string" || !name.trim()) {
        throw new functions.https.HttpsError("invalid-argument", "Full name is required");
    }
    if (!companyName || typeof companyName !== "string" || !companyName.trim()) {
        throw new functions.https.HttpsError("invalid-argument", "Company name is required");
    }
    if (!email || typeof email !== "string" || !email.trim()) {
        throw new functions.https.HttpsError("invalid-argument", "Email is required");
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
        throw new functions.https.HttpsError("invalid-argument", "Invalid email format");
    }
    if (typeof credits !== "number" || credits < 0) {
        throw new functions.https.HttpsError("invalid-argument", "Credits must be a non-negative number");
    }
    const db = admin.firestore();
    const trimmedVatId = typeof vatId === "string" ? vatId.trim() : "";
    const trimmedReason = typeof reason === "string" ? reason.trim() : "Promo / testing";
    const userData = {
        name: name.trim(),
        companyName: companyName.trim(),
        email: email.trim(),
        vatId: trimmedVatId,
        credits,
        totalSpent: 0,
        role: "recruiter",
        createdAt: firestore_1.FieldValue.serverTimestamp(),
    };
    const userRef = await db.collection("users").add(userData);
    await userRef.collection("creditAuditLog").add({
        amount: credits,
        reason: trimmedReason,
        adjustedBy: "admin",
        previousBalance: 0,
        newBalance: credits,
        createdAt: firestore_1.FieldValue.serverTimestamp(),
    });
    return { id: userRef.id };
});
exports.generateB2BInvoice = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo()) {
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    }
    const { transactionId, companyName, amount, email } = data;
    if (!transactionId) {
        throw new functions.https.HttpsError("invalid-argument", "Missing transactionId");
    }
    const doc = new pdfkit_1.default();
    const buffers = [];
    doc.on('data', buffers.push.bind(buffers));
    return new Promise((resolve, reject) => {
        doc.on('end', () => {
            const pdfData = Buffer.concat(buffers);
            const base64Pdf = pdfData.toString('base64');
            resolve({ receiptUrl: `data:application/pdf;base64,${base64Pdf}` });
        });
        doc.on('error', reject);
        doc.fontSize(25).text('PreSift B2B Invoice', { align: 'center' });
        doc.moveDown();
        doc.fontSize(14).text(`Transaction ID: ${transactionId}`);
        if (companyName)
            doc.text(`Company: ${companyName}`);
        if (email)
            doc.text(`Email: ${email}`);
        if (amount)
            doc.text(`Amount: $${amount}`);
        doc.moveDown();
        doc.text('Thank you for your business!');
        doc.end();
    });
});
const crypto = __importStar(require("crypto"));
exports.topUpCredits = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    if (_context.auth?.token?.admin !== true) {
        throw new functions.https.HttpsError("permission-denied", "Only admins can top up credits");
    }
    const { amount, recruiterId: payloadRecruiterId } = data || {};
    if (!amount || typeof amount !== 'number' || amount <= 0) {
        throw new functions.https.HttpsError("invalid-argument", "Valid amount required");
    }
    const uid = await (0, auth_1.resolveRecruiterId)(_context, payloadRecruiterId);
    const recruiterRef = admin.firestore().collection("users").doc(uid);
    const doc = await recruiterRef.get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "Recruiter not found");
    }
    try {
        const targetAuth = await admin.auth().getUser(uid);
        if (targetAuth.customClaims?.admin === true) {
            throw new functions.https.HttpsError("invalid-argument", "Admins cannot top up credits directly");
        }
    }
    catch (err) {
        if (err instanceof functions.https.HttpsError)
            throw err;
        if (err?.code !== 'auth/user-not-found')
            throw err;
        // Doc-only account → not an admin → continue
    }
    await recruiterRef.set({
        credits: firestore_1.FieldValue.increment(amount)
    }, { merge: true });
    return { success: true };
});
exports.createAssessmentLink = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { roleTitle, candidateName, candidateEmail, recruiterId: payloadRecruiterId, lang, purpose, performanceRating } = data || {};
    if (!roleTitle)
        throw new functions.https.HttpsError("invalid-argument", "Missing roleTitle");
    if (purpose !== undefined && purpose !== "hire" && purpose !== "benchmark") {
        throw new functions.https.HttpsError("invalid-argument", "Invalid purpose: must be 'hire' or 'benchmark'");
    }
    const isBenchmark = purpose === "benchmark";
    if (isBenchmark) {
        if (typeof performanceRating !== "number" ||
            !Number.isInteger(performanceRating) ||
            performanceRating < 1 ||
            performanceRating > 10) {
            throw new functions.https.HttpsError("invalid-argument", "performanceRating must be an integer between 1 and 10 when purpose is benchmark");
        }
    }
    // Candidate test language (product decision): recruiter picks 'el'|'en' when
    // generating the link; default 'el'. Server returns content in that language.
    const candidateLang = lang === 'en' ? 'en' : 'el';
    const recruiterId = await (0, auth_1.resolveRecruiterId)(_context, payloadRecruiterId);
    const recruiterRef = admin.firestore().collection("users").doc(recruiterId);
    const doc = await recruiterRef.get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "Recruiter not found");
    }
    try {
        const targetAuthRecord = await admin.auth().getUser(recruiterId);
        if (targetAuthRecord.customClaims?.admin === true) {
            throw new functions.https.HttpsError("invalid-argument", "Admins cannot create assessment links directly");
        }
    }
    catch (err) {
        if (err instanceof functions.https.HttpsError)
            throw err;
        if (err?.code !== 'auth/user-not-found')
            throw err;
        // Doc-only account → not an admin → continue
    }
    const credits = doc.data()?.credits || 0;
    if (credits <= 0) {
        throw new functions.https.HttpsError("failed-precondition", "Insufficient credits");
    }
    // Deduct 1 credit immediately
    await recruiterRef.update({
        credits: firestore_1.FieldValue.increment(-1)
    });
    const candRef = admin.firestore().collection("candidates").doc();
    await candRef.set({
        appliedRole: roleTitle,
        name: candidateName || "",
        email: candidateEmail || "",
        status: "Invited",
        lang: candidateLang,
        createdAt: firestore_1.FieldValue.serverTimestamp(),
        recruiterId,
        clientIds: [recruiterId],
        ...(isBenchmark
            ? {
                purpose: "benchmark",
                performanceRating,
                ratingScale: "1-10",
                ratedAt: firestore_1.FieldValue.serverTimestamp(),
                raterUid: _context.auth?.uid ?? null,
            }
            : {}),
    });
    // Return the URL for the recruiter to copy (config-driven origin; set with
    // firebase functions:config:set demo.origin=https://presift.web.app)
    const origin = demoConfig().origin || "http://localhost:5173";
    const url = `${origin}/assessment/${candRef.id}`;
    // Invitation e-mail. Automatic by default; pass notify:false to suppress it
    // (e.g. when the recruiter hands the link over in person). A mail failure
    // never blocks link creation — it is returned as emailStatus and logged.
    let emailStatus = "not-requested";
    if (data?.notify !== false && candidateEmail) {
        const recruiterData = doc.data() || {};
        const result = await (0, mailer_1.sendCandidateInvite)({
            to: candidateEmail,
            candidateName,
            roleTitle,
            company: recruiterData.companyName || recruiterData.name || "PreSift",
            url,
            lang: candidateLang,
            ...(isBenchmark ? { purpose: "benchmark" } : {}),
            candidateId: candRef.id,
            recruiterId,
        });
        emailStatus = result.status === "skipped" ? `skipped:${result.reason}` : result.status;
    }
    else if (!candidateEmail) {
        emailStatus = "no-email";
    }
    return { url, candidateId: candRef.id, emailStatus };
});
// Candidate mutations go through callables (admin SDK) so Firestore rules can
// lock candidates against direct client writes/deletes. The auth gate matches
// the rest of the app: anonymous callers are accepted only in demo mode
// (emulator or demo.allow_anon=true config).
exports.deleteCandidate = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { candidateId } = data || {};
    if (!candidateId || typeof candidateId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Missing candidateId");
    }
    const candRef = admin.firestore().collection("candidates").doc(candidateId);
    const doc = await candRef.get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    const isAdmin = _context.auth?.token?.admin === true;
    const isRecordOwner = doc.data()?.recruiterId === _context.auth?.uid;
    if (!isAdmin && !isRecordOwner && !allowAnonDemo()) {
        throw new functions.https.HttpsError("permission-denied", "You do not own this candidate.");
    }
    await candRef.delete();
    return { success: true };
});
exports.deleteCandidateSelf = functions.https.onCall(async (data, _context) => {
    const { candidateId } = data || {};
    if (!candidateId || typeof candidateId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Missing candidateId");
    }
    const candRef = admin.firestore().collection("candidates").doc(candidateId);
    const doc = await candRef.get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    if (_context.auth) {
        const isAdmin = _context.auth.token?.admin === true;
        const isRecordOwner = doc.data()?.recruiterId === _context.auth.uid;
        if (!isAdmin && !isRecordOwner && !allowAnonDemo()) {
            throw new functions.https.HttpsError("permission-denied", "You do not own this candidate.");
        }
    }
    if (typeof candRef.listCollections === "function") {
        const collections = await candRef.listCollections();
        for (const coll of collections) {
            const subDocs = await coll.get();
            const batch = admin.firestore().batch();
            subDocs.forEach((d) => batch.delete(d.ref));
            await batch.commit();
        }
    }
    await candRef.delete();
    return { deleted: true };
});
exports.getCandidateSelf = functions.https.onCall(async (data, _context) => {
    const { candidateId } = data || {};
    if (!candidateId || typeof candidateId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Missing candidateId");
    }
    const candRef = admin.firestore().collection("candidates").doc(candidateId);
    const doc = await candRef.get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    if (_context.auth) {
        const isAdmin = _context.auth.token?.admin === true;
        const isRecordOwner = doc.data()?.recruiterId === _context.auth.uid;
        if (!isAdmin && !isRecordOwner && !allowAnonDemo()) {
            throw new functions.https.HttpsError("permission-denied", "You do not own this candidate.");
        }
    }
    const cData = doc.data() || {};
    const createdAt = cData.createdAt?.toDate
        ? cData.createdAt.toDate().toISOString()
        : (cData.createdAt ? new Date(cData.createdAt).toISOString() : new Date().toISOString());
    const safeData = {
        name: cData.name || "",
        email: cData.email || "",
        appliedRole: cData.appliedRole || "",
        lang: cData.lang || "el",
        status: cData.status || "",
        createdAt,
    };
    // Product rule: candidates are never shown their scores (the thank-you page
    // tells them the recruiter will review). Never expose scoring here.
    return safeData;
});
/**
 * Reference means for one candidate: aggregate scores of the completed
 * candidates that belong to the same recruiter account, split by declared sex.
 *
 * Why this exists: the Greek IPIP-EI form has no population norms, so the only
 * defensible comparison we can print is "these are the means of the N people who
 * have finished the same screen in this account". Returning aggregates only —
 * never rows — keeps individual candidates out of each other's reports.
 *
 * Groups smaller than MIN_GROUP_N are reported with `n` but the client must not
 * draw a mean line from them.
 */
exports.getReferenceMeans = functions.https.onCall(async (data) => {
    const candidateId = typeof data?.candidateId === "string" ? data.candidateId : "";
    if (!candidateId) {
        throw new functions.https.HttpsError("invalid-argument", "Missing candidateId");
    }
    const db = admin.firestore();
    const meSnap = await db.collection("candidates").doc(candidateId).get();
    if (!meSnap.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    const recruiterId = meSnap.data()?.recruiterId;
    if (!recruiterId) {
        throw new functions.https.HttpsError("failed-precondition", "Candidate has no recruiter");
    }
    const snap = await db
        .collection("candidates")
        .where("recruiterId", "==", recruiterId)
        .where("status", "==", "Completed")
        .limit(2000)
        .get();
    const facetSums = {
        all: {},
        male: {},
        female: {},
    };
    const smileSums = {
        all: { sum: 0, n: 0 },
        male: { sum: 0, n: 0 },
        female: { sum: 0, n: 0 },
    };
    const counts = { all: 0, male: 0, female: 0, unknown: 0 };
    let first = null;
    let last = null;
    const addFacet = (bucket, code, mean) => {
        if (!Number.isFinite(mean))
            return;
        const cell = bucket[code] ?? { sum: 0, n: 0 };
        cell.sum += mean;
        cell.n += 1;
        bucket[code] = cell;
    };
    for (const doc of snap.docs) {
        const d = doc.data() || {};
        const ipip = d?.scoreResult?.ipip;
        if (!ipip?.facets)
            continue;
        const rawGender = typeof d.gender === "string" ? d.gender : null;
        const sex = rawGender === "male" || rawGender === "female" ? rawGender : null;
        counts.all += 1;
        if (sex)
            counts[sex] += 1;
        else
            counts.unknown += 1;
        for (const [code, value] of Object.entries(ipip.facets)) {
            const mean = typeof value?.mean === "number" ? value.mean : null;
            if (mean === null)
                continue;
            addFacet(facetSums.all, code, mean);
            if (sex)
                addFacet(facetSums[sex], code, mean);
        }
        const acc = d?.scoreResult?.smile?.accuracy;
        if (typeof acc === "number" && Number.isFinite(acc)) {
            smileSums.all.sum += acc;
            smileSums.all.n += 1;
            if (sex) {
                smileSums[sex].sum += acc;
                smileSums[sex].n += 1;
            }
        }
        const completedAt = d?.completionDate ? Date.parse(d.completionDate) : NaN;
        if (Number.isFinite(completedAt)) {
            if (first === null || completedAt < first)
                first = completedAt;
            if (last === null || completedAt > last)
                last = completedAt;
        }
    }
    const toMeans = (bucket) => {
        const out = {};
        for (const [code, cell] of Object.entries(bucket)) {
            if (cell.n > 0)
                out[code] = { mean: Math.round((cell.sum / cell.n) * 100) / 100, n: cell.n };
        }
        return out;
    };
    const toMean = (cell) => cell.n > 0 ? { mean: Math.round((cell.sum / cell.n) * 1000) / 1000, n: cell.n } : null;
    return {
        scope: "account",
        minGroupN: 10,
        counts,
        means: { all: toMeans(facetSums.all), male: toMeans(facetSums.male), female: toMeans(facetSums.female) },
        smile: { all: toMean(smileSums.all), male: toMean(smileSums.male), female: toMean(smileSums.female) },
        window: {
            from: first ? new Date(first).toISOString() : null,
            to: last ? new Date(last).toISOString() : null,
        },
    };
});
const ALLOWED_CANDIDATE_STATUSES = new Set([
    "Invited", "In Progress", "Shortlisted", "Interviewing", "Rejected", "Completed", "Abandoned",
]);
const LOCKED_RATING_KEYS = ["performanceRating", "purpose", "ratingScale", "ratedAt", "raterUid"];
exports.updateCandidateStatus = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    for (const key of LOCKED_RATING_KEYS) {
        if (data && Object.prototype.hasOwnProperty.call(data, key)) {
            throw new functions.https.HttpsError("invalid-argument", `Field '${key}' is locked after creation and cannot be updated`);
        }
    }
    const { candidateId, status } = data || {};
    if (!candidateId || typeof candidateId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Missing candidateId");
    }
    if (!status || typeof status !== "string" || !ALLOWED_CANDIDATE_STATUSES.has(status)) {
        throw new functions.https.HttpsError("invalid-argument", `Invalid status. Allowed: ${[...ALLOWED_CANDIDATE_STATUSES].join(", ")}`);
    }
    const candRef = admin.firestore().collection("candidates").doc(candidateId);
    const doc = await candRef.get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    const isAdmin = _context.auth?.token?.admin === true;
    const isRecordOwner = doc.data()?.recruiterId === _context.auth?.uid;
    if (!isAdmin && !isRecordOwner && !allowAnonDemo()) {
        throw new functions.https.HttpsError("permission-denied", "You do not own this candidate.");
    }
    await candRef.update({ status });
    return { success: true };
});
exports.updateCandidate = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    for (const key of LOCKED_RATING_KEYS) {
        if (data && Object.prototype.hasOwnProperty.call(data, key)) {
            throw new functions.https.HttpsError("invalid-argument", `Field '${key}' is locked after creation and cannot be updated`);
        }
    }
    const { candidateId, name, email, appliedRole } = data || {};
    if (!candidateId || typeof candidateId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Missing candidateId");
    }
    const updates = {};
    if (name !== undefined) {
        if (typeof name !== "string")
            throw new functions.https.HttpsError("invalid-argument", "Invalid name");
        const trimmed = name.trim();
        if (!trimmed)
            throw new functions.https.HttpsError("invalid-argument", "Name cannot be empty");
        updates.name = trimmed;
    }
    if (email !== undefined) {
        if (typeof email !== "string")
            throw new functions.https.HttpsError("invalid-argument", "Invalid email");
        const trimmed = email.trim();
        if (!trimmed)
            throw new functions.https.HttpsError("invalid-argument", "Email cannot be empty");
        updates.email = trimmed;
    }
    if (appliedRole !== undefined) {
        if (typeof appliedRole !== "string")
            throw new functions.https.HttpsError("invalid-argument", "Invalid appliedRole");
        const trimmed = appliedRole.trim();
        if (!trimmed)
            throw new functions.https.HttpsError("invalid-argument", "Applied role cannot be empty");
        updates.appliedRole = trimmed;
    }
    const candRef = admin.firestore().collection("candidates").doc(candidateId);
    const doc = await candRef.get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    const isAdmin = _context.auth?.token?.admin === true;
    const isRecordOwner = doc.data()?.recruiterId === _context.auth?.uid;
    if (!isAdmin && !isRecordOwner && !allowAnonDemo()) {
        throw new functions.https.HttpsError("permission-denied", "You do not own this candidate.");
    }
    if (Object.keys(updates).length > 0) {
        await candRef.update(updates);
    }
    return { success: true };
});
exports.bulkDeleteCandidates = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { candidateIds } = data || {};
    if (!Array.isArray(candidateIds) || candidateIds.length === 0 || candidateIds.length > 100) {
        throw new functions.https.HttpsError("invalid-argument", "candidateIds must be an array of length 1-100");
    }
    for (const id of candidateIds) {
        if (typeof id !== "string" || !id.trim()) {
            throw new functions.https.HttpsError("invalid-argument", "Invalid candidate ID in array");
        }
    }
    if (new Set(candidateIds).size !== candidateIds.length) {
        throw new functions.https.HttpsError("invalid-argument", "Duplicate candidate IDs not allowed");
    }
    const db = admin.firestore();
    const refs = candidateIds.map(id => db.collection("candidates").doc(id));
    const docs = await db.getAll(...refs);
    const existingIds = [];
    const missingIds = [];
    const isAdmin = _context.auth?.token?.admin === true;
    const uid = _context.auth?.uid;
    docs.forEach((doc, i) => {
        if (doc.exists) {
            const isRecordOwner = doc.data()?.recruiterId === uid;
            if (!isAdmin && !isRecordOwner && !allowAnonDemo()) {
                throw new functions.https.HttpsError("permission-denied", `You do not own candidate ${candidateIds[i]}`);
            }
            existingIds.push(candidateIds[i]);
        }
        else {
            missingIds.push(candidateIds[i]);
        }
    });
    if (existingIds.length > 0) {
        const batch = db.batch();
        for (const id of existingIds) {
            batch.delete(db.collection("candidates").doc(id));
        }
        await batch.commit();
    }
    return { deleted: existingIds.length, missing: missingIds };
});
exports.startSession = functions.https.onCall(async (data, _context) => {
    const { assessmentId } = data;
    if (!assessmentId) {
        throw new functions.https.HttpsError("invalid-argument", "Missing assessmentId");
    }
    try {
        const session = (0, session_1.resolveSession)(assessmentId, presift_bank_1.bank);
        const sessionToken = crypto.randomUUID();
        // Capture the candidate's identity from the candidate record (if it exists
        // in THIS database). submitAssessment later uses this as the fallback
        // identity for the result doc, so a completed result is never written as an
        // anonymous invisible orphan — even if the candidate doc is deleted between
        // session start and submission (e.g. by the demo seeder).
        let identity = {
            candidateName: "",
            candidateEmail: "",
            appliedRole: "",
            candidateRecruiterId: "",
        };
        let candidateLang = "el";
        // True only when a real candidate record exists (doc-less /test/... harness
        // links have no stored lang). We only signal lang to the client from real
        // links; synthetic links keep the ambient UI language instead.
        let hasCandidateLang = false;
        try {
            const candDoc = await admin.firestore().collection("candidates").doc(assessmentId).get();
            if (candDoc.exists) {
                hasCandidateLang = true;
                const c = candDoc.data();
                // --- Archived gate: block new sessions for archived candidates ---
                if (c.archived === true) {
                    throw new functions.https.HttpsError("failed-precondition", "This candidate is archived and cannot start a new assessment session.");
                }
                candidateLang = c.lang === "en" ? "en" : "el";
                identity = {
                    candidateName: c.name || "",
                    candidateEmail: c.email || "",
                    appliedRole: c.appliedRole || "",
                    candidateRecruiterId: c.recruiterId || "",
                };
            }
        }
        catch (err) {
            // Re-throw intentional gate errors (e.g. archived candidate); swallow
            // only genuine read failures so the session still starts in that case.
            if (err instanceof functions.https.HttpsError)
                throw err;
            // Best-effort capture: if the candidate read fails (e.g. the link was
            // created against a different database/emulator), the session still
            // starts; submitAssessment will then fail loudly instead of producing an
            // invisible orphan result.
            console.error("startSession: could not read candidate identity for", assessmentId, err);
        }
        await admin.firestore().collection("sessions").doc(session.sessionId).set({
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            assessmentId,
            sessionToken,
            answers: [],
            integrityEvents: [],
            ...identity,
        });
        // Return the safe items and token to the client (never _keys). Items are
        // localized to the candidate link's language (captured above).
        const localized = (0, session_1.localizeSession)(session, candidateLang);
        return {
            sessionId: session.sessionId,
            items: localized.items,
            ...(hasCandidateLang ? { lang: candidateLang } : {}),
            sessionToken,
            smileTask: session.smileTask,
        };
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError)
            throw error;
        console.error("Session generation error:", error);
        throw new functions.https.HttpsError("internal", "Failed to start session.");
    }
});
exports.submitAssessment = functions.https.onCall(async (data, _context) => {
    try {
        const validData = (0, submission_1.validateSubmission)(data, presift_bank_1.bank);
        // Declared sex is mandatory: it selects the reference mean the report draws,
        // so a submission without it would produce a report with no comparison at
        // all. Binary by product decision; anything else is rejected, never guessed.
        const rawGender = data?.gender;
        if (rawGender !== "male" && rawGender !== "female") {
            throw new functions.https.HttpsError("invalid-argument", "ERR_GENDER_REQUIRED");
        }
        const gender = rawGender;
        const sessionDoc = await admin.firestore().collection("sessions").doc(validData.sessionId).get();
        if (!sessionDoc.exists) {
            throw new functions.https.HttpsError("not-found", "This test session has expired or already been submitted.");
        }
        const { assessmentId, integrityEvents, candidateName, candidateEmail, appliedRole, candidateRecruiterId } = sessionDoc.data();
        const submission = {
            sessionId: validData.sessionId,
            answers: validData.ipip,
            smileAnswers: validData.smileAnswers,
        };
        const scoreResult = (0, submission_1.processSubmission)(submission, presift_bank_1.bank.ipip);
        let smileScoringResult = null;
        if (validData.smileAnswers && presift_bank_1.bank.smileTask?.trials) {
            const smileTrials = presift_bank_1.bank.smileTask.trials
                .filter((t) => !t.isPractice)
                .map((t) => ({
                trialId: t.trialId,
                start: t.start,
                end: t.end,
                groundTruth: (t.groundTruth === 'fake' ? 'fake' : 'genuine'),
            }));
            smileScoringResult = (0, smile_1.scoreSmileTask)(validData.smileAnswers, smileTrials);
        }
        // Compute session duration in seconds (session createdAt → now)
        const sessionRaw = sessionDoc.data();
        let duration;
        if (sessionRaw?.createdAt && typeof sessionRaw.createdAt.toMillis === 'function') {
            duration = Math.round((Date.now() - sessionRaw.createdAt.toMillis()) / 1000);
        }
        else if (Array.isArray(sessionRaw?.integrityEvents) && sessionRaw.integrityEvents.length > 0) {
            const lastEvent = sessionRaw.integrityEvents[sessionRaw.integrityEvents.length - 1];
            if (lastEvent?.timestamp) {
                const ts = typeof lastEvent.timestamp === 'number' ? lastEvent.timestamp : Date.parse(lastEvent.timestamp);
                if (!isNaN(ts))
                    duration = Math.round((Date.now() - ts) / 1000);
            }
        }
        // No fit badge: the IPIP-EI is a profile, and PreSift does not issue hiring
        // verdicts. `fitBadge` stays null so older UI paths render nothing.
        const fitBadge = null;
        const finalIntegrityEvents = Array.isArray(integrityEvents) ? [...integrityEvents] : [];
        if (typeof duration === "number" && duration < 90) {
            finalIntegrityEvents.push({
                type: "implausible-speed",
                durationSeconds: duration,
                at: new Date().toISOString(),
            });
        }
        const resultPayload = {
            scoreResult: {
                ipip: scoreResult,
                ...(smileScoringResult ? { smile: smileScoringResult } : {}),
            },
            ...(smileScoringResult ? { smileResult: smileScoringResult } : {}),
            fitBadge,
            ...(gender ? { gender } : {}),
            status: "Completed",
            reportStatus: "completed",
            completedAt: firestore_1.FieldValue.serverTimestamp(),
            completionDate: new Date().toISOString(),
            integrityEvents: finalIntegrityEvents,
            ...(duration !== undefined ? { duration } : {}),
        };
        const candRef = admin.firestore().collection("candidates").doc(assessmentId);
        const candDoc = await candRef.get();
        if (candDoc.exists) {
            await candRef.set(resultPayload, { merge: true });
        }
        else {
            // No candidate record in this database. If startSession captured the
            // candidate's identity (the candidate doc existed at session start), we
            // reconstruct a NAMED result doc so the dashboard query can always find
            // it. Without a recruiterId the result would be invisible — fail loudly
            // instead of writing an anonymous orphan.
            if (!candidateRecruiterId) {
                throw new functions.https.HttpsError("failed-precondition", "This assessment link is invalid — no candidate record was found for it. Please contact the recruiter to receive a new link.");
            }
            await candRef.set({
                assessmentId,
                name: candidateName || "",
                email: candidateEmail || "",
                appliedRole: appliedRole || "",
                recruiterId: candidateRecruiterId,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                ...resultPayload,
            }, { merge: true });
        }
        // Notify recruiter of completion (best-effort; never fail submission on mail errors)
        try {
            const existingCandData = candDoc.exists && typeof candDoc.data === "function" ? candDoc.data() || {} : {};
            const notifyRecruiterId = existingCandData.recruiterId || candidateRecruiterId || "";
            if (notifyRecruiterId) {
                const recruiterDoc = await admin.firestore().collection("users").doc(notifyRecruiterId).get();
                const recruiterData = recruiterDoc?.exists && typeof recruiterDoc.data === "function" ? recruiterDoc.data() || {} : {};
                const recruiterEmail = typeof recruiterData.email === "string" ? recruiterData.email.trim() : "";
                if (recruiterEmail) {
                    const notifyLang = existingCandData.lang === "en" ? "en" : "el";
                    const displayCandidateName = (existingCandData.name || candidateName || "").trim() ||
                        (notifyLang === "el" ? "Υποψήφιος" : "Candidate");
                    const displayRole = (existingCandData.appliedRole || appliedRole || "").trim();
                    const origin = (demoConfig().origin || "http://localhost:5173").replace(/\/$/, "");
                    const reportUrl = `${origin}/candidate/${assessmentId}`;
                    const escHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                    const subject = notifyLang === "el"
                        ? displayRole
                            ? `Ολοκληρώθηκε η αξιολόγηση — ${displayCandidateName} (${displayRole})`
                            : `Ολοκληρώθηκε η αξιολόγηση — ${displayCandidateName}`
                        : displayRole
                            ? `Assessment completed — ${displayCandidateName} (${displayRole})`
                            : `Assessment completed — ${displayCandidateName}`;
                    const smilePct = smileScoringResult && typeof smileScoringResult.accuracy === "number"
                        ? Math.round(smileScoringResult.accuracy * 100)
                        : null;
                    const summaryLineEl = smilePct === null
                        ? "Προφίλ IPIP-EI (24 στοιχεία)"
                        : `Αναγνώριση εκφράσεων: ${smilePct}% (${presift_bank_1.bank.smileTask?.trials?.filter((x) => !x.isPractice).length ?? 20} κλιπ)`;
                    const summaryLineEn = smilePct === null
                        ? "IPIP-EI profile (24 items)"
                        : `Expression recognition: ${smilePct}% (${presift_bank_1.bank.smileTask?.trials?.filter((x) => !x.isPractice).length ?? 20} clips)`;
                    const text = notifyLang === "el"
                        ? [
                            displayRole
                                ? `Ο/Η ${displayCandidateName} ολοκλήρωσε την αξιολόγηση για τη θέση «${displayRole}».`
                                : `Ο/Η ${displayCandidateName} ολοκλήρωσε την αξιολόγηση.`,
                            "",
                            summaryLineEl,
                            "",
                            "Δείτε την αναφορά:",
                            reportUrl,
                        ].join("\n")
                        : [
                            displayRole
                                ? `${displayCandidateName} has completed the assessment for the role "${displayRole}".`
                                : `${displayCandidateName} has completed the assessment.`,
                            "",
                            summaryLineEn,
                            "",
                            "View the report:",
                            reportUrl,
                        ].join("\n");
                    const introLine = notifyLang === "el"
                        ? displayRole
                            ? `Ο/Η ${displayCandidateName} ολοκλήρωσε την αξιολόγηση για τη θέση «${displayRole}».`
                            : `Ο/Η ${displayCandidateName} ολοκλήρωσε την αξιολόγηση.`
                        : displayRole
                            ? `${displayCandidateName} has completed the assessment for the role "${displayRole}".`
                            : `${displayCandidateName} has completed the assessment.`;
                    const fitLine = notifyLang === "el" ? summaryLineEl : summaryLineEn;
                    const ctaLabel = notifyLang === "el" ? "Προβολή αναφοράς" : "View report";
                    const html = `<!doctype html>
<html lang="${notifyLang}">
<body style="margin:0;padding:24px;background:#f6f7f9;font-family:Arial,Helvetica,sans-serif;color:#111827">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px">
    <tr><td>
      <p style="margin:0 0 16px">${escHtml(introLine)}</p>
      <p style="margin:0 0 24px"><strong>${escHtml(fitLine)}</strong></p>
      <p style="margin:0 0 24px">
        <a href="${escHtml(reportUrl)}" style="display:inline-block;background:#111827;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none">${escHtml(ctaLabel)}</a>
      </p>
      <p style="margin:0;font-size:13px;word-break:break-all"><a href="${escHtml(reportUrl)}">${escHtml(reportUrl)}</a></p>
    </td></tr>
  </table>
</body>
</html>`;
                    try {
                        await (0, mailer_1.sendMail)({
                            to: recruiterEmail,
                            subject,
                            text,
                            html,
                            kind: "result",
                            lang: notifyLang,
                            candidateId: assessmentId,
                            recruiterId: notifyRecruiterId,
                        });
                    }
                    catch (mailErr) {
                        console.error("Recruiter completion notification mail failed:", mailErr);
                    }
                    try {
                        await candRef.set({ notifiedRecruiterAt: firestore_1.FieldValue.serverTimestamp() }, { merge: true });
                    }
                    catch (notifyWriteErr) {
                        console.error("Failed to record notifiedRecruiterAt:", notifyWriteErr);
                    }
                }
            }
        }
        catch (notifyErr) {
            console.error("Recruiter completion notification failed:", notifyErr);
        }
        // Mark session as used or delete it
        await sessionDoc.ref.delete();
        return { success: true, scoreResult: resultPayload.scoreResult };
    }
    catch (error) {
        if (error instanceof functions.https.HttpsError)
            throw error;
        console.error("Submission error:", error);
        throw new functions.https.HttpsError("invalid-argument", "Failed to evaluate candidate.");
    }
});
exports.checkAbandonedSessions = functions.pubsub.schedule("every 24 hours").onRun(async (_context) => {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const snapshot = await admin.firestore().collection("candidates")
        .where("status", "==", "In Progress")
        .where("createdAt", "<", cutoff)
        .get();
    const batch = admin.firestore().batch();
    for (const docSnapshot of snapshot.docs) {
        const candidateData = docSnapshot.data();
        batch.update(docSnapshot.ref, { status: "Abandoned" });
        let answersLength = 0;
        const sessionId = docSnapshot.id.startsWith("cand_") ? docSnapshot.id.substring(5) : null;
        if (sessionId) {
            const sessionDoc = await admin.firestore().collection("sessions").doc(sessionId).get();
            if (sessionDoc.exists) {
                const sessionData = sessionDoc.data();
                answersLength = sessionData?.answers?.length || 0;
            }
        }
        if (answersLength < 3 && candidateData.recruiterId) {
            const recruiterRef = admin.firestore().collection("users").doc(candidateData.recruiterId);
            batch.update(recruiterRef, {
                credits: firestore_1.FieldValue.increment(1)
            });
        }
        if (candidateData.email) {
            await (0, mailer_1.sendMail)({
                to: candidateData.email,
                subject: "Your assessment is still pending",
                text: "Please complete your assessment within 24 hours.",
                kind: "reminder",
                candidateId: docSnapshot.id,
                recruiterId: candidateData.recruiterId,
            });
        }
    }
    await batch.commit();
    console.log(`Abandoned ${snapshot.size} sessions.`);
});
// ---------------------------------------------------------------------------
// Admin/Recruiter callables — many-to-many candidate↔client management
// ---------------------------------------------------------------------------
exports.updateCandidateClients = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { candidateId, clientIds } = data || {};
    // --- Validate candidateId ---
    if (!candidateId || typeof candidateId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "candidateId must be a non-empty string");
    }
    // --- Validate clientIds array ---
    if (!Array.isArray(clientIds)) {
        throw new functions.https.HttpsError("invalid-argument", "clientIds must be an array");
    }
    if (clientIds.length < 1 || clientIds.length > 50) {
        throw new functions.https.HttpsError("invalid-argument", "clientIds must contain between 1 and 50 entries");
    }
    for (const id of clientIds) {
        if (typeof id !== "string" || !id.trim()) {
            throw new functions.https.HttpsError("invalid-argument", "Each clientId must be a non-empty string");
        }
    }
    if (new Set(clientIds).size !== clientIds.length) {
        throw new functions.https.HttpsError("invalid-argument", "clientIds must not contain duplicates");
    }
    const db = admin.firestore();
    // --- Confirm candidate doc exists ---
    const candRef = db.collection("candidates").doc(candidateId);
    const candDoc = await candRef.get();
    if (!candDoc.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    const isAdmin = _context.auth?.token?.admin === true;
    const isRecordOwner = candDoc.data()?.recruiterId === _context.auth?.uid;
    if (!isAdmin && !isRecordOwner && !allowAnonDemo()) {
        throw new functions.https.HttpsError("permission-denied", "You do not own this candidate.");
    }
    // --- Verify every clientId exists in users/ ---
    const userRefs = clientIds.map((id) => db.collection("users").doc(id));
    const userDocs = await db.getAll(...userRefs);
    const unknownIds = clientIds.filter((_id, i) => !userDocs[i].exists);
    if (unknownIds.length > 0) {
        throw new functions.https.HttpsError("invalid-argument", `Unknown clientIds: ${unknownIds.join(", ")}`);
    }
    // --- Update candidate (do NOT touch recruiterId) ---
    await candRef.update({ clientIds, updatedAt: firestore_1.FieldValue.serverTimestamp() });
    return { candidateId, clientIds };
});
exports.adjustClientCredits = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { clientId, amount, reason } = data || {};
    // Validate clientId
    if (!clientId || typeof clientId !== "string" || !clientId.trim()) {
        throw new functions.https.HttpsError("invalid-argument", "clientId must be a non-empty string");
    }
    const trimmedClientId = clientId.trim();
    // Validate amount
    if (typeof amount !== "number" || amount === 0) {
        throw new functions.https.HttpsError("invalid-argument", "amount must be a non-zero number");
    }
    // Validate reason
    if (!reason || typeof reason !== "string" || !reason.trim()) {
        throw new functions.https.HttpsError("invalid-argument", "reason must be a non-empty string");
    }
    const trimmedReason = reason.trim();
    // Admin validation
    if (_context.auth?.token?.admin !== true && !allowAnonDemo()) {
        throw new functions.https.HttpsError("permission-denied", "Must be an admin to adjust credits");
    }
    const db = admin.firestore();
    const clientRef = db.collection("users").doc(trimmedClientId);
    let newBalance = 0;
    await db.runTransaction(async (t) => {
        const doc = await t.get(clientRef);
        if (!doc.exists) {
            throw new functions.https.HttpsError("not-found", "Client not found");
        }
        const currentCredits = doc.data()?.credits || 0;
        newBalance = Math.max(0, currentCredits + amount);
        t.update(clientRef, { credits: newBalance, updatedAt: firestore_1.FieldValue.serverTimestamp() });
        const auditRef = clientRef.collection("creditAuditLog").doc();
        t.set(auditRef, {
            amount,
            reason: trimmedReason,
            adjustedBy: "admin",
            previousBalance: currentCredits,
            newBalance,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
    });
    return { clientId: trimmedClientId, newBalance };
});
exports.updateClient = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { clientId, companyName, email, vatId } = data || {};
    // --- Validate clientId ---
    if (!clientId || typeof clientId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "clientId must be a non-empty string");
    }
    // --- At least one editable field must be provided ---
    if (companyName === undefined && email === undefined && vatId === undefined) {
        throw new functions.https.HttpsError("invalid-argument", "At least one of companyName, email, or vatId must be provided");
    }
    const updates = {};
    if (companyName !== undefined) {
        if (typeof companyName !== "string") {
            throw new functions.https.HttpsError("invalid-argument", "companyName must be a string");
        }
        const trimmed = companyName.trim();
        if (!trimmed)
            throw new functions.https.HttpsError("invalid-argument", "companyName cannot be empty");
        updates.companyName = trimmed;
    }
    if (email !== undefined) {
        if (typeof email !== "string") {
            throw new functions.https.HttpsError("invalid-argument", "email must be a string");
        }
        const trimmed = email.trim();
        if (!trimmed)
            throw new functions.https.HttpsError("invalid-argument", "email cannot be empty");
        if (!/^\S+@\S+\.\S+$/.test(trimmed)) {
            throw new functions.https.HttpsError("invalid-argument", "email format is invalid");
        }
        updates.email = trimmed;
    }
    if (vatId !== undefined) {
        if (typeof vatId !== "string") {
            throw new functions.https.HttpsError("invalid-argument", "vatId must be a string");
        }
        const trimmed = vatId.trim();
        if (!trimmed)
            throw new functions.https.HttpsError("invalid-argument", "vatId cannot be empty");
        updates.vatId = trimmed;
    }
    // --- Confirm client doc exists ---
    const clientRef = admin.firestore().collection("users").doc(clientId);
    const clientDoc = await clientRef.get();
    if (!clientDoc.exists) {
        throw new functions.https.HttpsError("not-found", "Client not found");
    }
    // --- Apply update (updatedAt only; never credits, totalSpent, role, createdAt, archived) ---
    await clientRef.update({ ...updates, updatedAt: firestore_1.FieldValue.serverTimestamp() });
    const updated = await clientRef.get();
    const d = updated.data() || {};
    return {
        clientId,
        companyName: d.companyName ?? null,
        email: d.email ?? null,
        vatId: d.vatId ?? null,
        updatedAt: d.updatedAt ?? null,
    };
});
exports.archiveClient = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { clientId, archived } = data || {};
    // --- Validate clientId ---
    if (!clientId || typeof clientId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "clientId must be a non-empty string");
    }
    // --- Validate archived is boolean ---
    if (typeof archived !== "boolean") {
        throw new functions.https.HttpsError("invalid-argument", "archived must be a boolean");
    }
    // --- Confirm client doc exists ---
    const clientRef = admin.firestore().collection("users").doc(clientId);
    const clientDoc = await clientRef.get();
    if (!clientDoc.exists) {
        throw new functions.https.HttpsError("not-found", "Client not found");
    }
    // --- Soft-archive or unarchive ---
    await clientRef.update({
        archived,
        archivedAt: archived ? firestore_1.FieldValue.serverTimestamp() : firestore_1.FieldValue.delete(),
    });
    return { clientId, archived };
});
exports.archiveCandidate = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { candidateId, archived } = data || {};
    // --- Validate candidateId ---
    if (!candidateId || typeof candidateId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "candidateId must be a non-empty string");
    }
    // --- Validate archived is boolean ---
    if (typeof archived !== "boolean") {
        throw new functions.https.HttpsError("invalid-argument", "archived must be a boolean");
    }
    // --- Confirm candidate doc exists ---
    const candRef = admin.firestore().collection("candidates").doc(candidateId);
    const candDoc = await candRef.get();
    if (!candDoc.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    // --- Soft-archive or unarchive (never touch status/recruiterId/clientIds/scores/sessions/results) ---
    await candRef.update({
        archived,
        archivedAt: archived ? firestore_1.FieldValue.serverTimestamp() : firestore_1.FieldValue.delete(),
    });
    return { candidateId, archived };
});
// ---------------------------------------------------------------------------
exports.integrity = functions.https.onRequest(async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).send('Method Not Allowed');
        return;
    }
    try {
        const { sessionId, type, at } = req.body;
        if (!sessionId || !type || !at) {
            res.status(400).send('Bad Request');
            return;
        }
        const sessionRef = admin.firestore().collection("sessions").doc(sessionId);
        await admin.firestore().runTransaction(async (t) => {
            const doc = await t.get(sessionRef);
            if (doc.exists) {
                const data = doc.data();
                let events = data?.integrityEvents || [];
                events.push({ type, at });
                if (events.length > 20) {
                    events = events.slice(events.length - 20);
                }
                t.update(sessionRef, { integrityEvents: events });
            }
        });
        res.status(200).send({ success: true });
    }
    catch (error) {
        console.error("Integrity log error:", error);
        res.status(500).send('Internal Server Error');
    }
});
exports.getCandidateStatus = functions.https.onCall(async (data, _context) => {
    const { candidateId } = data || {};
    if (!candidateId || typeof candidateId !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Missing candidateId");
    }
    const candRef = admin.firestore().collection("candidates").doc(candidateId);
    const doc = await candRef.get();
    if (!doc.exists) {
        throw new functions.https.HttpsError("not-found", "Candidate not found");
    }
    const cData = doc.data() || {};
    return {
        name: cData.name || "",
        appliedRole: cData.appliedRole || "",
        status: cData.status || ""
    };
});
exports.deleteClient = functions.https.onCall(async (data, _context) => {
    if (!_context.auth && !allowAnonDemo())
        throw new functions.https.HttpsError("unauthenticated", "Must be logged in");
    const { clientId } = data || {};
    if (!clientId || typeof clientId !== "string" || !clientId.trim()) {
        throw new functions.https.HttpsError("invalid-argument", "clientId must be a non-empty string");
    }
    // Admin validation
    const db = admin.firestore();
    if (_context.auth?.token?.admin !== true && !allowAnonDemo()) {
        throw new functions.https.HttpsError("permission-denied", "Must be an admin to delete a client");
    }
    const clientRef = db.collection("users").doc(clientId);
    const clientDoc = await clientRef.get();
    if (!clientDoc.exists) {
        throw new functions.https.HttpsError("not-found", "Client not found");
    }
    const batch = db.batch();
    // Delete campaigns
    const campaignsSnap = await db.collection("campaigns").where("recruiterId", "==", clientId).get();
    campaignsSnap.forEach(doc => batch.delete(doc.ref));
    // Delete candidates
    const candidatesSnap = await db.collection("candidates").where("recruiterId", "==", clientId).get();
    candidatesSnap.forEach(doc => batch.delete(doc.ref));
    // Delete creditAuditLog
    const auditSnap = await clientRef.collection("creditAuditLog").get();
    auditSnap.forEach(doc => batch.delete(doc.ref));
    // Delete client profile
    batch.delete(clientRef);
    await batch.commit();
    return { success: true, deletedCandidates: candidatesSnap.size, deletedCampaigns: campaignsSnap.size };
});
//# sourceMappingURL=index.js.map