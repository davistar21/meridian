import type { IncidentType } from "./enums";

/**
 * INEC's Regulations and Guidelines for the Conduct of Elections, 2026.
 *
 * Cite this as "published by INEC", never as "gazetted". The PDF is scanned;
 * `docs/sources/inec-2026-regulations-and-guidelines.ocr.txt` is a searchable
 * OCR copy, and the PDF remains authoritative for quotations.
 */
export const INEC_GUIDELINES_2026 = {
  publisher: "Independent National Electoral Commission (INEC)",
  title: "Regulations and Guidelines for the Conduct of Elections, 2026",
  citation:
    "INEC, Regulations and Guidelines for the Conduct of Elections, 2026 (published by INEC)",
  url: "https://www.inecnigeria.org/documents/guidelines/REGULATIONS-AND-GUIDELINES-FOR-2026.pdf",
  retrieved: "2026-12-01",
  sha256: "658cb09b5163a8a8767ceaa9863414f04239959dda6d70de5479fd7635f2a7c0",
} as const;

export interface IncidentClause {
  /** Clause number in the 2026 Regulations and Guidelines, or null if none applies. */
  clause: number | null;
  /** The clause heading as printed in the guidelines, or null if none applies. */
  clauseTitle: string | null;
  /** One-line plain-language summary for the dashboard. */
  summary: string;
  /** Other clauses an analyst may want to read alongside the primary one. */
  relatedClauses?: readonly number[];
  /** Caveat when the guidelines do not squarely cover the incident type. */
  note?: string;
}

/**
 * The dashboard imports this record directly, so the clause display and the
 * classifier share one taxonomy. `other` deliberately has no clause.
 */
export const INCIDENT_CLAUSES: Record<IncidentType, IncidentClause> = {
  late_opening: {
    clause: 19,
    clauseTitle: "Commencement of Polls",
    summary:
      "The Presiding Officer must declare the polling unit open at 8:30am, after displaying the empty ballot box and confirming zero BVAS accreditation data.",
    relatedClauses: [21],
  },
  bvas_failure: {
    clause: 26,
    clauseTitle: "Sustained Malfunction or Replacement of BVAS and Continuation",
    summary:
      "A sustained BVAS malfunction suspends accreditation until a replacement arrives; if none is available by 2:30pm, voting continues the following day.",
    relatedClauses: [22, 65],
  },
  over_voting: {
    clause: 43,
    clauseTitle: "Over Voting",
    summary:
      "Where votes cast exceed accredited voters, the polling unit result is cancelled; where BVAS was resisted or not used, the unit is credited with zero votes.",
    relatedClauses: [44, 61],
  },
  ballot_snatching: {
    clause: 68,
    clauseTitle: "Managing the Margin of Lead Principle",
    summary:
      "Violent disruption, destruction or snatching of ballot papers, result sheets or balloting materials is met by regenerating results or announcing a fresh election.",
    relatedClauses: [63, 99, 100],
    note: "Clause 68 addresses result sheets and balloting materials; ballot-box snatching itself is prosecuted under the Electoral Act 2026.",
  },
  violence_intimidation: {
    clause: 7,
    clauseTitle: "Role of Security Agents",
    summary:
      "Security agents must prevent violence or any activity that threatens to disrupt voting, counting, collation or declaration of results.",
    relatedClauses: [32, 63, 101],
    note: "Clause 32 lets the Presiding Officer remove disorderly persons; clause 63 allows postponement after a serious breach of the peace.",
  },
  vote_buying: {
    clause: 13,
    clauseTitle: "Disqualification of a Polling Agent",
    summary:
      "A polling agent who aids or abets election malpractices is disqualified, removed and liable to prosecution.",
    relatedClauses: [7],
    note: "The 2026 Regulations and Guidelines do not create a standalone vote-buying offence; vote buying is an offence under the Electoral Act 2026. Clause 13 is the closest guideline provision.",
  },
  prefilled_result_sheet: {
    clause: 39,
    clauseTitle:
      "Close of Voting Procedures, Sorting and Counting of Ballots and Recording of Votes",
    summary:
      "Votes must be counted in public and entered on Form EC8A in the presence of polling agents and observers, then cross-checked before signing and transmission.",
    relatedClauses: [40, 42, 50],
  },
  collation_disruption: {
    clause: 100,
    clauseTitle: "Collation and Returning Officers to Complete Result Collation after Disruption",
    summary:
      "Collation continues when it resumes, and the Commission may appoint new Collation or Returning Officers if the original officers cannot continue.",
    relatedClauses: [98, 99, 101],
  },
  declaration_under_duress: {
    clause: 103,
    clauseTitle:
      "Power of the Commission to review declaration (Section 65 of the Electoral Act 2026)",
    summary:
      "A declaration or return made under duress is reviewed by the Commission in an emergency session within 24 hours of receiving the report.",
    relatedClauses: [102, 104, 105],
  },
  other: {
    clause: null,
    clauseTitle: null,
    summary: "No specific clause; use this only when none of the listed incident types fits.",
  },
};

export function clauseFor(type: IncidentType): IncidentClause {
  return INCIDENT_CLAUSES[type];
}
