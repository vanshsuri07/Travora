import { Client, Databases, Users, Account } from "node-appwrite";
import { appwriteConfig } from "./client";

/**
 * Creates an admin client using the privileged Appwrite API key.
 * Used exclusively on the server for sensitive or proxied operations.
 */
export const createAdminClient = () => {
  const apiKey = appwriteConfig.apiKey || process.env.APPWRITE_API_KEY;
  if (!apiKey) {
    throw new Error("APPWRITE_API_KEY is not defined in the environment.");
  }

  const endpoint = appwriteConfig.endpointUrl || process.env.VITE_APPWRITE_API_ENDPOINT;
  const project = appwriteConfig.projectId || process.env.VITE_APPWRITE_PROJECT_ID;

  const client = new Client()
    .setEndpoint(endpoint!)
    .setProject(project!)
    .setKey(apiKey);

  return {
    client,
    get database() {
      return new Databases(client);
    },
    get users() {
      return new Users(client);
    },
  };
};

/**
 * Creates a session client authenticated with a user's short-lived JWT.
 * Used on the server to cryptographically verify who the calling user is.
 */
export const createSessionClient = (jwt: string) => {
  const endpoint = appwriteConfig.endpointUrl || process.env.VITE_APPWRITE_API_ENDPOINT;
  const project = appwriteConfig.projectId || process.env.VITE_APPWRITE_PROJECT_ID;

  const client = new Client()
    .setEndpoint(endpoint!)
    .setProject(project!)
    .setJWT(jwt);

  return {
    client,
    get account() {
      return new Account(client);
    },
  };
};
