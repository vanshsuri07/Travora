export interface UserData {
  name: string;
  email: string;
  joinedAt: string;
  /**
   * The user's role in the system.
   * Stored in AppWrite as the "status" field for legacy reasons.
   * Always use this field in code; never read raw "status" from DB docs directly.
   */
  status: 'user' | 'admin'; // role: 'user' | 'admin' — kept as "status" for DB compatibility
  imageUrl: string;
  accountId: string;
}