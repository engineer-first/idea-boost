import type { Guide } from "./guide-types";

/** The date we checked competitors' pricing and features on their official pages. */
const CHECKED_ON = "December 3, 2026";

/** The date we rechecked whether Miro accepts new Education plan requests. */
const MIRO_EDUCATION_CHECKED_ON = "December 28, 2026";

export const onlineWhiteboardComparisonGuideEn: Guide = {
  slug: "online-whiteboard-comparison",
  title:
    "Miro vs FigJam (and Mural, Lucidspark) for Brainstorming | Idea Boost",
  heading:
    "Miro vs FigJam for brainstorming, plus Canva, Mural, Lucidspark, and Idea Boost compared",
  description:
    "Miro vs FigJam for brainstorming: which plans include voting, timers, private mode, and account-free guests. Plus Canva, Mural, Lucidspark, Idea Boost.",
  summary: `Miro and FigJam are both collaborative whiteboards, but Miro is stronger for carrying a brainstorm into planning and retros on one board, while FigJam connects directly to UI design in Figma. For ideation workshops, the real differences are which plans include voting, timers, a private mode for writing without seeing others' notes, and editing without an account. For example, Miro's voting, timer, and private mode start at the paid Starter plan; Mural includes them on its free plan; FigJam's timer is on every plan, but voting needs a paid plan. Competitor details were checked on official pages on ${CHECKED_ON}.`,
  keywords: ["miro vs figjam", "figjam vs miro for workshops", "mural vs miro"],
  datePublished: "2026-12-03",
  dateModified: "2026-12-28",
  sections: [
    {
      id: "miro-vs-figjam",
      heading: "Miro vs FigJam: the key differences",
      blocks: [
        {
          kind: "table",
          caption: "Miro vs FigJam",
          head: ["Aspect", "Miro", "FigJam"],
          rows: [
            [
              "Strength",
              "One board from brainstorm to planning, diagrams, and retros",
              "Moves straight from brainstorming into UI design in Figma",
            ],
            [
              "Free plan",
              "Three editable boards",
              "Free Starter plan (see Figma's page for limits)",
            ],
            [
              "Cheapest paid seat",
              "Starter: $8 per member per month, billed yearly",
              "Professional Collab seat: $3 per month",
            ],
            [
              "Voting and timer",
              "Voting, timer, and private mode from Starter",
              "Timer on all plans; voting sessions on paid plans",
            ],
            [
              "Editing without an account",
              "Visitors can edit from Starter; view-only on Free",
              "24-hour open sessions on paid and Education plans",
            ],
            [
              "Students and educators",
              `Not accepting new requests for the free Education plan (checked ${MIRO_EDUCATION_CHECKED_ON})`,
              "Free for verified students and educators",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "Choose FigJam if your team already designs in Figma or moves from ideas to screens. Choose Miro if the board will live on after the brainstorm as a plan, roadmap, or retro.",
        },
      ],
    },
    {
      id: "comparison",
      heading: "Six whiteboards for brainstorming compared",
      blocks: [
        {
          kind: "paragraph",
          text: `Competitor details were checked on official pricing and help pages on ${CHECKED_ON}. Prices are as displayed in USD unless noted; check each vendor for taxes, billing terms, and current details.`,
        },
        {
          kind: "table",
          caption: "Free plans and cheapest paid plans",
          head: ["Tool", "Free plan", "Cheapest paid plan"],
          rows: [
            [
              "Miro",
              "Three editable boards; unlimited members",
              "$8/member/month (Starter, billed yearly)",
            ],
            [
              "FigJam",
              "Free Starter plan",
              "$3/month (Professional Collab seat)",
            ],
            [
              "Canva whiteboards",
              "Whiteboards are free to use",
              "Canva Pro (see Canva's pricing page)",
            ],
            [
              "Mural",
              "Three editable murals at a time; unlimited members",
              "$9.99/month billed yearly or $12 monthly (Team+)",
            ],
            [
              "Lucidspark",
              "Three editable boards",
              "Individual plan; prices shown in local currency",
            ],
            ["Idea Boost", "Currently free", "No paid plan at the moment"],
          ],
        },
        {
          kind: "table",
          caption: "Facilitation features and which plans include them",
          head: [
            "Tool",
            "Voting",
            "Timer",
            "Write without seeing others",
            "Join without an account",
          ],
          rows: [
            [
              "Miro",
              "Starter and up",
              "Starter and up",
              "Private mode: Starter and up",
              "Visitor editing: Starter and up",
            ],
            [
              "FigJam",
              "Paid plans",
              "All plans",
              "Not confirmed on official pages",
              "Open sessions (paid/Education, 24 hours)",
            ],
            [
              "Canva whiteboards",
              "No vote-counting feature listed (reactions on sticky notes)",
              "Timer with music",
              "Not confirmed on official pages",
              "Not confirmed on official pages",
            ],
            [
              "Mural",
              "Anonymous voting: all plans",
              "All plans",
              "Private mode: all plans",
              "Visitor editing: Team+ and up (view-only on Free)",
            ],
            [
              "Lucidspark",
              "Team and up",
              "Team and up",
              "Not confirmed on official pages",
              "Guest collaborators: Team and up",
            ],
            [
              "Idea Boost",
              "Built in (hidden until everyone votes)",
              "Built in (per step)",
              "Built in (notes are private until shared)",
              "Join with just a name, no Google account needed",
            ],
          ],
        },
      ],
    },
    {
      id: "tools",
      heading: "Strengths and weaknesses of each tool",
      blocks: [
        {
          kind: "table",
          caption: "Where each whiteboard fits",
          head: ["Tool", "Good fit", "Poor fit"],
          rows: [
            [
              "Miro",
              "Brainstorm through planning and retros on one board; templates and integrations",
              "Voting or timers on the free plan",
            ],
            [
              "FigJam",
              "Teams that design in Figma; students and educators who want it free",
              "Voting on the free plan; teams that don't use Figma",
            ],
            [
              "Canva whiteboards",
              "Turning ideas straight into slides or presentations",
              "Tightly facilitated workshops",
            ],
            [
              "Mural",
              "Running facilitated workshops—timer, anonymous voting, private mode—on the free plan",
              "Teams comparing prices in non-USD currencies",
            ],
            [
              "Lucidspark",
              "Teams using Lucidchart; Team-plan voting, timers, and “call others to me”",
              "Voting or timers for free",
            ],
            [
              "Idea Boost",
              "Teams without a facilitator who need to go from problems to a question to one idea",
              "Detailed diagrams or screens; workshop formats that go beyond its steps",
            ],
          ],
        },
      ],
    },
    {
      id: "choose",
      heading: "Which whiteboard to choose",
      blocks: [
        {
          kind: "list",
          items: [
            `For classrooms: FigJam is free for verified students and educators, and Canva is free for K-12. Miro has a free Education plan but is not accepting new requests for it (checked ${MIRO_EDUCATION_CHECKED_ON}). If students cannot create accounts, check account-free options first.`,
            "For workshops with outside guests: Miro (Starter and up), Mural (Team+ and up), or FigJam open sessions allow editing without an account.",
            "For facilitation features on a free plan: Mural.",
            "For a team without a facilitator that needs to pick one idea: Idea Boost—then sketch the result in FigJam or Miro.",
          ],
        },
      ],
    },
    {
      id: "idea-boost-fit",
      heading: "An honest note on Idea Boost",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is not a replacement for a general-purpose whiteboard. It is a web app that walks a team through a ready-made sequence—share problems, turn them into a “How might we…?” question, write ideas, and vote without seeing others' votes—with on-screen guides and timers. You can add, remove, or reorder steps before the session starts, and there is a free board with sticky notes, a pen, and simple shapes.",
        },
        {
          kind: "list",
          items: [
            "It is not enough for: detailed diagrams or screens, workshop formats that go beyond its steps (write, share, group, map, vote, decide), or prototyping and user testing.",
            "Results stay available for 180 days after the first completion; copy them or save them as text or a PNG image.",
            "A common pairing: decide on one idea in Idea Boost, then sketch its screens or system diagram in FigJam or Miro.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "Is Miro or FigJam better for brainstorming?",
      answer:
        "Both work. FigJam suits teams heading into UI design in Figma; Miro suits teams that keep using the board for planning and retros. On free plans, Miro has no voting or timer, while FigJam has a timer but voting needs a paid plan.",
    },
    {
      question: "Which free whiteboard includes voting and a timer?",
      answer: `As of ${CHECKED_ON}, Mural's pricing page lists its facilitation features—including timer, anonymous voting, and private mode—on every plan. Idea Boost also includes voting and timers for free.`,
    },
    {
      question: "Can people without an account join?",
      answer:
        "Miro visitors can edit from the paid Starter plan, and Mural visitors can edit from Team+ (view-only on Free). FigJam's 24-hour open sessions on paid and Education plans let people edit without an account. In Idea Boost, guests join with just a name.",
    },
    {
      question: "When was this information checked?",
      answer: `On ${CHECKED_ON}, on each vendor's official pages. Plans change, so confirm on the vendor's site before you commit.`,
    },
  ],
  sources: [
    { label: "Miro — Pricing", url: "https://miro.com/pricing/" },
    {
      label: "Miro Help Center — Education plan",
      url: "https://help.miro.com/hc/en-us/articles/360017730473-Education-plan",
    },
    {
      label: "Miro — Education account request form",
      url: "https://miro.com/contact/education/",
    },
    { label: "Figma — Pricing", url: "https://www.figma.com/pricing/" },
    {
      label: "Figma Learn — Stay on track with the timer in FigJam",
      url: "https://help.figma.com/hc/en-us/articles/4402269549591",
    },
    {
      label: "Figma Learn — Run voting sessions in FigJam",
      url: "https://help.figma.com/hc/en-us/articles/9359912208663",
    },
    {
      label: "Figma Learn — Invite visitors to an open session",
      url: "https://help.figma.com/hc/en-us/articles/4410786053911",
    },
    { label: "Figma — Education", url: "https://www.figma.com/education/" },
    { label: "Canva — Pricing", url: "https://www.canva.com/pricing/" },
    {
      label: "Canva — Online whiteboard",
      url: "https://www.canva.com/online-whiteboard/",
    },
    { label: "Canva — Education", url: "https://www.canva.com/education/" },
    { label: "Mural — Pricing", url: "https://www.mural.co/pricing" },
    {
      label: "Lucidspark — Pricing",
      url: "https://lucid.app/pricing/lucidspark",
    },
    {
      label: "Lucid Help — Sign up for a free Educational account",
      url: "https://help.lucid.co/hc/en-us/articles/360049831771-Sign-up-for-a-free-Educational-account",
    },
  ],
  related: [
    "online-brainstorming-tools",
    "brainstorming-rules",
    "idea-voting",
    "kj-method-online",
    "crazy-8s",
    "brainstorming",
    "idea-boost-vs-miro-figjam",
  ],
};
