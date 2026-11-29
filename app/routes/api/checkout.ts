import type { ActionFunctionArgs } from "react-router";
import { stripe } from "~/lib/stripe";
import { logger } from "~/lib/logger";

export const action = async (args: ActionFunctionArgs) => {
  try {
    const formData = await args.request.json();
    const { name, description, images, price, tripId, userId } = formData;

    if (!userId) {
      return new Response(
        JSON.stringify({ error: "userId is required to create a booking" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const amount = Math.round(
      Number(price.toString().replace(/[^0-9.]/g, "")) * 100
    );

    if (isNaN(amount)) {
      throw new Error(`Invalid price: ${price}`);
    }

    // ✅ Get the base URL from the request
    const url = new URL(args.request.url);
    const baseUrl = `${url.protocol}//${url.host}`;

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name, description, images },
            unit_amount: amount,
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: `${baseUrl}/payment/success?tripId=${tripId}`,
      cancel_url: `${baseUrl}/payment/cancel`,
      // tripId and userId are both stored here so the webhook can create
      // the booking record reliably, even if the browser never loads /payment/success
      metadata: { tripId, userId },
    });

    return Response.json({ sessionId: session.id });
  } catch (err: any) {
    logger.error("Stripe checkout error:", err);
    return new Response(
      JSON.stringify({ error: err.message || "Checkout failed" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
};
