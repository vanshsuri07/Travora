import type { ActionFunctionArgs } from "react-router";
import { stripe } from "~/lib/stripe";
import { createBooking } from "~/appwrite/trips";
import { logger } from "~/lib/logger";

export const action = async ({ request }: ActionFunctionArgs) => {
  // Only allow POST requests
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    const body = await request.text();
    const signature = request.headers.get("stripe-signature");

    if (!signature) {
      logger.error("No Stripe signature found");
      return new Response("No signature", { status: 400 });
    }

    let event;
    try {
      event = stripe.webhooks.constructEvent(
        body,
        signature,
        process.env.STRIPE_WEBHOOK_SECRET!
      );
    } catch (err: any) {
      logger.error("Webhook signature verification failed:", err.message);
      return new Response(`Webhook Error: ${err.message}`, { status: 400 });
    }

    logger.log("Webhook received:", event.type);

    // PRIMARY booking creation path.
    // This fires server-side the moment Stripe confirms payment, regardless
    // of whether the user's browser ever reaches /payment/success.
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as any;

      const { tripId, userId } = session.metadata ?? {};

      if (!tripId || !userId) {
        logger.error(
          "Webhook: missing tripId or userId in session metadata — cannot create booking",
          { tripId, userId }
        );
        // Return 200 so Stripe does not keep retrying; this is a data error, not transient
        return new Response("OK", { status: 200 });
      }

      logger.log("Webhook: creating booking via server-side handler");

      try {
        // createBooking is idempotent — if the success page already wrote
        // the record first it will find it and skip the duplicate write.
        const booking = await createBooking(tripId, userId);

        if (booking) {
          logger.log("Webhook: booking created (or already existed)");
        } else {
          logger.error("Webhook: createBooking returned null — check Appwrite permissions");
        }
      } catch (bookingError) {
        logger.error("Webhook: failed to create booking:", bookingError);
        // Return 500 so Stripe retries delivery (up to 3 days / 7 attempts)
        return new Response("Booking creation failed", { status: 500 });
      }
    }

    if (event.type === "payment_intent.succeeded") {
      logger.log("Webhook: payment_intent.succeeded — no action required (handled via checkout.session.completed)");
    }

    return new Response("OK", { status: 200 });

  } catch (error: any) {
    logger.error("Webhook handler error:", error);
    return new Response(`Webhook Error: ${error.message}`, { status: 400 });
  }
};