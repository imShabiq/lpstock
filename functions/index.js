const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");

// Set with: firebase functions:secrets:set DIALOG_ESMS_KEY
// This is the "esmsqk" API key from your Dialog eSMS account. Never hardcode it here.
const DIALOG_ESMS_KEY = defineSecret("DIALOG_ESMS_KEY");

// Business config -- edit these directly, they are not sensitive.
// Dialog eSMS expects numbers in international format without a leading "+".
const ALERT_PHONE_NUMBERS = ["94760791291"];
const SENDER_MASK = "Laundroplus";

const DIALOG_ESMS_URL = "https://e-sms.dialog.lk/api/v1/message-via-url/create/url-campaign";

exports.lowStockAlert = onDocumentUpdated(
  { document: "items/{itemId}", secrets: [DIALOG_ESMS_KEY] },
  async (event) => {
    const before = event.data.before.data() || {};
    const after = event.data.after.data();
    if (!after) return;

    const reorderLevel = Number(after.reorderLevel) || 0;
    if (reorderLevel <= 0) return; // no alert threshold set for this item

    const beforeQty = Number(before.qty) || 0;
    const afterQty = Number(after.qty) || 0;

    const wasLow = beforeQty <= reorderLevel;
    const isLow = afterQty <= reorderLevel;

    // Only fire the moment stock CROSSES into low, not on every write while it stays low.
    // It re-arms automatically once qty rises back above reorderLevel.
    if (!isLow || wasLow) return;

    const itemName = after.name || "An item";
    const unit = after.unit || "";
    const message = `Low stock alert: ${itemName} is at ${afterQty} ${unit} (reorder level ${reorderLevel}).`;

    const url = `${DIALOG_ESMS_URL}` +
      `?esmsqk=${encodeURIComponent(DIALOG_ESMS_KEY.value())}` +
      `&list=${encodeURIComponent(ALERT_PHONE_NUMBERS.join(","))}` +
      `&source_address=${encodeURIComponent(SENDER_MASK)}` +
      `&message=${encodeURIComponent(message)}`;

    try {
      const res = await fetch(url);
      const text = await res.text();
      logger.info("Dialog eSMS response", { itemName, afterQty, reorderLevel, response: text });
    } catch (err) {
      logger.error("Failed to send low-stock SMS", err);
    }
  }
);
