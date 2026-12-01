import { type ActionFunctionArgs, data } from "react-router";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { parseMarkdownToJson, parseTripData } from "~/lib/utlis";
import { appwriteConfig } from "~/appwrite/client";
import { logger } from "~/lib/logger";
import { Client, Account, Databases, ID } from "appwrite";

const getVerifiedUser = async (request: Request) => {
  const jwt = request.headers.get("Authorization")?.replace("Bearer ", "");
  if (!jwt) return null;
  try {
    const client = new Client()
      .setEndpoint(appwriteConfig.endpointUrl)
      .setProject(appwriteConfig.projectId)
      .setJWT(jwt);
    const user = await new Account(client).get();
    return { user, userDatabase: new Databases(client) };
  } catch {
    return null; // invalid or expired token
  }
};

const hits = new Map<string, number[]>();

const isRateLimited = (id: string, max = 5, windowMs = 60 * 60 * 1000) => {
  const now = Date.now();
  const recent = (hits.get(id) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return true;
  recent.push(now);
  hits.set(id, recent);
  return false;
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const auth = await getVerifiedUser(request);
  if (!auth) {
    return data({ error: "Unauthorized" }, { status: 401 });
  }
  const { user, userDatabase } = auth;
  const userId = user.$id;

  if (isRateLimited(userId)) {
    return data({ error: "Too many requests, try again later" }, { status: 429 });
  }

  const {
    country,
    numberOfDays,
    travelStyle,
    interests,
    budget,
    groupType,
  } = await request.json();

  const days = Number(numberOfDays);
  if (!Number.isInteger(days) || days < 1 || days > 14) {
    return data({ error: "Invalid number of days" }, { status: 400 });
  }
  if (!country || typeof country !== "string" || country.trim().length === 0 || country.length > 60) {
    return data({ error: "Invalid country" }, { status: 400 });
  }

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
  const unsplashApiKey = process.env.UNSPLASH_ACCESS_KEY!;

  try {
    const prompt = `Generate a ${numberOfDays}-day travel itinerary for ${country} based on the following user information:
        Budget: '${budget}'
        Interests: '${interests}'
        TravelStyle: '${travelStyle}'
        GroupType: '${groupType}'
        Return the itinerary and lowest estimated price in a clean, non-markdown JSON format with the following structure:
        {
        "name": "A descriptive title for the trip",
        "description": "A brief description of the trip and its highlights not exceeding 100 words",
        "estimatedPrice": "Lowest average price for the trip in USD, e.g.$price",
        "duration": ${numberOfDays},
        "budget": "${budget}",
        "travelStyle": "${travelStyle}",
        "country": "${country}",
        "interests": ${interests},
        "groupType": "${groupType}",
        "bestTimeToVisit": [
          '🌸 Season (from month to month): reason to visit',
          '☀️ Season (from month to month): reason to visit',
          '🍁 Season (from month to month): reason to visit',
          '❄️ Season (from month to month): reason to visit'
        ],
        "weatherInfo": [
          '☀️ Season: temperature range in Celsius (temperature range in Fahrenheit)',
          '🌦️ Season: temperature range in Celsius (temperature range in Fahrenheit)',
          '🌧️ Season: temperature range in Celsius (temperature range in Fahrenheit)',
          '❄️ Season: temperature range in Celsius (temperature range in Fahrenheit)'
        ],
        "location": {
          "city": "name of the city or region",
          "coordinates": [latitude, longitude],
          "openStreetMap": "link to open street map"
        },
        "itinerary": [
        {
          "day": 1,
          "location": "City/Region Name",
          "activities": [
            {"time": "Morning", "description": "🏰 Visit the local historic castle and enjoy a scenic walk"},
            {"time": "Afternoon", "description": "🖼️ Explore a famous art museum with a guided tour"},
            {"time": "Evening", "description": "🍷 Dine at a rooftop restaurant with local wine"}
          ]
        },
        ...
        ]
        
    }Return the response as valid JSON wrapped in \`\`\`json blocks. Do not include any explanation or text outside the JSON block.`;

    const textResult = await genAI
      .getGenerativeModel({ model: 'gemini-2.5-flash' })
      .generateContent([prompt])

    const trip = parseMarkdownToJson(textResult.response.text());

    const interests_str = Array.isArray(interests) ? interests.join(" ") : interests;

    const imageResponse = await fetch(
      `https://api.unsplash.com/search/photos?query=${country} ${interests_str} ${travelStyle}&client_id=${unsplashApiKey}`
    );

    const imageUrls = (await imageResponse.json()).results?.slice(0, 3)
      .map((result: any) => result.urls?.regular || null) ?? [];


    const result = await userDatabase.createDocument(
      appwriteConfig.databaseId,
      appwriteConfig.tripCollectionId,
      ID.unique(),
      {
        tripDetails: JSON.stringify(trip),
        createdAt: new Date().toISOString(),
        imageUrls,
        userId,
      }
    )
    return data({ id: result.$id })
  } catch (error: any) {
    logger.error('Error generating travel plan:', error);
    return data(
      {
        error: error instanceof Error ? error.message : "Failed to generate travel plan",
        details: process.env.NODE_ENV === 'development' ? error.stack : undefined
      },
      { status: 500 }
    );
  }

}