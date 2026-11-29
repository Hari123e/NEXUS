import { Router } from "express";
import { getPool } from "../database.js";

const router = Router();

router.get("/config", (_req, res) => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!publicKey) {
    return res.status(503).json({ error: "Push notifications are not configured." });
  }
  return res.json({ publicKey });
});


function validSubscription(value: any): boolean {
  if (!value || typeof value !== "object") return false;

  if (
    typeof value.endpoint !== "string" ||
    typeof value.keys?.p256dh !== "string" ||
    typeof value.keys?.auth !== "string"
  ) {
    return false;
  }

  try {
    const endpoint = new URL(value.endpoint);

    return (
      endpoint.protocol === "https:" &&
      endpoint.hostname.length > 0 &&
      value.endpoint.length <= 2048 &&
      /^[A-Za-z0-9_-]{20,200}$/.test(value.keys.p256dh) &&
      /^[A-Za-z0-9_-]{10,100}$/.test(value.keys.auth)
    );
  } catch {
    return false;
  }
}

// Register this browser/device
router.post("/subscribe", async (req, res) => {
  const user = res.locals.user;
  const subscription = req.body?.subscription;

  if (!validSubscription(subscription)) {
    return res.status(400).json({
      error: "Invalid push subscription."
    });
  }

  try {
    const pool = await getPool();

    await pool.query(
      `INSERT INTO push_subscriptions (
         user_id,
         endpoint,
         p256dh,
         auth
       )
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint)
       DO UPDATE SET
         user_id = EXCLUDED.user_id,
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         updated_at = NOW()`,
      [
        user.id,
        subscription.endpoint,
        subscription.keys.p256dh,
        subscription.keys.auth
      ]
    );

    return res.status(201).json({
      success: true,
      message: "This device is registered for notifications."
    });
  } catch (error) {
    console.error("Push subscription error:", error);

    return res.status(500).json({
      error: "Could not register this device."
    });
  }
});

// Remove this browser/device registration
router.delete("/subscribe", async (req, res) => {
  const user = res.locals.user;
  const endpoint = req.body?.endpoint;

  if (typeof endpoint !== "string" || endpoint.length > 2048) {
    return res.status(400).json({
      error: "Invalid subscription endpoint."
    });
  }

  try {
    const pool = await getPool();

    await pool.query(
      `DELETE FROM push_subscriptions
       WHERE user_id = $1
         AND endpoint = $2`,
      [user.id, endpoint]
    );

    return res.json({ success: true });
  } catch (error) {
    console.error("Push unsubscribe error:", error);

    return res.status(500).json({
      error: "Could not remove this device."
    });
  }
});

// Check whether this account has registered devices
router.get("/status", async (_req, res) => {
  const user = res.locals.user;

  try {
    const pool = await getPool();

    const result = await pool.query(
      `SELECT COUNT(*)::int AS device_count
       FROM push_subscriptions
       WHERE user_id = $1`,
      [user.id]
    );

    return res.json({
      enabled: result.rows[0].device_count > 0,
      deviceCount: result.rows[0].device_count
    });
  } catch (error) {
    console.error("Push status error:", error);

    return res.status(500).json({
      error: "Could not check notification status."
    });
  }
});

export default router;
