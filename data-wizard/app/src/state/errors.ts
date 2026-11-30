/** Errors raised by session actions. */

/** Raised when sign-in is attempted with an email that matches no user. */
export class UnknownUserError extends Error {
  constructor(email: string) {
    super(`No user found for ${email}`);
    this.name = "UnknownUserError";
  }
}

/** Raised when an action needs a signed-in user but there is none. */
export class NotSignedInError extends Error {
  constructor() {
    super("No user is signed in");
    this.name = "NotSignedInError";
  }
}
