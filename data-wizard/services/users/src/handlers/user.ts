/** GET /users/user/{email}. */
import { notFound } from "../http.ts";
import { requireEmailParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/** Looks up a user by email and returns it, including `userId`. */
export const getUserByEmail: Handler = async ({ params, repository }) => {
  const email = requireEmailParam(params.email);
  const user = await repository.findUserByEmail(email);
  if (!user) throw notFound("User");
  return { status: 200, body: user };
};
