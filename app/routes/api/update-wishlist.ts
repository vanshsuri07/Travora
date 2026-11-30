import { type ActionFunctionArgs, data } from "react-router";
import { Query } from "node-appwrite";
import { createAdminClient, createSessionClient } from "~/appwrite/server";
import { appwriteConfig } from "~/appwrite/client";
import { logger } from "~/lib/logger";

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") {
    return data({ error: "Method not allowed" }, { status: 405 });
  }

  try {
    const jwt = request.headers.get("x-appwrite-jwt");
    if (!jwt) {
      return data({ error: "Unauthorized: Missing authentication token" }, { status: 401 });
    }

    // 1. Authenticate the caller cryptographically using Appwrite JWT
    const { account } = createSessionClient(jwt);
    let authUser;
    try {
      authUser = await account.get();
    } catch (authError) {
      logger.error("Invalid or expired session token:", authError);
      return data({ error: "Unauthorized: Invalid or expired session token" }, { status: 401 });
    }

    if (!authUser?.$id) {
      return data({ error: "Unauthorized: User not found" }, { status: 401 });
    }

    // 2. Parse and validate wishlist payload
    const body = await request.json();
    const { wishlist } = body;

    if (!Array.isArray(wishlist)) {
      return data({ error: "Invalid payload: wishlist must be an array of trip IDs" }, { status: 400 });
    }

    // Sanitize elements to ensure they are all strings
    const sanitizedWishlist = wishlist.filter((item): item is string => typeof item === "string");

    // 3. Find user profile document via Admin SDK
    const { database: adminDb } = createAdminClient();
    const dbId = appwriteConfig.databaseId || process.env.VITE_APPWRITE_DATABASE_ID;
    const userCollId = appwriteConfig.userCollectionId || process.env.VITE_APPWRITE_USERS_COLLECTION_ID;

    const userDocs = await adminDb.listDocuments(
      dbId!,
      userCollId!,
      [Query.equal("accountId", authUser.$id), Query.limit(1)]
    );

    if (userDocs.total === 0 || !userDocs.documents[0]) {
      return data({ error: "User profile document not found" }, { status: 404 });
    }

    const docId = userDocs.documents[0].$id;

    // 4. Update ONLY the wishlist field with privileged server client.
    // Notice: Any role or status field sent by the client is completely ignored.
    const updatedUser = await adminDb.updateDocument(
      dbId!,
      userCollId!,
      docId,
      {
        wishlist: sanitizedWishlist,
      }
    );

    return data({ success: true, wishlist: updatedUser.wishlist });
  } catch (error: any) {
    logger.error("Error in update-wishlist API:", error);
    return data(
      { error: error?.message || "Failed to update wishlist" },
      { status: 500 }
    );
  }
};
