import type { VoterSource } from "@meridian/core";

/**
 * What the voter assistant may answer from: voter-facing clauses of the INEC
 * Regulations and Guidelines for the Conduct of Elections, 2026, and nothing
 * else. Quotes were checked against the PDF in docs/sources on 15 Dec 2026.
 *
 * `answer` is our plain-English summary of the quote; it must not say
 * anything the quote doesn't. `asks` are ways people put the question; they
 * only help matching and are never shown.
 */
export interface CorpusEntry extends VoterSource {
  answer: string;
  asks: string;
}

export const CORPUS: readonly CorpusEntry[] = [
  {
    clause: 2,
    heading: "Date of General Election",
    page: 7,
    quote:
      "Election to the office of President and Vice President as well as National Assembly shall hold on the Third Saturday of January of any General Election year or as may be determined by the Commission, while election to the Office of Governor and Deputy Governor and the State Houses of Assembly shall hold three (3) weeks thereafter.",
    answer:
      "Presidential and National Assembly elections hold on the third Saturday of January in a general election year. Governorship and State House of Assembly elections hold three weeks later. INEC can set a different date, so check its latest timetable.",
    asks: "when is the election date day month what day is presidential election governorship election timetable next general election",
  },
  {
    clause: 5,
    heading: "Persons Eligible to Vote",
    page: 8,
    quote:
      "A person shall be eligible to vote at an election conducted by the Commission if: (i) He/she is a Nigerian Citizen (ii) He/she is a registered voter (iii) His/her name appears in the Register of Voters and (iv) He/she presents a valid Permanent Voter's Card (PVC)/ a downloadable copy (Section 18(1) of the Electoral Act 2026) at his/her Polling Unit and (v) His/her biometric data is authenticated by the Bimodal Voter Accreditation System (BVAS).",
    answer:
      "You can vote if you are a Nigerian citizen, you are registered, your name is in the Register of Voters, you bring a valid PVC or its downloadable copy to your polling unit, and BVAS confirms your fingerprint or face.",
    asks: "who can vote eligible eligibility requirements what do I need to bring vote without PVC lost my PVC no voter card downloadable copy download print foreigner citizen unregistered registered documents NIN driver licence international passport",
  },
  {
    clause: 7,
    heading: "Role of Security Agents",
    page: 8,
    quote:
      "Security Agents on election duty shall: i. Provide security at the Polling Units/Polling Stations and Collation Centres to ensure that the Polling Units, counting of ballots, collation and declaration of results are conducted without any disturbance; ii. Take necessary measures to prevent violence or any activity that can threaten to disrupt the elections; [...] v. Arrest on the instruction of the Presiding Officer or other INEC officials, any person(s) causing any disturbance or preventing the smooth conduct of proceedings at Polling Units/Stations and Collation Centres; [...] ix. Work harmoniously with the election officials and not interfere/disrupt the Electoral process.",
    answer:
      "Security agents on election duty must keep polling units and collation centres safe and take steps to prevent violence. They arrest anyone causing a disturbance when the Presiding Officer or another INEC official tells them to. They must not interfere with or disrupt the election.",
    asks: "police policemen security agents officers what do the police do at the polling unit job duty role protect safety violence attack fighting thugs arrest",
  },
  {
    clause: 9,
    heading: "Location of Polling Units",
    page: 8,
    quote:
      "Public places include public schools, civic centres, town halls and communal open spaces. Polling Units shall not be in places of worship, palaces of traditional rulers and private homes.",
    answer:
      "Polling units are in public places such as schools, civic centres, town halls and open spaces. They must not be in places of worship, traditional rulers' palaces or private homes.",
    asks: "where are polling units located church mosque palace private house home school hall",
  },
  {
    clause: 16,
    heading: "Voting at Appropriate Polling Unit",
    page: 10,
    quote:
      "No person shall be allowed to vote at any Polling Unit other than the one at which his/her name appears in the Register of Voters, he/she presents PVC/downloadable copy and is authenticated using the Bimodal Voter Accreditation System (BVAS), or as otherwise determined by the Commission. Each Voter shall cast his/her vote in person at the Polling Unit where he/she registered or was assigned, in the manner prescribed by the Commission.",
    answer:
      "You can only vote in person, at the polling unit where you registered or were assigned, unless INEC decides otherwise.",
    asks: "can I vote anywhere any polling unit another state different polling unit moved relocated travel vote online internet home proxy someone vote for me on my behalf diaspora abroad where do I vote",
  },
  {
    clause: 17,
    heading: "Persons Allowed into the Polling Unit",
    page: 10,
    quote:
      "The Presiding Officer shall regulate the admission of voters to the Polling Unit and shall exclude all other persons except Accredited Polling agents or candidates serving as their own polling Agent, Election Officials, Security Personnel, Accredited Observers, Accredited Media and any other person who in his/her opinion has lawful reason to be admitted.",
    answer:
      "Besides voters, the people allowed into a polling unit are accredited polling agents, candidates acting as their own agent, election officials, security personnel, accredited observers and accredited media. The Presiding Officer can admit someone else who has a lawful reason.",
    asks: "who is allowed inside polling unit enter journalists media observers party agents visitors admitted",
  },
  {
    clause: 19,
    heading: "Commencement of Polls",
    page: 10,
    quote:
      "Between 8:00am and 8:30am or at a time prescribed by the Commission, the Presiding Officer shall: (i) Open and display the empty ballot box and confirm to all persons present at the Polling Unit that the BVAS accreditation data is zero before commencement of accreditation and voting. Thereafter close and seal the ballot box in a manner prescribed by the Commission.",
    answer:
      "Before voting starts, between 8:00am and 8:30am or at a time INEC sets, the Presiding Officer must show everyone present that the ballot box is empty and that BVAS is at zero, then seal the box.",
    asks: "empty ballot box shown before voting starts sealed BVAS zero stuffed box morning setup",
  },
  {
    clause: 21,
    heading: "Accreditation and Voting",
    page: 11,
    quote:
      "On election day, accreditation and voting shall commence at 8.30am and close at 2:30pm or as maybe determined by the Commission, provided that all voters already on the queue by 2:30pm shall be allowed to accredit and vote.",
    answer:
      "Accreditation and voting start at 8:30am and close at 2:30pm, unless INEC sets other times. If you are already on the queue by 2:30pm, you must be allowed to accredit and vote.",
    asks: "what time does voting start open close end opening hours closing time how long until late still on the queue line when polls close accreditation time",
  },
  {
    clause: 22,
    heading: "Failure of Accreditation",
    page: 13,
    quote:
      "Where a voter cannot be identified by the BVAS for the Polling Unit using the methods outlined in Clause 19 (d) of these Regulations and Guidelines or where the voter's fingerprint or face cannot be matched with the details in the BVAS after three trials, the voter shall not be allowed to vote. In that case, the APO I shall: i. Advise the voter to use appropriate channels to notify the Commission (through the Resident Electoral Commissioner) of his/her failure to accredit;",
    answer:
      "If BVAS can't match your fingerprint or your face after three tries, you will not be allowed to vote. The official should advise you to report it to INEC through the Resident Electoral Commissioner.",
    asks: "BVAS does not recognise my fingerprint face fails failed accreditation failed verify thumbprint not matching how many tries",
  },
  {
    clause: 24,
    heading: "PVC at the Wrong Polling Unit",
    page: 14,
    quote:
      "Where the PVC presented by the voter is not for the Polling Unit, the APO I shall politely inform the voter and advise him/her to proceed to the appropriate Polling Unit.",
    answer:
      "If your PVC is for a different polling unit, the official should tell you politely and advise you to go to the right one.",
    asks: "wrong polling unit my PVC went to the wrong place mistake correct",
  },
  {
    clause: 25,
    heading: "Presentation of PVC Belonging to Another Person",
    page: 14,
    quote:
      "Any person who presents the PVC of another person with an intention to use it to vote, shall not be allowed to vote and is liable to arrest and prosecution.",
    answer:
      "Using someone else's PVC to vote is not allowed. The person can be arrested and prosecuted.",
    asks: "use another person's PVC someone else voter card my brother wife husband mother borrow arrested",
  },
  {
    clause: 26,
    heading: "Sustained Malfunction or Replacement of BVAS and Continuation of Elections",
    page: 14,
    quote:
      "In the event of sustained malfunction of the Bimodal Voter Accreditation System (BVAS), the Presiding Officer (PO) shall: [...] (iii) Suspend accreditation and voting until a new BVAS is made available (b) Where a replacement BVAS is not available by 2:30pm, the Presiding Officer shall: (i) Inform the voters and Polling agents that accreditation and voting for the affected polling unit shall continue the following day.",
    answer:
      "If BVAS stops working, voting pauses until a new one is available. If there is no replacement by 2:30pm, voting at that polling unit continues the next day.",
    asks: "BVAS machine broken spoilt not working malfunction battery dead stops voting continue next day tomorrow replacement",
  },
  {
    clause: 27,
    heading: "Visually Impaired or voter with disability (PWD)",
    page: 14,
    quote:
      "The Presiding Officer shall allow a voter who is visually impaired or with other forms of disability, who is unable to distinguish symbols or who has any other physical disability to be accompanied into the Polling Unit and be assisted to vote by a person chosen by him/her, other than an Election Official, a polling agent or a security personnel on election duty. (b) Visually Impaired registered voters may, where available, use Assistive Voting Devices such as the Braille Ballot Guide or magnifying glass.",
    answer:
      "A voter who is blind or has another disability can be helped to vote by a person they choose. That helper can't be an election official, a polling agent or security personnel. A Braille ballot guide or magnifying glass may be available.",
    asks: "blind disabled disability wheelchair visually impaired help assist assistance helper accompany braille",
  },
  {
    clause: 28,
    heading: "Priority to Some Categories of Voters",
    page: 14,
    quote:
      "Persons with Disabilities (PWDs), visibly pregnant women, nursing or breast-feeding mothers and the elderly, shall be granted priority access to voting at the Polling Units.",
    answer:
      "People with disabilities, visibly pregnant women, nursing mothers and elderly people get priority to vote.",
    asks: "pregnant women old elderly aged nursing mother breastfeeding baby skip queue priority go first",
  },
  {
    clause: 29,
    heading: "Voter not to Make a Mark for Identification",
    page: 14,
    quote:
      "(i) A voter shall thumb mark his/her ballot paper using the ink provided (ii) A voter shall not make any mark on the ballot paper by which he/she may be identified. If he/she does so, such ballot paper shall be rejected provided that any print resulting from the staining of the fingerprint of the voter in the voting cubicle shall not be deemed to be a mark of identification.",
    answer:
      "Mark your ballot with your thumb, using the ink provided. Don't make any mark that could identify you, such as your name, or the ballot will be rejected. An accidental fingerprint stain doesn't count as an identifying mark.",
    asks: "how do I mark ballot paper thumbprint which finger write my name sign signature pen tick invalid void ballot ink stain smudge",
  },
  {
    clause: 30,
    heading: "Accidental Spoiling of Ballot Paper",
    page: 14,
    quote:
      "A voter who by accident spoils his/her ballot paper such that it cannot be used for voting may present it to the Presiding Officer and if satisfied that the ballot paper is spoilt, the Presiding Officer shall issue another ballot paper to the voter in place of the spoilt ballot paper",
    answer:
      "If you spoil your ballot paper by accident, take it to the Presiding Officer. If they agree it is spoilt, they must give you another one.",
    asks: "made a mistake on my ballot paper spoilt spoiled torn new ballot replace another ballot second ballot error",
  },
  {
    clause: 31,
    heading: "Impersonation and Underage Voting",
    page: 15,
    quote:
      "If a person presents himself/herself to vote and the Presiding Officer is informed that there is reasonable ground to believe that the person is underage, a non-Nigerian or impersonating, the Presiding Officer shall: (i) Request the person giving the information to complete the prescribed form EC40D undertaking to substantiate the charge in a Court of Law. (ii) Ask the person against whom the protest is made if he/she is impersonating or underage. If the person owns up, the Presiding Officer shall not allow him/her to vote and may request the Security Official on duty at the Polling Unit to arrest the person.",
    answer:
      "If someone reports that a voter is underage, not Nigerian or impersonating another person, the Presiding Officer must ask the voter. If the voter admits it, they can't vote and may be arrested. The person reporting is asked to fill form EC40D.",
    asks: "underage voting child minor voter impersonation report suspicious voter challenge fake voter pretending",
  },
  {
    clause: 32,
    heading: "Power of Presiding Officer to Remove Persons from Polling Units",
    page: 15,
    quote:
      "The Presiding Officer may have a person who is acting in a disorderly manner or fails to comply with lawful order removed from the Polling Unit.",
    answer:
      "The Presiding Officer can have anyone who is disorderly, or who refuses a lawful order, removed from the polling unit.",
    asks: "someone causing trouble disorderly troublemaker unruly drunk shouting disturbing fighting remove send away chase out of polling unit refuses order",
  },
  {
    clause: 33,
    heading:
      "Prohibition of the Use of Telephones and Other Electronic/Photographic Devices in the Voting Cubicle",
    page: 15,
    quote:
      "Telephones and other electronic devices capable of taking pictures are not allowed in voting cubicles. Voters may come to the Polling Unit with telephones and other electronic devices provided that they do not take them to the voting cubicles or take pictures of other voters while they are voting.",
    answer:
      "You may bring your phone to the polling unit, but not into the voting cubicle. You also can't take pictures of other people while they vote.",
    asks: "can I take my phone to polling unit carry mobile camera snap picture photo of my ballot selfie video cubicle booth banned",
  },
  {
    clause: 34,
    heading: "Thumb-Printing and Dropping Ballots in the Ballot Box",
    page: 15,
    quote:
      "After thumb-printing the ballot, while still in the voting cubicle, the voter shall carefully fold the marked ballot paper and proceed to drop it in the appropriate ballot box.",
    answer:
      "After thumbprinting, fold your ballot paper while you are still in the cubicle, then drop it in the right ballot box.",
    asks: "fold ballot paper after thumbprint drop which ballot box",
  },
  {
    clause: 36,
    heading: "Leave to Remain in the Vicinity of the Polling Unit after Voting",
    page: 15,
    quote:
      "After casting his/her ballot, the voter is free to remain within the vicinity of the Polling Unit to witness the sorting and counting of votes and the announcement of results, provided he/she is orderly.",
    answer:
      "After voting, you can stay near the polling unit to watch the counting and hear the results, as long as you are orderly.",
    asks: "stay wait after voting go home leave watch counting votes defend my vote remain around witness immediately",
  },
  {
    clause: 37,
    heading: "Close of Voting",
    page: 15,
    quote:
      "(i) At 2.30pm the Presiding officer shall direct the security personnel to stand behind the last voter on the queue; (ii) After every voter on the queue has voted, the Presiding Officer shall declare voting closed.",
    answer:
      "At 2:30pm, security personnel stand behind the last person on the queue so no one else can join. Voting closes once everyone on that queue has voted.",
    asks: "join the queue after 2:30 arrive late come late last voter cut off line still on queue at 2:30 will I vote",
  },
  {
    clause: 39,
    heading: "Close of Voting Procedures, Sorting and Counting of Ballots and Recording of Votes",
    page: 16,
    quote:
      "Sort out the ballot papers by party and thereafter loudly count the votes scored by each political party in the presence of the Polling Agents and Accredited Observers. [...] Allow recount of votes on demand by or Polling Agent present, provided that such a recount shall only be allowed once; [...] Announce loudly the votes scored by each political party;",
    answer:
      "Votes are counted aloud at the polling unit in front of polling agents and accredited observers, and the result is announced there. A polling agent can ask for a recount, but only once.",
    asks: "how are votes counted where counting recount announce result secretly loud agents",
  },
  {
    clause: 40,
    heading: "Electronic Transmission of Results and Upload of Results to IReV",
    page: 16,
    quote:
      "(i) Use the BVAS to electronically transmit the validated Polling Unit results (Form EC8A). [...] (ii) Use the BVAS to electronically transmit a scanned copy of the result of the Polling Unit (EC8A, EC8A(I) or EC8A(II)) to the IREV portal. [...] (iv) When the problem cannot be remedied at the RA/Ward Collation Centre, the Form EC8A signed and stamped by the Presiding Officer and countersigned by the candidates or polling agents where available, shall be used as the primary source of collation for that Polling Unit.",
    answer:
      "The Presiding Officer must use BVAS to send the polling unit result electronically and to send a scanned copy to the IReV portal. If sending fails and can't be fixed at the ward collation centre, the signed and stamped paper form EC8A is used.",
    asks: "results transmitted electronically electronic transmission upload IReV portal online see results network fails internet paper result sheet EC8A",
  },
  {
    clause: 41,
    heading: "Mandatory Pasting of Form EC60E",
    page: 17,
    quote:
      "After completing the EC8A, and it is electronically transmitted from each Polling Unit to the IREV Portal, the Presiding Officer shall complete and paste the completed Publication of Result Poster EC60(E) at the Polling Unit conspicuously. Pasting of Form EC60(E) is mandatory and failure to do so may amount to dereliction of duty and shall be liable for prosecution.",
    answer:
      "The Presiding Officer must paste the result poster (form EC60E) where people can see it at the polling unit. This is mandatory.",
    asks: "result pasted on wall poster display results at polling unit EC60E paste",
  },
  {
    clause: 43,
    heading: "Over Voting",
    page: 17,
    quote:
      "Where the total number of votes cast at a Polling Unit exceeds the number of accredited voters, the result of the election for that Polling Unit shall be cancelled and there shall be no return for the election until another poll has taken place. However, if the commission is satisfied that the result of the election will not substantially be affected by voting in the affected Polling Unit, direct that a return of the election be made.",
    answer:
      "If a polling unit has more votes than accredited voters, its result is cancelled. Another poll must take place there unless INEC is satisfied that it would not substantially affect the election's result.",
    asks: "over voting overvoting more votes than accredited voters cancelled result cancel rerun supplementary",
  },
];

export const entryFor = (clause: number) => CORPUS.find((e) => e.clause === clause);

/** The public form of these clauses: no matching words, no repeats, unknown numbers dropped. */
export function sourcesFor(clauses: readonly number[]): VoterSource[] {
  return [...new Set(clauses)].flatMap((n) => {
    const e = entryFor(n);
    return e ? [{ clause: e.clause, heading: e.heading, page: e.page, quote: e.quote }] : [];
  });
}
