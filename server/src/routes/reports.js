import { Router } from "express";

import { db } from "../config/db.js";

import { farmSummary } from "../services/summary.js";

import {
  financialSummary,
} from "../services/finance.js";

import {
  farmPdf,
  financePdf,
  aiPdf,
  receiptPdf,
} from "../services/pdf.js";

import {
  authenticate,
  permit,
  fail,
  uuid,
} from "../middleware/security.js";

const router = Router({
  mergeParams: true,
});

// Protect all downloadable documents.
router.use(authenticate);

router.use(permit("OWNER", "MANAGER"));

// Retrieve the authorized farm.
async function getFarm(req) {
  return db.farm.findUniqueOrThrow({
    where: {
      id: req.farmId,
    },
  });
}

// Send a generated PDF to React or Thunder Client.
function sendPdf(res, buffer, filename) {
  res.set({
    "Content-Type": "application/pdf",

    "Content-Disposition":
      `attachment; filename="${filename}"`,

    // Prevent private farm reports being publicly cached.
    "Cache-Control": "private, no-store",
  });

  res.send(buffer);
}

// ==========================================
// 1. FARM PERFORMANCE REPORT
// ==========================================

router.get("/farm.pdf", async (req, res) => {
  const [farm, summary] = await Promise.all([
    getFarm(req),

    farmSummary(req.farmId),
  ]);

  const pdf = await farmPdf(
    farm,
    summary
  );

  sendPdf(
    res,

    pdf,

    "zizifarm-performance-report.pdf"
  );
});

// ==========================================
// 2. FINANCIAL STATEMENT
// ==========================================

router.get("/finance.pdf", async (req, res) => {
  const [farm, finances] = await Promise.all([
    getFarm(req),

    financialSummary(req.farmId),
  ]);

  const pdf = await financePdf(
    farm,
    finances
  );

  sendPdf(
    res,

    pdf,

    "zizifarm-financial-statement.pdf"
  );
});

// ==========================================
// 3. SAVED CLAUDE AI REPORT
// ==========================================

router.get("/ai/:id.pdf", async (req, res) => {
  const insight = await db.aiInsight.findFirst({
    where: {
      id: uuid.parse(req.params.id),

      farmId: req.farmId,

      // Users download their own saved AI reports.
      userId: req.user.id,

      kind: "REPORT",
    },
  });

  if (
    !insight ||
    typeof insight.content?.text !== "string"
  ) {
    fail(404, "AI report not found");
  }

  const farm = await getFarm(req);

  const pdf = await aiPdf(
    farm,
    insight
  );

  sendPdf(
    res,

    pdf,

    `zizifarm-ai-report-${insight.id.slice(0, 8)}.pdf`
  );
});

// ==========================================
// 4. VERIFIED PAYMENT RECEIPT
// ==========================================

router.get("/receipts/:id.pdf", async (req, res) => {
  const payment = await db.payment.findFirst({
    where: {
      id: uuid.parse(req.params.id),

      farmId: req.farmId,

      // Pending payments must not generate receipts.
      status: "SUCCEEDED",
    },
  });

  if (!payment) {
    fail(404, "Verified payment not found");
  }

  const farm = await getFarm(req);

  const pdf = await receiptPdf(
    farm,
    payment
  );

  sendPdf(
    res,

    pdf,

    `zizifarm-receipt-${payment.id.slice(0, 8)}.pdf`
  );
});

export default router;