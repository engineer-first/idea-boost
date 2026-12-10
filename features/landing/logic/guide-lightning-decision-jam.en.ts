import type { Guide } from "./guide-types";

export const lightningDecisionJamGuideEn: Guide = {
  slug: "lightning-decision-jam",
  title: "Lightning Decision Jam: Steps, Timings, and Remote Tips | Idea Boost",
  heading:
    "How to run a Lightning Decision Jam (LDJ): 9 steps, timings, and remote tips",
  description:
    "How to run a Lightning Decision Jam (LDJ): AJ&Smart's nine steps with timings, votes per person, how to reframe problems, and remote tips.",
  summary:
    "A Lightning Decision Jam (LDJ) is a workshop created by the Berlin agency AJ&Smart that takes a team from problems to concrete next steps in about an hour. The steps are: (1) write problems silently (7 min), (2) present them (4 min per person), (3) vote on problems (6 min), (4) reframe them as challenges (6 min), (5) write solutions silently (7 min), (6) vote on solutions (10 min), (7) drop low-vote ideas (30 sec), (8) choose on an effort/impact scale (10 min), and (9) turn them into tasks (5 min). It replaces open discussion with writing and voting.",
  keywords: [
    "lightning decision jam",
    "LDJ workshop",
    "lightning decision jam template",
  ],
  datePublished: "2026-12-03",
  dateModified: "2026-12-10",
  howTo: { sectionId: "steps", totalTime: "PT1H10M" },
  sections: [
    {
      id: "what",
      heading: "What is a Lightning Decision Jam?",
      blocks: [
        {
          kind: "paragraph",
          text: "The Lightning Decision Jam (LDJ) is a short decision-making workshop created by AJ&Smart, a Berlin agency known for running design sprints. Co-founder Michael Smart describes it on the Miro blog as a way to agree on problems and solutions by writing and voting instead of talking in circles.",
        },
        {
          kind: "paragraph",
          text: "It fits team meetings and retrospectives where everyone knows something is wrong but nobody decides what to do. Because people write silently at the same time, the loudest voice does not set the agenda, and you leave with next steps.",
        },
        {
          kind: "table",
          caption: "When to use an LDJ and when not to",
          head: ["Good fit", "Poor fit"],
          rows: [
            [
              "Too many team problems and no agreement on where to start",
              "You have not talked to users yet and do not know the real problem",
            ],
            [
              "A retro that should end with action items",
              "Generating a wide range of new product ideas (use a brainstorm)",
            ],
            [
              "Meetings that keep ending without a decision",
              "The person with authority to decide cannot attend",
            ],
          ],
        },
      ],
    },
    {
      id: "prepare",
      heading: "What you need",
      blocks: [
        {
          kind: "list",
          items: [
            "Three to eight participants and one facilitator who keeps time (the facilitator can also participate)",
            "Sticky notes in two colors: one for problems, one for solutions",
            "Voting dots: two per person for problems and six per person for solutions",
            "A timer",
            "A wall or whiteboard, or a shared online board for remote teams",
          ],
        },
      ],
    },
    {
      id: "steps",
      heading: "The 9 Lightning Decision Jam steps with timings",
      blocks: [
        {
          kind: "paragraph",
          text: "Timings follow AJ&Smart's version. With four people, the whole session takes about 70 minutes.",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Start with problems (7 min): without talking, write anything that is not working, one problem per note.",
            "Present problems (4 min per person): each person reads their notes aloud and posts them. Nobody else speaks.",
            "Select problems to solve (6 min): everyone gets two votes. You can vote for your own notes or put both votes on one.",
            "Reframe problems as challenges (6 min): the facilitator rewrites the top-voted problems as “How might we…?” questions.",
            "Produce solutions (7 min): silently write solutions to the challenge. Quantity over quality.",
            "Vote on solutions (10 min): everyone gets six votes.",
            "Prioritize solutions (30 sec): drop any solution with fewer than two votes.",
            "Decide what to act on (10 min): place the remaining solutions on an effort/impact scale and pick the high-impact, low-effort ones.",
            "Turn solutions into tasks (5 min): write who does what by when.",
          ],
        },
      ],
    },
    {
      id: "hmw",
      heading: "Step 4: reframing problems as How Might We questions",
      blocks: [
        {
          kind: "paragraph",
          text: "AJ&Smart calls this step reframing problems as “standardized challenges.” The How Might We format is an easy way to do it, because it turns a complaint into an open question with many possible answers.",
        },
        {
          kind: "table",
          caption: "Reframing LDJ problems",
          head: ["Problem note", "Reframed challenge"],
          rows: [
            [
              "Our meetings never reach a decision",
              "How might we make every decision on the agenda within our 30-minute sync?",
            ],
            [
              "Spec changes reach engineering too late",
              "How might we get spec changes to the right engineer the same day?",
            ],
            [
              "New hires get stuck and don't know who to ask",
              "How might we help new hires get answers as soon as they are stuck?",
            ],
          ],
        },
      ],
    },
    {
      id: "matrix",
      heading: "Step 8: using the effort/impact scale",
      blocks: [
        {
          kind: "table",
          caption: "The four effort/impact quadrants",
          head: ["Quadrant", "What to do"],
          rows: [
            [
              "High impact, low effort",
              "Do it now. LDJ mostly picks from here",
            ],
            [
              "High impact, high effort",
              "Plan it; look for a smaller first step",
            ],
            ["Low impact, low effort", "Do it if you have spare time"],
            ["Low impact, high effort", "Drop it"],
          ],
        },
        {
          kind: "paragraph",
          text: "LDJ is designed to avoid long debates, so agree before you start how to settle disagreements about placement—for example, the person with decision authority makes the call.",
        },
      ],
    },
    {
      id: "remote",
      heading: "Running a remote Lightning Decision Jam",
      blocks: [
        {
          kind: "list",
          items: [
            "Use a video call plus a board with sticky notes and voting. Set up the two note colors in advance.",
            "Keep cameras on and stay silent while writing; only speak during presentations.",
            "Hide others' votes while people vote so early votes do not sway later ones.",
            "Show a timer on everyone's screen. Remote sessions run long, so the facilitator enforces the time boxes.",
            "Copy the final tasks into the tool your team checks after the meeting.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "How do you run a Lightning Decision Jam?",
      answer:
        "Go through nine steps in about an hour: write problems silently, present them, vote on problems, reframe them as challenges, write solutions silently, vote on solutions, drop low-vote ideas, choose on an effort/impact scale, and turn the winners into tasks. It replaces open discussion with writing and voting.",
    },
    {
      question: "Who created the Lightning Decision Jam?",
      answer:
        "AJ&Smart, a design and facilitation agency in Berlin. Co-founder Michael Smart published the steps and timings on the Miro blog.",
    },
    {
      question: "How long does a Lightning Decision Jam take?",
      answer:
        "Adding up AJ&Smart's timings gives about 50 minutes plus 4 minutes per person for presentations—about 70 minutes for four people. With larger groups, shorten presentations to around 2 minutes each.",
    },
    {
      question: "How is an LDJ different from a brainstorm?",
      answer:
        "A brainstorm focuses on generating many ideas. An LDJ goes from choosing a problem to reframing it, generating and choosing solutions, and assigning tasks—all in one meeting.",
    },
    {
      question: "How many votes does each person get in an LDJ?",
      answer:
        "Two votes for problems and six for solutions in AJ&Smart's version. Solutions with fewer than two votes are dropped before the effort/impact step.",
    },
  ],
  sources: [
    {
      label:
        "Miro Blog — Running a remote Lightning Decision Jam (Michael Smart, AJ&Smart)",
      url: "https://miro.com/blog/lightning-decision-jam-remote-teams/",
    },
    {
      label:
        "Nielsen Norman Group — Using Prioritization Matrices to Inform UX Decisions",
      url: "https://www.nngroup.com/articles/prioritization-matrices/",
    },
    {
      label:
        "Nielsen Norman Group — Using “How Might We” Questions to Ideate on the Right Problems",
      url: "https://www.nngroup.com/articles/how-might-we-questions/",
    },
  ],
  related: [
    "how-might-we-examples",
    "idea-voting",
    "how-might-we",
    "brainstorming-rules",
    "design-sprint",
    "idea-evaluation",
  ],
};
