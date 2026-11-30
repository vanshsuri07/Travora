import {account, appwriteConfig, database} from "~/appwrite/client";
import {ID, Query} from "appwrite";
import { logger } from "~/lib/logger";

export const getAllTrips = async (limit: number, offset: number) => {
    const allTrips = await database.listDocuments(
        appwriteConfig.databaseId,
        appwriteConfig.tripCollectionId,
        [Query.limit(limit), Query.offset(offset), Query.orderDesc('createdAt')]
    )

    if(allTrips.total === 0) {
        logger.error('No trips found');
        return { allTrips: [], total: 0 }
    }

    return {
        allTrips: allTrips.documents,
        total: allTrips.total,
    }
}
export const getUserBookedTrips = async (userId: string) => {
  const { documents: bookings } = await database.listDocuments(
    appwriteConfig.databaseId,
    appwriteConfig.bookingCollectionId,
    [Query.equal("userId", userId), Query.limit(100)]
  );

  const tripIds = [...new Set(bookings.map((b) => b.tripId as string))];
  if (tripIds.length === 0) return [];

  const { documents } = await database.listDocuments(
    appwriteConfig.databaseId,
    appwriteConfig.tripCollectionId,
    [Query.equal("$id", tripIds), Query.limit(100)]
  );
  return documents;
};
// NEW: Function to get trips for a specific user
export const getUserTrips = async (userId: string, limit: number = 10, offset: number = 0) => {
    try {
        if (!userId) {
            throw new Error('User ID is required');
        }

        const userTrips = await database.listDocuments(
            appwriteConfig.databaseId,
            appwriteConfig.tripCollectionId,
            [
                Query.equal('userId', userId), // Filter by user ID
                Query.limit(limit),
                Query.offset(offset),
                Query.orderDesc('createdAt') // Order by creation date (newest first)
            ]
        );

        if(userTrips.total === 0) {
            logger.log('No trips found for user');
            return { userTrips: [], total: 0 }
        }

        return {
            userTrips: userTrips.documents,
            total: userTrips.total,
        };
    } catch (error) {
        logger.error('Error fetching user trips:', error);
        throw error;
    }
};

// NEW: Function to get upcoming trips for a user (if you have status/date fields)
export const getUpcomingUserTrips = async (userId: string, limit: number = 10, offset: number = 0) => {
    try {
        if (!userId) {
            throw new Error('User ID is required');
        }

        const upcomingTrips = await database.listDocuments(
            appwriteConfig.databaseId,
            appwriteConfig.tripCollectionId,
            [
                Query.equal('userId', userId), // Filter by user ID
                // Add more filters here if you have status or date fields
                // Query.equal('status', 'upcoming'),
                // Query.greaterThan('startDate', new Date().toISOString()),
                Query.limit(limit),
                Query.offset(offset),
                Query.orderDesc('createdAt')
            ]
        );

        if(upcomingTrips.total === 0) {
            logger.log('No upcoming trips found for user');
            return { upcomingTrips: [], total: 0 }
        }

        return {
            upcomingTrips: upcomingTrips.documents,
            total: upcomingTrips.total,
        };
    } catch (error) {
        logger.error('Error fetching upcoming user trips:', error);
        throw error;
    }
};

export const getTripById = async (tripId: string) => {
    const trip = await database.getDocument(
        appwriteConfig.databaseId,
        appwriteConfig.tripCollectionId,
        tripId
    );

    if(!trip.$id) {
        logger.log('Trip not found')
        return null;
    }

    return trip;
}


export const updateUserWishlist = async (userId: string, wishlist: string[]) => {
    try {
        // Securely create a short-lived Appwrite JWT from the client session
        const { jwt } = await account.createJWT();

        // Forward to our secure server-side endpoint which updates wishlist via Server SDK
        const response = await fetch('/api/update-wishlist', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Appwrite-JWT': jwt,
            },
            body: JSON.stringify({ wishlist }),
        });

        if (!response.ok) {
            const errorResult = await response.json().catch(() => ({}));
            throw new Error(errorResult.error || `HTTP error ${response.status}`);
        }

        const result = await response.json();
        return result;
    } catch (error) {
        logger.error('Error updating wishlist:', error);
        return null;
    }
};

export const getExistingBooking = async (tripId: string, userId: string) => {
    try {
        const { documents, total } = await database.listDocuments(
            appwriteConfig.databaseId,
            appwriteConfig.bookingCollectionId,
            [
                Query.equal('tripId', tripId),
                Query.equal('userId', userId),
                Query.limit(1),
            ]
        );
        return total > 0 ? documents[0] : null;
    } catch (error) {
        logger.error('Error checking existing booking:', error);
        return null;
    }
};

export const createBooking = async (tripId: string, userId: string) => {
    try {
        // Idempotency guard — webhook and success page may both attempt this
        const existing = await getExistingBooking(tripId, userId);
        if (existing) {
            logger.log('Booking already exists, skipping duplicate creation');
            return existing;
        }

        const booking = await database.createDocument(
            appwriteConfig.databaseId,
            appwriteConfig.bookingCollectionId,
            ID.unique(),
            { tripId, userId }
        );
        return booking;
    } catch (error) {
        logger.error('Error creating booking:', error);
        return null;
    }
}

// Add this to your getUserBookings function temporarily
export const getUserBookings = async (userId: string) => {
    try {
        logger.log('getUserBookings called');
        
        // First, get ALL bookings to see what's in the collection
        const allBookings = await database.listDocuments(
            appwriteConfig.databaseId,
            appwriteConfig.bookingCollectionId,
            [] // No filters - get everything
        );
        logger.log('All bookings retrieved');
        
        // Then try your original query
        const bookings = await database.listDocuments(
            appwriteConfig.databaseId,
            appwriteConfig.bookingCollectionId,
            [Query.equal("userId", userId)]
        );
        logger.log('Filtered bookings retrieved');
        
        return bookings.documents;
    } catch (error) {
        logger.error('Error fetching user bookings:', error);
        return [];
    }
};