import { AskResponse, VoterRequest } from "@meridian/core";
import { parseBody, route } from "@/server/http/route";
import { askQuestion } from "@/server/voter/service";

/** POST /api/voter/ask - a cited answer about how voting works. Signed out; nothing is stored. */
export const POST = route(async ({ req }) => {
  const { text, language } = await parseBody(req, VoterRequest);
  return AskResponse.parse(await askQuestion(text, language));
});
