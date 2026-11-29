import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const webpush = require("web-push") as typeof import("web-push");

import { getPool } from "./database.js";

let vapidConfigured = false;

function configureVapid(): boolean {
  if (vapidConfigured) return true;

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;

  if (!publicKey || !privateKey || !subject) {
    console.error("Web Push is not configured.");
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    return true;
  } catch (error) {
    console.error("Could not configure Web Push:", error);
    return false;
  }
}

export async function notifyConversationMembers(
  conversationId: string,
  senderId: string
): Promise<void> {
  if (!configureVapid()) return;
  console.log("[Push] VAPID configured; processing notification.");

  try {
    const pool = await getPool();

    const result = await pool.query(
      `SELECT
         ps.id,
         ps.endpoint,
         ps.p256dh,
         ps.auth
       FROM push_subscriptions ps
       JOIN conversation_members cm
         ON cm.user_id = ps.user_id
       WHERE cm.conversation_id = $1
         AND cm.user_id <> $2
         AND cm.left_at IS NULL`,
      [conversationId, senderId]
    );
      console.log("[Push] Recipient devices found:", result.rows.length);

    const payload = JSON.stringify({
      title: "NEXUS",
      body: "You have a new message",
      conversationId
    });

    for (const subscription of result.rows) {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth
            }
          },
          payload
        );
          console.log("[Push] Provider accepted notification.");
      } catch (error: unknown) {
        const statusCode =
          typeof error === "object" && error !== null && "statusCode" in error
            ? (error as { statusCode?: number }).statusCode
            : undefined;

        if (statusCode === 404 || statusCode === 410) {
          await pool.query(
            "DELETE FROM push_subscriptions WHERE id = $1",
            [subscription.id]
          );
        } else {
          console.error("Push delivery failed:", statusCode ?? "unknown error");
        }
      }
    }
  } catch (error) {
    console.error("Push notification service error:", error);
  }
}
