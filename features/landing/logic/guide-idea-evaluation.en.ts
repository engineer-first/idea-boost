import type { Guide } from "./guide-types";

export const ideaEvaluationGuideEn: Guide = {
  slug: "idea-evaluation",
  title:
    "Idea Evaluation Criteria: Impact/Effort Matrix vs. Voting | Idea Boost",
  heading:
    "Idea evaluation criteria: how to use an impact/effort matrix, weighted scoring, and dot voting",
  description:
    "Idea evaluation criteria and methods: when to use dot voting, an impact/effort matrix, weighted scoring, or RICE, by number of ideas and audience.",
  summary:
    "The two core idea evaluation criteria are impact (how much the idea solves the problem) and feasibility or effort (whether you can build it with your people, time, and money). Add one or two more—demand, novelty, team excitement—depending on the goal. Use dot voting to narrow a long list, an impact/effort matrix to compare five to ten finalists, and weighted scoring when you must justify the choice. Whatever the method, agree on criteria before evaluating and have everyone score alone before discussing.",
  keywords: [
    "idea evaluation criteria",
    "impact effort matrix",
    "how to prioritize ideas",
  ],
  datePublished: "2026-12-03",
  dateModified: "2026-12-10",
  howTo: { sectionId: "matrix", totalTime: "PT30M" },
  sections: [
    {
      id: "criteria",
      heading: "Idea evaluation criteria: start with two, add as needed",
      blocks: [
        {
          kind: "table",
          caption: "Common idea evaluation criteria",
          head: ["Criterion", "Question to ask", "Best for"],
          rows: [
            [
              "Impact",
              "How much does it solve the problem we chose?",
              "Always",
            ],
            [
              "Feasibility / effort",
              "Can we build it with the people, time, money, and skills we have?",
              "Always",
            ],
            [
              "Demand",
              "Will the people with the problem actually use it? What evidence do we have?",
              "Products, pitch competitions",
            ],
            [
              "Novelty",
              "How is it different from existing solutions?",
              "Competitions, research, new concepts",
            ],
            [
              "Team excitement",
              "Does everyone want to build it?",
              "Hackathons, student projects",
            ],
            [
              "Testability",
              "Can we try a small version and learn quickly?",
              "Process improvement, early-stage ventures",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "Too many criteria make evaluation slow and indecisive. Two core criteria plus one or two situational ones is usually enough.",
        },
      ],
    },
    {
      id: "which",
      heading: "Which evaluation method to use",
      blocks: [
        {
          kind: "table",
          caption: "Choosing an idea evaluation method",
          head: ["Method", "Number of ideas", "Good for", "Weakness"],
          rows: [
            [
              "Dot voting",
              "10+",
              "Narrowing a long list fast; capturing gut feel and enthusiasm",
              "Leaves little record of why; easy to overlook feasibility",
            ],
            [
              "Impact/effort matrix",
              "5–10",
              "Separating quick wins from big bets",
              "People place items differently; limited to two criteria",
            ],
            [
              "Weighted scoring",
              "3–6",
              "Three or more criteria, or when you must explain the choice to judges or managers",
              "Takes time; small score differences get over-trusted",
            ],
            [
              "RICE",
              "Feature or initiative backlogs",
              "Ranking product work by reach and confidence as well as impact and effort",
              "Needs reach estimates; awkward for raw ideas",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "A common sequence: dot vote down to five to ten ideas, compare them on a matrix, then discuss and pick one.",
        },
      ],
    },
    {
      id: "matrix",
      heading: "How to use an impact/effort matrix",
      blocks: [
        {
          kind: "paragraph",
          text: "Plot ideas on a 2×2 grid with impact on one axis and effort or feasibility on the other. Nielsen Norman Group calls this kind of chart a prioritization matrix and recommends voting individually before placing items, then discussing and adjusting placement as a group.",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Agree on the ideas and the two axes. Define each axis in one sentence, such as “impact = how much the problem shrinks.”",
            "Individually rate each idea's impact and effort as high, medium, or low without seeing others' ratings.",
            "Combine the ratings and place each idea on the 2×2 grid.",
            "Discuss ideas where ratings disagree, and adjust their placement.",
            "Pick from the high-impact, low-effort corner first and assign owners.",
          ],
        },
        {
          kind: "table",
          caption: "Impact/effort quadrants",
          head: ["Quadrant", "What to do"],
          rows: [
            [
              "High impact, low effort",
              "Do first. For hackathons and short timelines, choose from here",
            ],
            ["High impact, high effort", "Look for a smaller first version"],
            ["Low impact, low effort", "Include if it comes almost free"],
            ["Low impact, high effort", "Drop for now"],
          ],
        },
      ],
    },
    {
      id: "scoring",
      heading: "How to build a weighted scoring table",
      blocks: [
        {
          kind: "paragraph",
          text: "With three or more criteria, or when you need to explain your choice, give each criterion a weight. Here is an example for a student hackathon.",
        },
        {
          kind: "table",
          caption: "Weighted scoring example (1–5 points × weight)",
          head: [
            "Idea",
            "Impact (×3)",
            "Feasibility (×2)",
            "Excitement (×1)",
            "Total",
          ],
          rows: [
            [
              "A: Anonymous question board for lectures",
              "4 (12)",
              "5 (10)",
              "3 (3)",
              "25",
            ],
            [
              "B: Cafeteria crowd forecast alerts",
              "4 (12)",
              "2 (4)",
              "5 (5)",
              "21",
            ],
            [
              "C: Photo-based lost-and-found board",
              "3 (9)",
              "4 (8)",
              "4 (4)",
              "21",
            ],
          ],
        },
        {
          kind: "list",
          items: [
            "Set weights before scoring. Changing them after seeing scores bends the result toward a favorite.",
            "Score individually, then average. Discussing first anchors everyone to the first number said.",
            "When totals are close (B and C here), decide by discussion, not by the score.",
          ],
        },
      ],
    },
    {
      id: "rice",
      heading: "RICE for product teams",
      blocks: [
        {
          kind: "paragraph",
          text: "RICE, introduced by Intercom, scores work by Reach (people affected in a period), Impact (effect per person), Confidence (how sure you are of the estimates), and Effort (person-months). The score is reach × impact × confidence ÷ effort—total impact per unit of work. It suits feature and initiative backlogs; right after a brainstorm, reach is usually too hard to estimate.",
        },
      ],
    },
    {
      id: "dot-voting",
      heading: "Combining matrices with dot voting",
      blocks: [
        {
          kind: "list",
          items: [
            "Let dot voting narrow and the matrix or scoring compare. Putting every idea on a matrix takes too long.",
            "State the criterion in one sentence before dot voting. Without it, votes drift to flashy ideas.",
            "Vote without seeing others' votes so early votes don't sway later ones.",
            "Split votes by criterion—“want to build” vs. “people will use it”—to get a matrix-like comparison from voting alone.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "What are the criteria for evaluating ideas?",
      answer:
        "The two core criteria are impact (how much the idea solves the problem) and feasibility or effort (whether you can build it with your people, time, and money). Add one or two more—demand, novelty, team excitement—depending on the goal. Agree on criteria before evaluating, and have everyone score alone before discussing.",
    },
    {
      question: "How many idea evaluation criteria should we use?",
      answer:
        "Start with impact and feasibility (or effort), then add one or two criteria that fit the situation. More criteria make evaluation slower and decisions harder.",
    },
    {
      question:
        "What if the team disagrees on where an idea goes on the impact/effort matrix?",
      answer:
        "Rate individually first, then discuss only the ideas where ratings split. If it still splits, let your agreed decider choose, or run a small test of both.",
    },
    {
      question: "Should we use dot voting or an impact/effort matrix?",
      answer:
        "Use dot voting while you have ten or more ideas, then switch to a matrix for five to ten finalists. Dot voting is faster; the matrix makes feasibility harder to ignore.",
    },
    {
      question: "Should we just pick the idea with the highest score?",
      answer:
        "Scores are input for discussion. When totals are close, or when something the scores miss matters (team skills, deadlines), decide by discussion.",
    },
  ],
  sources: [
    {
      label:
        "Nielsen Norman Group — Using Prioritization Matrices to Inform UX Decisions",
      url: "https://www.nngroup.com/articles/prioritization-matrices/",
    },
    {
      label: "Intercom — RICE: Simple prioritization for product managers",
      url: "https://www.intercom.com/blog/rice-simple-prioritization-for-product-managers/",
    },
  ],
  related: [
    "idea-voting",
    "lightning-decision-jam",
    "hackathon-idea",
    "brainstorming",
    "kj-method-online",
  ],
};
