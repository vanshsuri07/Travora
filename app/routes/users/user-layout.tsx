import { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router';
import { motion } from 'framer-motion';
import UpcomingTrips from '~/components/UpcomingTrips';
import WelcomeSection from '~/components/Welcome';
import Wishlist from '~/components/Wishlist';
import RecommendedTrips from '../../components/RecommendedTrips';
import { getUserBookedTrips, getUserTrips, updateUserWishlist } from '~/appwrite/trips';
import { getUser, type CurrentUser } from '~/appwrite/auth';
import { parseTripData } from '~/lib/utlis';
import { allTrips } from '~/constants';
import LayoutSkeleton from '~/components/LayoutSkeleton';
import { logger } from '~/lib/logger';

const sectionVariants = {
hidden: { opacity: 0, y: 50 },
visible: {
  opacity: 1,
  y: 0,
  transition: {
    duration: 0.8,
    ease: [0.6, -0.05, 0.01, 0.99] as const // A nice easing curve
  }
}
};
type UserTrip = ReturnType<typeof parseTripData> & {
  $id: string;
  id: string;
  imageUrls: string[];
};


const UserLayout = () => {
  const [userTrips, setUserTrips] = useState<UserTrip[]>([]);
  const [generatedTrips, setGeneratedTrips] = useState<UserTrip[]>([]);
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [authChecked, setAuthChecked] = useState(false);
  


  // Keep the transformed trips for RecommendedTrips (demo data)
  const transformedTrips = allTrips.map(trip => ({
    ...trip,
    $id: trip.id.toString(),
    id: trip.id.toString(),
    interests: trip.tags,
    estimatedPrice: parseFloat(trip.estimatedPrice.replace(/[^0-9.]/g, '')) || 0
  }));

  const formatTripDocs = (docs: Array<{ $id: string; tripDetails: string; imageUrls?: string[] }>): UserTrip[] =>
    docs.flatMap(({ $id, tripDetails, imageUrls }) => {
      const trip = parseTripData(tripDetails);
      return trip ? [{ ...trip, $id, id: $id, imageUrls: imageUrls ?? [] }] : [];
    });

  // Fetch trips the user has actually booked (for UpcomingTrips)
  const fetchUserTrips = async (currentUser: CurrentUser): Promise<UserTrip[]> => {
    try {
      logger.log('Fetching booked trips for user');
      const bookedDocs = await getUserBookedTrips(currentUser.$id);
      logger.log('Booked trips retrieved successfully');
      return formatTripDocs(bookedDocs as any);
    } catch (error) {
      logger.error('Error fetching booked trips:', error);
      throw error;
    }
  };

  // Single useEffect for authentication and data loading
  useEffect(() => {
    const initializeUserData = async () => {
      try {
        setLoading(true);
        setError(null);
        
        // Check authentication
        const currentUser = await getUser();
        logger.log('User data loaded');
        
        if (!currentUser) {
          setAuthChecked(true);
          setLoading(false);
          return; // Will trigger redirect
        }
        
        // Set user data
        setUser(currentUser);
        setWishlist(currentUser.wishlist || []);
        setAuthChecked(true);
        
        // Fetch booked trips for UpcomingTrips and generated trips for Wishlist lookup
        const [booked, generatedRes] = await Promise.all([
          fetchUserTrips(currentUser),
          getUserTrips(currentUser.accountId, 10, 0),
        ]);
        setUserTrips(booked);
        setGeneratedTrips(formatTripDocs(generatedRes.userTrips as any));
        
      } catch (err) {
        logger.error('Error initializing user data:', err);
        setError(err instanceof Error ? err.message : 'Failed to load user data');
        setAuthChecked(true);
      } finally {
        setLoading(false);
      }
    };

    initializeUserData();
  }, []);

  const toggleWishlist = useCallback(async (tripId: string) => {
    if (!user) return;
    
    const newWishlist = wishlist.includes(tripId)
      ? wishlist.filter(id => id !== tripId)
      : [...wishlist, tripId];

    setWishlist(newWishlist);

    try {
      await updateUserWishlist(user.accountId, newWishlist);
    } catch (error) {
      logger.error('Error updating wishlist:', error);
      // Revert wishlist on error
      setWishlist(wishlist);
    }
  }, [user, wishlist]);

  const refetchTrips = async () => {
    if (!user) return;
    
    try {
      setError(null);
      const trips = await fetchUserTrips(user);
      setUserTrips(trips);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh trips');
      logger.log(err instanceof Error ? err.message : 'Unknown error');
    }
  };

  const uniqueTripsForWishlist = Array.from(
    new Map(
      [...userTrips, ...generatedTrips, ...transformedTrips].map((trip) => [trip.id, trip])
    ).values()
  );

  const wishlistedTrips = uniqueTripsForWishlist.filter(trip => wishlist.includes(trip.id));

  // Show loading while checking authentication
   if (loading) {
    return <LayoutSkeleton />;
  }

  // Redirect to sign-in if not authenticated
  if (!user) {
    return <Navigate to="/sign-in" replace />;
  }

  return (
    <div className='bg-white'>
      <WelcomeSection />

      <motion.div
        className="px-4 sm:px-6 lg:px-5 py-10 space-y-5"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
      >  
       <motion.section
          variants={sectionVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.1 }}
        >
          
            <UpcomingTrips 
              trips={userTrips} 
              onFetchTrips={refetchTrips}
              wishlist={wishlist}
              onToggleWishlist={toggleWishlist}
            />
        </motion.section>

        <motion.section
  id="wishlist"
  variants={sectionVariants}
  initial="hidden"
  whileInView="visible"
  viewport={{ once: true, amount: 0.1 }}
>
 
  <Wishlist
    wishlistedTrips={wishlistedTrips}
    toggleWishlist={toggleWishlist}
  />
</motion.section>

        <motion.section
          variants={sectionVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.1 }}
        >
          
          <RecommendedTrips 
            trips={transformedTrips} 
            wishlist={wishlist}
            onToggleWishlist={toggleWishlist}
          />
        </motion.section>
      </motion.div>
    </div>
  );
};

export default UserLayout;