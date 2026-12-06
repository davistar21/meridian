/**
 * DRAFT wording for the Section 84 certificate. Not legal advice: a lawyer
 * must check this against the current Evidence Act (including the Evidence
 * (Amendment) Act 2023) before real use. Edit only this file to change it.
 *
 * Placeholders in {braces} are filled in when the pack is built.
 */
export const CERTIFICATE_TEXT = {
  banner: "DRAFT: wording to be checked by a lawyer before use",
  title: "Certificate under Section 84 of the Evidence Act 2011 (as amended)",
  intro:
    "I, the undersigned, hold a responsible position in relation to the operation of the Meridian election-observation system used by the civil society organisation operating this deployment, and in particular to the computer process that produced the records listed in this certificate.",
  statements: [
    "The records listed below are contained in evidence pack {packId}, produced by the Meridian system on {generatedAt} for incident {incidentId}.",
    "Each record was captured on an accredited observer's phone and digitally signed on that phone at the time of capture. The system checked each signature and each chain of fingerprints (hashes) before accepting the record.",
    "Throughout the period in which the records were captured and stored, the system was used regularly to receive and store election-observation reports in the ordinary course of the activities of the civil society organisation operating this deployment.",
    "To the best of my knowledge and belief, throughout that period the system was operating properly, or, if not, any fault did not affect the production of the records or the accuracy of their contents.",
    "The fingerprint (SHA-256 hash) of each record is listed below. Anyone can recompute them with the Meridian offline verifier to confirm that no record has been altered since it was packed.",
    "Any output of automated analysis in this pack is labelled decision support only. It is not evidence of fact and was not relied on to produce the records.",
  ],
  closing: "I state the above to the best of my knowledge and belief.",
  signatureLines: ["Name:", "Position:", "Signature:", "Date:"],
} as const;
