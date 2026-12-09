import PDFDocument from "pdfkit";

import { formatMoney } from "../utils/money.js";
import { plainText } from "../utils/plainText.js";

// Consistent Zizifarm document colours.
const GREEN = "#153e2b";
const GREY = "#52665a";

// Format dates using Kenya's local timezone.
function formatDate(value) {
  if (!value) return "Not available";

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",

    timeStyle: "short",

    timeZone: "Africa/Nairobi",
  }).format(new Date(value)) + " EAT";
}

// ==========================================
// REUSABLE PDF DOCUMENT BUILDER
// ==========================================

// Collect the PDF in memory before sending it.
// This allows errors to be handled before HTTP headers
// and partial PDF bytes are sent to the browser.
export function buildPdf(title, farm, renderContent) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",

      margin: 45,

      info: {
        Title: title,

        Author: "Zizifarm",

        Subject: "Farm management document",
      },
    });

    const chunks = [];

    doc.on("data", (chunk) => {
      chunks.push(chunk);
    });

    doc.on("error", reject);

    doc.on("end", () => {
      resolve(Buffer.concat(chunks));
    });

    try {
      // ====================================
      // DOCUMENT HEADER
      // ====================================

      doc.font("Helvetica-Bold")
        .fontSize(26)
        .fillColor(GREEN)
        .text("ZIZIFARM");

      doc.font("Helvetica")
        .fontSize(10)
        .fillColor(GREY)
        .text("Your farm. Always within reach.");

      doc.moveDown();

      doc.moveTo(45, doc.y)
        .lineTo(550, doc.y)
        .strokeColor("#15803d")
        .stroke();

      doc.moveDown();

      doc.font("Helvetica-Bold")
        .fontSize(19)
        .fillColor(GREEN)
        .text(title);

      doc.moveDown(0.5);

      doc.font("Helvetica")
        .fontSize(10)
        .fillColor("#333333")
        .text(`Farm: ${farm.name}`)
        .text(`Location: ${farm.location}`)
        .text(`Country: ${farm.country || "Kenya"}`)
        .text(`Generated: ${formatDate(new Date())}`);

      doc.moveDown();

      // Insert content specific to the requested document.
      renderContent(doc);

      doc.moveDown();

      // ====================================
      // DOCUMENT DISCLAIMER
      // ====================================

      const livePayments =
        process.env.MPESA_ENV === "production" &&
        process.env.STRIPE_MODE === "live";

      if (!livePayments) {
        doc.font("Helvetica-Oblique")
          .fontSize(9)
          .fillColor(GREY)
          .text(
            "Payment-provider records may represent sandbox " +
            "or test transactions, not actual settlement."
          );
      }

      // Finish generating the PDF.
      doc.end();

    } catch (error) {
      doc.destroy();

      reject(error);
    }
  });
}

// ==========================================
// REUSABLE DOCUMENT COMPONENTS
// ==========================================

function heading(doc, title) {
  doc.moveDown(0.8);

  doc.font("Helvetica-Bold")
    .fontSize(13)
    .fillColor(GREEN)
    .text(title);

  doc.moveDown(0.4);
}

function line(doc, label, value) {
  doc.font("Helvetica")
    .fontSize(10.5)
    .fillColor("#333333")
    .text(`${label}: ${value}`, {
      lineGap: 3,
    });
}

// Display reusable financial information.
function financeSection(doc, finances) {
  line(
    doc,
    "Recorded income",
    formatMoney(finances.incomeMinor)
  );

  line(
    doc,
    "Recorded expenditure",
    formatMoney(finances.expenseMinor)
  );

  line(
    doc,
    "Net recorded cash flow",
    formatMoney(finances.netCashFlowMinor)
  );

  line(
    doc,
    "M-Pesa test collections",
    formatMoney(finances.mpesaMinor)
  );

  line(
    doc,
    "Stripe test collections",
    formatMoney(finances.stripeMinor)
  );
}

// ==========================================
// 1. FARM PERFORMANCE REPORT
// ==========================================

export function farmPdf(farm, summary) {
  return buildPdf(
    "Farm Performance Report",

    farm,

    (doc) => {
      line(
        doc,
        "Seven-day reporting period starts",
        formatDate(summary.periodStart)
      );

      heading(doc, "1. Livestock population");

      for (const item of summary.population) {
        line(
          doc,

          item.species,

          `${item.individualCount} individual animals, ` +
          `${item.groupPopulation} grouped animals, ` +
          `${item.groupCount} groups`
        );
      }

      line(
        doc,

        "Total livestock",

        summary.totalIndividualAnimals +
        summary.totalGroupAnimals
      );

      heading(doc, "2. Seven-day production");

      line(
        doc,
        "Milk",
        `${summary.production.milkLitres} litres`
      );

      line(
        doc,
        "Eggs",
        summary.production.eggs
      );

      line(
        doc,
        "Feed consumption",
        `${summary.production.feedKg} kg`
      );

      line(
        doc,
        "Wool",
        `${summary.production.woolKg} kg`
      );

      line(
        doc,
        "Reported group mortality",
        summary.production.groupDeaths
      );

      heading(doc, "3. Operational performance");

      line(
        doc,
        "Total assigned tasks (all time)",
        summary.operations.totalTasks
      );

      line(
        doc,
        "Verified tasks (all time)",
        summary.operations.verifiedTasks
      );

      line(
        doc,
        "Pending expense requests",
        summary.operations.pendingExpenses
      );

      line(
        doc,
        "Health dates due",
        summary.operations.healthDatesDue
      );

      heading(doc, "4. Seven-day financial summary");

      financeSection(doc, summary.finances);
    }
  );
}

// ==========================================
// 2. FINANCIAL STATEMENT
// ==========================================

export function financePdf(farm, finances) {
  return buildPdf(
    "Financial Statement",

    farm,

    (doc) => {
      heading(doc, "Summary of all recorded dates");

      financeSection(doc, finances);

      doc.moveDown();

      doc.font("Helvetica")
        .fontSize(10)
        .text(
          "This statement summarizes recorded cash flow. " +
          "It is not an audited financial statement or " +
          "a formal calculation of business profit."
        );
    }
  );
}

// ==========================================
// 3. CLAUDE AI REPORT
// ==========================================

export function aiPdf(farm, insight) {
  return buildPdf(
    "AI Farm Performance Report",

    farm,

    (doc) => {
      line(doc, "AI model", insight.model);

      line(
        doc,
        "Analysis generated",
        formatDate(insight.createdAt)
      );

      heading(doc, "AI-generated analysis");

      // Render AI output as ordinary document text.
      // Never execute AI-generated HTML or code.
      doc.font("Helvetica")
        .fontSize(11)
        .fillColor("#333333")
        .text(plainText(insight.content.text), {
          lineGap: 4,
        });

      heading(doc, "Important notice");

      doc.font("Helvetica")
        .fontSize(10)
        .text(
          "AI recommendations should be reviewed by the " +
          "farm owner. Consult a qualified veterinarian " +
          "for animal health concerns."
        );
    }
  );
}

// ==========================================
// 4. VERIFIED PAYMENT RECEIPT
// ==========================================

export function receiptPdf(farm, payment) {
  return buildPdf(
    "Test Payment Receipt",

    farm,

    (doc) => {
      heading(doc, "Payment information");

      line(
        doc,
        "Zizifarm payment ID",
        payment.id
      );

      line(
        doc,
        "Payment provider",
        payment.provider
      );

      line(
        doc,
        "Description",
        payment.description
      );

      line(
        doc,
        "Amount",
        formatMoney(payment.amountMinor)
      );

      line(
        doc,
        "Provider reference",
        payment.providerId || "Not available"
      );

      if (payment.receiptNumber) {
        line(
          doc,
          "Callback-reported receipt number",
          payment.receiptNumber
        );
      }

      line(
        doc,
        "Status",
        "VERIFIED TEST PAYMENT"
      );

      line(
        doc,
        "Verified at",
        formatDate(payment.verifiedAt)
      );

      doc.moveDown();

      doc.font("Helvetica-Bold")
        .fontSize(12)
        .fillColor(GREEN)
        .text("TEST TRANSACTION - NO LIVE SETTLEMENT");
    }
  );
}