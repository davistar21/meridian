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
