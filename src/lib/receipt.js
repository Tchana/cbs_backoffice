import { jsPDF } from "jspdf";
import { formatMoney } from "../services/RegistrarManagement";

const FEE_LABELS = {
  registration_fee: "Inscription / Registration fee",
  school_fee: "Frais de scolarité / School fees",
};
const METHOD_LABELS = {
  cash: "Espèces / Cash",
  orange_money: "Orange Money",
  mtn_momo: "MTN Mobile Money",
  mobile_money: "Mobile money",
  bank_transfer: "Virement / Bank transfer",
  card: "Carte / Card",
  other: "Autre / Other",
};

const BROWN = [74, 44, 10];
const GOLD = [240, 192, 64];
const CREAM = [253, 243, 208];
const IVORY = [250, 245, 238];
const INK = [44, 26, 8];
const MUTED = [130, 112, 92];
const GREEN = [34, 110, 60];
const RED = [180, 35, 24];

const loadLogo = async () => {
  try {
    const blob = await (await fetch("/cbs-emblem.png")).blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

export const buildReceipt = async (r) => {
  const doc = new jsPDF({ unit: "mm", format: "a5", compress: true });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const left = 12;
  const right = width - 12;
  const middle = width / 2;

  const write = (value, x, y, { size = 10, bold = false, color = INK, align = "left", spacing = 0 } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(...color);
    // jsPDF measures aligned text without letter spacing, so correct for it here.
    const extra = spacing * Math.max(0, String(value).length - 1);
    const shift = align === "right" ? extra : align === "center" ? extra / 2 : 0;
    doc.text(value, x - shift, y, { align, charSpace: spacing });
  };
  const caption = (value, x, y, options = {}) =>
    write(value.toUpperCase(), x, y, { size: 7, color: MUTED, spacing: 0.25, ...options });
  const fill = (color, x, y, w, h, radius = 0) => {
    doc.setFillColor(...color);
    if (radius) doc.roundedRect(x, y, w, h, radius, radius, "F");
    else doc.rect(x, y, w, h, "F");
  };

  // Header
  fill(BROWN, 0, 0, width, 38);
  fill(GOLD, 0, 38, width, 1.6);
  const logo = await loadLogo();
  if (logo) {
    const { width: w, height: h } = doc.getImageProperties(logo);
    doc.addImage(logo, "PNG", left, 9, 36, (36 * h) / w);
  }
  write("Center for Biblical Studies", right, 18, { size: 14, bold: true, color: [255, 255, 255], align: "right" });
  write("REÇU DE PAIEMENT  |  PAYMENT RECEIPT", right, 25, { size: 7.5, bold: true, color: GOLD, align: "right", spacing: 0.2 });

  // Number and date
  caption("Reçu N° / Receipt No.", left, 49);
  write(r.receipt_number, left, 55, { size: 12, bold: true, color: BROWN });
  caption("Date", right, 49, { align: "right" });
  write(
    new Date(r.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
    right, 55, { size: 11, align: "right" }
  );
  doc.setDrawColor(...GOLD).setLineWidth(0.4).line(left, 60, right, 60);

  // Who paid on the left, who received on the right
  const column = (right - left) / 2 - 4;
  const party = (title, name, phone, x, align) => {
    caption(title, x, 68, { align });
    doc.setFont("helvetica", "bold").setFontSize(11);
    const lines = doc.splitTextToSize(String(name || "-"), column);
    lines.forEach((line, i) => write(line, x, 74 + i * 5, { size: 11, bold: true, align }));
    const y = 74 + (lines.length - 1) * 5 + 5.5;
    write(`Tél. ${phone || "-"}`, x, y, { size: 9, color: MUTED, align });
    return y;
  };
  const partiesEnd = Math.max(
    party("Payé par / Paid by", r.student_name || r.student_email, r.student_phone, left, "left"),
    party("Reçu par / Received by", r.received_by, r.receiver_phone, right, "right")
  );

  // Amount
  let y = partiesEnd + 7;
  fill(CREAM, left, y, right - left, 28, 3);
  fill(GOLD, left, y + 5, 1.4, 18);
  fill(GOLD, right - 1.4, y + 5, 1.4, 18);
  caption("Montant reçu / Amount received", middle, y + 8, { align: "center" });
  write(formatMoney(r.amount), middle, y + 21, { size: 26, bold: true, color: BROWN, align: "center" });
  y += 33;

  // Details: label on the left, value on the right
  const details = [
    ["Objet / Payment for", FEE_LABELS[r.fee_type]],
    ["Mode de paiement / Method", METHOD_LABELS[r.payment_method] || r.payment_method],
    r.year_name && ["Année / Academic year", r.year_name],
    r.reference && ["Référence", r.reference],
  ].filter(Boolean);
  details.forEach(([label, value], i) => {
    doc.setFont("helvetica", "bold").setFontSize(9.5);
    const lines = doc.splitTextToSize(String(value || "-"), 66);
    const rowHeight = 4.5 * lines.length + 4.5;
    if (i % 2 === 0) fill(IVORY, left, y, right - left, rowHeight);
    write(label, left + 3, y + 5.8, { size: 8.5, color: MUTED });
    lines.forEach((line, n) => write(line, right - 3, y + 5.8 + n * 4.5, { size: 9.5, bold: true, align: "right" }));
    y += rowHeight;
  });

  // Running balance; the last box turns green once nothing is left to pay
  if (r.fee_due != null) {
    y += 4;
    const gap = 2;
    const box = (right - left - 2 * gap) / 3;
    const settled = Number(r.balance) === 0;
    [
      ["Total à payer", formatMoney(r.fee_due), IVORY, MUTED, INK],
      ["Déjà payé", formatMoney(r.paid_to_date), IVORY, MUTED, GREEN],
      settled
        ? ["Soldé / Paid in full", formatMoney(r.balance), GREEN, [255, 255, 255], [255, 255, 255]]
        : ["Reste / Balance", formatMoney(r.balance), BROWN, GOLD, [255, 255, 255]],
    ].forEach(([label, value, background, labelColor, color], i) => {
      const x = left + i * (box + gap);
      fill(background, x, y, box, 17, 2);
      caption(label, x + box / 2, y + 6, { align: "center", color: labelColor, size: 6.5 });
      write(value, x + box / 2, y + 12.8, { size: 10.5, bold: true, color, align: "center" });
    });
  }

  // Footer
  write("Merci pour votre paiement.  |  Thank you for your payment.", middle, height - 15, {
    size: 8.5,
    color: MUTED,
    align: "center",
  });
  fill(GOLD, 0, height - 9, width, 1.2);
  fill(BROWN, 0, height - 7.8, width, 7.8);

  if (r.voided) {
    write("ANNULÉ / VOID", middle, 125, { size: 38, bold: true, color: RED, align: "center" });
  }
  return doc;
};

export const downloadReceipt = async (receipt) => {
  (await buildReceipt(receipt)).save(`recu-${receipt.receipt_number}.pdf`);
};
