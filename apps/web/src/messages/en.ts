/**
 * English copy, the source for every other language. Components read text
 * from here, never hard-code it. Keys are grouped by screen.
 * Style: sentence case, contractions, verbs first, no "please" or "successfully".
 */
export const en = {
  common: {
    retry: "Try again",
    cancel: "Cancel",
    back: "Back",
    offline: "No signal. Reports are safe on this phone and will send by themselves.",
    mockData: "Mock data",
  },
  capture: {
    appName: "Notes",
    recordVideo: "Record video",
    takePhoto: "Take photo",
    sendReport: "Send report",
    saveForLater: "Save for later",
    outbox: "Outbox",
    liveOnly: "Live camera only. Nothing from your gallery.",
  },
  enrol: {
    title: "Join your ward for election day",
    body: "Scan the code your accreditation officer shows you. It works once, for one ward, on one day.",
    codeLabel: "Or type the code",
    join: "Join ward",
    privacy:
      "Your name stays off this phone. The code gives you an anonymous ID for this ward. Not even the officer can tell which reports are yours.",
  },
  signIn: {
    title: "Sign in to the situation room",
    body: "For CSO staff. Observers don't sign in; they join a ward with a code.",
    email: "Work email",
    password: "Password",
    code: "Authenticator code",
    codeHint: "The six-digit code from your authenticator app.",
    submit: "Sign in",
    submitting: "Signing in…",
    wrong: "Email, password or code is wrong. Check them and try again.",
    rateLimited: "Too many sign-in attempts. Wait a few minutes, then try again.",
    offline: "Couldn't reach Meridian. Check your connection and try again.",
    failed: "Sign-in didn't work. Try again.",
    emailInvalid: "Enter your work email.",
    passwordInvalid: "Enter your password.",
    codeInvalid: "Enter all six digits.",
    mockHint: "Mock sign-in: admin@demo.meridian, demo-password, code 123456.",
  },
  account: {
    signOut: "Sign out",
    signingOut: "Signing out…",
    signOutFailed: "Couldn't sign out. Try again.",
  },
  roles: {
    admin: "Admin",
    accreditation_officer: "Accreditation officer",
    vetted_analyst: "Vetted analyst",
    volunteer: "Volunteer",
    legal: "Legal",
  },
  dashboard: {
    incidents: "Incidents",
    observers: "Observers",
    evidence: "Evidence",
    accessLog: "Access log",
    admin: "Admin",
    skipToContent: "Skip to content",
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Messages = Widen<typeof en>;
